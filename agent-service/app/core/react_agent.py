"""
ReAct Agent: 基于 LangGraph StateGraph + Checkpointer 的核心实现
通过 thread_id 自动持久化对话历史，实现跨请求的短期记忆。
Agent 自主决定何时调用工具、检索知识库，循环执行直到产出最终回答。
"""

import asyncio
import json
import time
from typing import Any, AsyncGenerator, Annotated, Literal

from langchain_openai import ChatOpenAI
from langchain_core.messages import (
    AIMessage,
    AnyMessage,
    HumanMessage,
    SystemMessage,
    ToolMessage,
)
from langgraph.graph import StateGraph, END
from langgraph.graph.message import add_messages
from langgraph.checkpoint.base import BaseCheckpointSaver
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.tools.executor import ToolExecutor
from app.rag.retriever import Retriever

MAX_REACT_ITERATIONS = 10

UI_TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "request_clarification",
            "description": "当用户提供的信息不足以给出高质量回答时，调用此工具向用户请求补充信息。最多5个问题组，每组最多4个选项。只在确实需要关键信息时才调用，能推断的就不要问。",
            "parameters": {
                "type": "object",
                "properties": {
                    "questions": {
                        "type": "array",
                        "maxItems": 5,
                        "items": {
                            "type": "object",
                            "properties": {
                                "id": {"type": "string", "description": "问题唯一标识"},
                                "label": {"type": "string", "description": "问题文本"},
                                "options": {
                                    "type": "array",
                                    "maxItems": 4,
                                    "items": {"type": "string"},
                                    "description": "可选的快捷回答选项",
                                },
                            },
                            "required": ["id", "label", "options"],
                        },
                    },
                    "freeTextPlaceholder": {
                        "type": "string",
                        "description": "自由输入框的占位提示文本",
                    },
                },
                "required": ["questions"],
            },
        },
    },
]

RAG_TOOL_DEF = {
    "type": "function",
    "function": {
        "name": "knowledge_retrieval",
        "description": "从知识库中检索与查询相关的文档片段。当需要查找专业知识、产品文档、FAQ等信息时调用。",
        "parameters": {
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "检索查询语句，应该是一个清晰的问题或关键词组合",
                },
                "top_k": {
                    "type": "integer",
                    "description": "返回的最大结果数量",
                    "default": 5,
                },
            },
            "required": ["query"],
        },
    },
}

TOOL_COMPONENT_MAP: dict[str, str] = {
    "request_clarification": "clarification",
}


# ---------------------------------------------------------------------------
# Helper functions
# ---------------------------------------------------------------------------

def _domain_tool_to_openai_schema(tool: dict[str, Any]) -> dict[str, Any]:
    """将数据库中的 Tool 记录转换为 OpenAI function calling schema"""
    input_schema = tool.get("inputSchema") or {
        "type": "object",
        "properties": {},
    }
    return {
        "type": "function",
        "function": {
            "name": tool["code"],
            "description": tool.get("description", f"执行工具: {tool['code']}"),
            "parameters": input_schema,
        },
    }


async def _get_llm_config() -> dict[str, str]:
    from sqlalchemy.ext.asyncio import create_async_engine
    from sqlalchemy.orm import sessionmaker

    try:
        engine = create_async_engine(settings.agent_database_url)
        async_session = sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
        async with async_session() as session:
            result = await session.execute(
                text('SELECT "apiKey", "baseUrl", model FROM "LlmProvider" WHERE enabled = true AND "isDefault" = true LIMIT 1')
            )
            row = result.mappings().first()
            if row:
                await engine.dispose()
                return {"apiKey": row["apiKey"], "baseUrl": row["baseUrl"], "model": row["model"]}

            result = await session.execute(
                text('SELECT "apiKey", "baseUrl", model FROM "LlmProvider" WHERE enabled = true ORDER BY "createdAt" ASC LIMIT 1')
            )
            row = result.mappings().first()
            await engine.dispose()
            if row:
                return {"apiKey": row["apiKey"], "baseUrl": row["baseUrl"], "model": row["model"]}
    except Exception as e:
        print(f"[react_agent] Failed to load LLM config from DB: {e}")

    return {
        "apiKey": settings.openai_api_key,
        "baseUrl": settings.openai_base_url,
        "model": settings.openai_model,
    }


async def _load_domain_tools(session: AsyncSession, tool_codes: list[str]) -> list[dict[str, Any]]:
    """从数据库加载 domain 配置的可用工具"""
    if not tool_codes:
        return []
    result = await session.execute(
        text('SELECT code, description, "inputSchema", "outputSchema", type, config, "riskLevel", "requireApproval" FROM "Tool" WHERE code = ANY(:codes) AND enabled = true'),
        {"codes": tool_codes},
    )
    return [dict(row) for row in result.mappings().all()]


def _build_system_prompt(config: dict[str, Any], available_tool_names: list[str]) -> str:
    """构建系统提示词，优先级：后台 promptConfig > nodeConfig > 默认值"""
    prompt_config = config.get("promptConfig", {})
    node_config = config.get("nodeConfig", {})

    system_prompt = prompt_config.get("content", "")
    if not system_prompt:
        system_prompt = node_config.get("systemPrompt", "")
    if not system_prompt:
        system_prompt = "你是一个通用AI助手，请根据用户的问题提供准确、有帮助的回答。"

    if available_tool_names:
        tool_hint = "\n\n可用工具：" + ", ".join(available_tool_names)
        tool_hint += "\n根据用户问题自主判断是否需要调用工具，不需要时直接回答即可。"
        system_prompt += tool_hint

    return system_prompt


# ---------------------------------------------------------------------------
# ReactAgent: 基于 StateGraph + Checkpointer 的 ReAct 实现
# ---------------------------------------------------------------------------

class ReactAgent:
    """
    ReAct 模式 Agent：使用 LangGraph StateGraph 管理对话状态，
    通过 Checkpointer 实现跨请求的短期记忆（同一 thread_id 自动恢复上下文）。
    流式事件通过 asyncio.Queue 从图节点内部推送到外部生成器。
    """

    def __init__(self, session: AsyncSession, domain_config: dict[str, Any]):
        self.session = session
        self.domain_config = domain_config
        self.tool_executor = ToolExecutor(session)
        self.retriever = Retriever(session)
        self._event_queue: asyncio.Queue[dict[str, Any] | None] = asyncio.Queue()
        self._iteration = 0
        self._all_tool_calls: list[dict[str, Any]] = []
        self._all_knowledge_hits: list[dict[str, Any]] = []
        self._all_blocks: list[dict[str, Any]] = []
        self._final_content = ""
        self._system_prompt = ""
        self._ui_blocked = False

    async def _build_tools_list(self) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        """构建可用工具列表，返回 (openai_tool_schemas, raw_tools)"""
        agent_config = self.domain_config.get("agentConfig", {})
        tool_codes = agent_config.get("toolCodes", [])
        knowledge_base_ids = agent_config.get("knowledgeBaseIds", [])

        raw_tools = await _load_domain_tools(self.session, tool_codes)
        tool_schemas = [_domain_tool_to_openai_schema(t) for t in raw_tools]

        if knowledge_base_ids:
            tool_schemas.append(RAG_TOOL_DEF)

        enable_ui_tools = agent_config.get("enableTools", True)
        if enable_ui_tools:
            tool_schemas.extend(UI_TOOLS)

        return tool_schemas, raw_tools

    async def _execute_tool_call(
        self, tool_name: str, tool_args: dict[str, Any]
    ) -> dict[str, Any]:
        """执行单个工具调用"""
        agent_config = self.domain_config.get("agentConfig", {})
        knowledge_base_ids = agent_config.get("knowledgeBaseIds", [])

        if tool_name == "knowledge_retrieval":
            query = tool_args.get("query", "")
            top_k = tool_args.get("top_k", 5)
            results = await self.retriever.retrieve(
                knowledge_base_ids=knowledge_base_ids,
                query=query,
                top_k=top_k,
            )
            return {"status": "success", "output": results}

        result = await self.tool_executor.execute(tool_name, tool_args)
        return result

    # ------------------------------------------------------------------
    # Graph nodes
    # ------------------------------------------------------------------

    async def _agent_node(self, state: dict) -> dict:
        """LLM 推理节点：流式调用 LLM，通过 queue 推送 token 事件"""
        messages: list[AnyMessage] = list(state["messages"])
        self._iteration += 1
        await self._event_queue.put({"type": "react_iteration", "iteration": self._iteration})

        # 每次调用时动态注入 system prompt（不存入 checkpoint）
        call_messages = [SystemMessage(content=self._system_prompt)] + messages

        full_content = ""
        tool_calls_buffer: dict[int, dict] = {}

        async for chunk in self._llm_with_tools.astream(call_messages):
            if chunk.content:
                full_content += chunk.content
                await self._event_queue.put({
                    "type": "token", "component": "markdown", "content": chunk.content
                })
            if hasattr(chunk, "tool_call_chunks") and chunk.tool_call_chunks:
                for tc_chunk in chunk.tool_call_chunks:
                    idx = tc_chunk.get("index", 0)
                    if idx not in tool_calls_buffer:
                        tool_calls_buffer[idx] = {"name": "", "args": "", "id": ""}
                    if tc_chunk.get("name"):
                        tool_calls_buffer[idx]["name"] = tc_chunk["name"]
                    if tc_chunk.get("args"):
                        tool_calls_buffer[idx]["args"] += tc_chunk["args"]
                    if tc_chunk.get("id"):
                        tool_calls_buffer[idx]["id"] = tc_chunk["id"]

        # 构建 AIMessage
        if not tool_calls_buffer:
            self._final_content = full_content
            ai_msg = AIMessage(content=full_content)
        else:
            ai_tool_calls = []
            for _idx, tc in sorted(tool_calls_buffer.items()):
                try:
                    args = json.loads(tc["args"]) if tc["args"] else {}
                except json.JSONDecodeError:
                    args = {}
                ai_tool_calls.append({
                    "id": tc["id"] or f"call_{self._iteration}_{_idx}",
                    "name": tc["name"],
                    "args": args,
                })
            ai_msg = AIMessage(content=full_content, tool_calls=ai_tool_calls)

        return {"messages": [ai_msg], "ui_blocked": False}

    async def _tools_node(self, state: dict) -> dict:
        """工具执行节点：处理 AI 消息中的 tool_calls"""
        messages: list[AnyMessage] = state["messages"]
        last_msg = messages[-1]
        if not isinstance(last_msg, AIMessage) or not last_msg.tool_calls:
            return {"messages": [], "ui_blocked": False}

        tool_messages: list[ToolMessage] = []
        ui_blocked = False

        for tc in last_msg.tool_calls:
            tool_name = tc["name"]
            tool_args = tc["args"]
            tool_call_id = tc["id"]

            # UI 组件工具：推送 block 事件，记录到 blocks，不实际执行
            if tool_name in TOOL_COMPONENT_MAP:
                component_name = TOOL_COMPONENT_MAP[tool_name]
                await self._event_queue.put({
                    "type": "block", "component": component_name, "data": tool_args
                })
                self._all_blocks.append({
                    "component": component_name,
                    "toolCode": tool_name,
                    "data": tool_args,
                })
                tool_messages.append(ToolMessage(
                    content="已向用户展示交互组件，等待用户响应。",
                    tool_call_id=tool_call_id,
                ))
                ui_blocked = True
                continue

            await self._event_queue.put({"type": "tool_start", "tool": tool_name, "input": tool_args})

            start_time = time.time()
            result = await self._execute_tool_call(tool_name, tool_args)
            duration_ms = int((time.time() - start_time) * 1000)

            self._all_tool_calls.append({
                "toolCode": tool_name,
                "input": tool_args,
                "output": result.get("output"),
                "status": result.get("status", "success"),
                "durationMs": duration_ms,
            })

            if tool_name == "knowledge_retrieval" and result.get("status") == "success":
                self._all_knowledge_hits.extend(result.get("output", []))

            await self._event_queue.put({
                "type": "tool_end",
                "tool": tool_name,
                "output": result.get("output"),
                "status": result.get("status", "success"),
                "durationMs": duration_ms,
            })

            tool_output_str = json.dumps(result.get("output", {}), ensure_ascii=False, default=str)
            tool_messages.append(ToolMessage(content=tool_output_str, tool_call_id=tool_call_id))

        return {"messages": tool_messages, "ui_blocked": ui_blocked}

    def _should_continue(self, state: dict) -> Literal["tools", "__end__"]:
        """条件边（agent 之后）：有 tool_calls 则执行工具，否则结束"""
        messages = state["messages"]
        last_msg = messages[-1] if messages else None
        if isinstance(last_msg, AIMessage) and last_msg.tool_calls:
            return "tools"
        return "__end__"

    def _after_tools(self, state: dict) -> Literal["agent", "__end__"]:
        """条件边（tools 之后）：UI 工具阻塞时结束，否则继续推理"""
        if state.get("ui_blocked"):
            return "__end__"
        return "agent"

    # ------------------------------------------------------------------
    # 构建 StateGraph
    # ------------------------------------------------------------------

    def _build_graph(self, checkpointer: BaseCheckpointSaver | None = None):
        """构建 ReAct StateGraph，可选注入 checkpointer 实现短期记忆"""
        from typing import TypedDict

        class _State(TypedDict):
            messages: Annotated[list[AnyMessage], add_messages]
            ui_blocked: bool

        graph = StateGraph(_State)
        graph.add_node("agent", self._agent_node)
        graph.add_node("tools", self._tools_node)
        graph.set_entry_point("agent")
        graph.add_conditional_edges("agent", self._should_continue, {
            "tools": "tools",
            "__end__": END,
        })
        graph.add_conditional_edges("tools", self._after_tools, {
            "agent": "agent",
            "__end__": END,
        })

        return graph.compile(checkpointer=checkpointer)

    # ------------------------------------------------------------------
    # 主入口：流式执行
    # ------------------------------------------------------------------

    async def run_stream(
        self,
        state: dict[str, Any],
        checkpointer: BaseCheckpointSaver | None = None,
        thread_id: str | None = None,
    ) -> AsyncGenerator[dict[str, Any], None]:
        """
        ReAct 流式执行入口。
        - 有 thread_id + checkpointer：自动从 checkpoint 恢复历史，实现短期记忆
        - 无 thread_id：退化为无记忆的单轮模式（兼容旧行为）
        """
        node_config = self.domain_config.get("nodeConfig", {})
        agent_config = self.domain_config.get("agentConfig", {})

        llm_config = await _get_llm_config()
        model_name = node_config.get("model") or llm_config["model"]
        temperature = node_config.get("temperature", agent_config.get("temperature", 0.7))
        max_iterations = agent_config.get("maxReactIterations", MAX_REACT_ITERATIONS)

        tool_schemas, raw_tools = await self._build_tools_list()
        tool_names = [t["function"]["name"] for t in tool_schemas]
        self._system_prompt = _build_system_prompt(self.domain_config, tool_names)

        llm = ChatOpenAI(
            model=model_name,
            temperature=temperature,
            api_key=llm_config["apiKey"],
            base_url=llm_config["baseUrl"],
            streaming=True,
        )
        self._llm_with_tools = llm.bind_tools(tool_schemas) if tool_schemas else llm

        print(f"[react_agent] model={model_name}, tools={tool_names}, max_iter={max_iterations}, thread={thread_id}")

        # 重置每次执行的状态
        self._iteration = 0
        self._all_tool_calls = []
        self._all_knowledge_hits = []
        self._all_blocks = []
        self._final_content = ""
        self._ui_blocked = False
        self._event_queue = asyncio.Queue()

        # 构建用户消息
        user_input = state["user_input"]
        form_input = state.get("form_input", {})
        full_user_message = user_input
        if form_input:
            full_user_message += f"\n\n补充信息: {json.dumps(form_input, ensure_ascii=False)}"

        # 决定是否使用 checkpointer（短期记忆模式）
        use_memory = checkpointer is not None and thread_id is not None
        compiled = self._build_graph(checkpointer if use_memory else None)

        graph_input: dict[str, Any] = {
            "messages": [HumanMessage(content=full_user_message)],
            "ui_blocked": False,
        }

        # 无 checkpointer 时，手动注入 conversationHistory 作为初始消息
        if not use_memory:
            history_messages: list[AnyMessage] = []
            for msg in state.get("conversation_history", []):
                if msg["role"] == "user":
                    history_messages.append(HumanMessage(content=msg["content"]))
                elif msg["role"] == "assistant":
                    history_messages.append(AIMessage(content=msg["content"]))
            if history_messages:
                graph_input["messages"] = history_messages + graph_input["messages"]

        config = {"configurable": {"thread_id": thread_id}} if use_memory else {}
        # recursion_limit: 每次迭代 = agent + tools = 2 步
        config["recursion_limit"] = max_iterations * 2 + 1

        # 在后台任务中运行图，通过 queue 接收流式事件
        async def _run_graph():
            try:
                await compiled.ainvoke(graph_input, config)
            except Exception as e:
                await self._event_queue.put({
                    "type": "error", "message": str(e)
                })
            finally:
                await self._event_queue.put(None)

        task = asyncio.create_task(_run_graph())

        # 从 queue 中 yield 事件
        while True:
            event = await self._event_queue.get()
            if event is None:
                break
            if event.get("type") == "error":
                self._final_content = f"抱歉，执行过程中发生错误: {event['message']}"
                break
            yield event

        await task

        if not self._final_content and self._iteration >= max_iterations:
            self._final_content = "抱歉，我在处理过程中达到了最大推理步数限制。"

        yield {
            "type": "done",
            "content": self._final_content,
            "prompt_snapshot": self._system_prompt,
            "tool_calls": self._all_tool_calls,
            "knowledge_hits": self._all_knowledge_hits,
            "blocks": self._all_blocks,
            "iterations": self._iteration,
        }
