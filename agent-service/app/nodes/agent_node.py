"""
Agent 推理节点
Workflow 模式中的 LLM 推理步骤，支持同步和流式两种执行方式。
流式模式支持 UI Tool Calling（如 request_clarification）和业务工具调用。
"""
import json
import time
from typing import Any, AsyncGenerator

from langchain_openai import ChatOpenAI
from langchain_core.messages import HumanMessage, SystemMessage, AIMessage
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.orm import sessionmaker

from app.config import settings
from app.core.state import AgentState
from app.tools.executor import ToolExecutor

# Tool name → 前端 component name 映射
TOOL_COMPONENT_MAP: dict[str, str] = {
    "request_clarification": "clarification",
}


async def _get_llm_config() -> dict[str, str]:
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
        print(f"[agent_node] Failed to load LLM config from DB: {e}")

    return {
        "apiKey": settings.openai_api_key,
        "baseUrl": settings.openai_base_url,
        "model": settings.openai_model,
    }


def _build_messages(config: dict[str, Any], state: AgentState) -> tuple[str, list]:
    node_config = config.get("nodeConfig", {})

    # 优先级：后台 promptConfig > workflow 节点 nodeConfig > 默认值
    prompt_config = config.get("promptConfig", {})
    system_prompt = prompt_config.get("content", "")
    if not system_prompt:
        system_prompt = node_config.get("systemPrompt", "")
    if not system_prompt:
        system_prompt = "你是一个通用AI助手，请根据用户的问题提供准确、有帮助的回答。"

    user_input = state["user_input"]
    form_input = state.get("form_input", {})
    knowledge_context = ""
    if state.get("knowledge_hits"):
        knowledge_context = "\n\n相关知识:\n" + "\n".join(
            [hit.get("content", "") for hit in state["knowledge_hits"]]
        )

    full_user_message = user_input
    if form_input:
        full_user_message += f"\n\n补充信息: {json.dumps(form_input, ensure_ascii=False)}"
    if knowledge_context:
        full_user_message += knowledge_context

    messages = [SystemMessage(content=system_prompt)]
    conversation_history = state.get("conversation_history", [])
    for msg in conversation_history:
        if msg["role"] == "user":
            messages.append(HumanMessage(content=msg["content"]))
        elif msg["role"] == "assistant":
            messages.append(AIMessage(content=msg["content"]))
    messages.append(HumanMessage(content=full_user_message))

    return system_prompt, messages


def agent_node(config: dict[str, Any]):
    async def _run(state: AgentState) -> dict[str, Any]:
        start = time.time()
        node_config = config.get("nodeConfig", {})

        llm_config = await _get_llm_config()
        model_name = node_config.get("model") or llm_config["model"]
        temperature = node_config.get("temperature", config.get("agentConfig", {}).get("temperature", 0.7))

        system_prompt, messages = _build_messages(config, state)

        llm = ChatOpenAI(
            model=model_name,
            temperature=temperature,
            api_key=llm_config["apiKey"],
            base_url=llm_config["baseUrl"],
        )

        response = await llm.ainvoke(messages)
        content = response.content

        duration = int((time.time() - start) * 1000)
        node_runs = state.get("node_runs", [])
        node_runs.append({
            "nodeId": "agent",
            "nodeType": "agent",
            "nodeName": node_config.get("name", "Agent"),
            "status": "completed",
            "durationMs": duration,
        })

        return {
            **state,
            "structured_result": {"text": content},
            "prompt_snapshot": system_prompt,
            "node_runs": node_runs,
        }

    return _run


def agent_node_stream(config: dict[str, Any], session: AsyncSession | None = None):
    """流式 agent node，支持动态加载业务工具和 UI 工具"""

    async def _load_tools_from_db(db_session: AsyncSession, tool_codes: list[str]) -> list[dict[str, Any]]:
        """从数据库加载工具定义"""
        if not tool_codes:
            return []
        result = await db_session.execute(
            text('SELECT code, name, description, "inputSchema", type, config FROM "Tool" WHERE code = ANY(:codes) AND enabled = true'),
            {"codes": tool_codes},
        )
        return [dict(row) for row in result.mappings().all()]

    async def _load_ui_tools_from_db(db_session: AsyncSession, ui_tool_codes: list[str] | None = None) -> list[dict[str, Any]]:
        """从数据库加载 UI 工具定义"""
        if ui_tool_codes is not None:
            if not ui_tool_codes:
                return []
            result = await db_session.execute(
                text('SELECT code, name, description, "inputSchema", config FROM "Tool" WHERE code = ANY(:codes) AND category = \'ui_component\' AND enabled = true'),
                {"codes": ui_tool_codes},
            )
        else:
            result = await db_session.execute(
                text('SELECT code, name, description, "inputSchema", config FROM "Tool" WHERE category = \'ui_component\' AND enabled = true')
            )
        return [dict(row) for row in result.mappings().all()]

    def _tool_to_openai_schema(tool: dict[str, Any]) -> dict[str, Any]:
        input_schema = tool.get("inputSchema") or {"type": "object", "properties": {}}
        return {
            "type": "function",
            "function": {
                "name": tool["code"],
                "description": tool.get("description", f"执行工具: {tool['code']}"),
                "parameters": input_schema,
            },
        }

    async def _run_stream(state: AgentState) -> AsyncGenerator[dict[str, Any], None]:
        node_config = config.get("nodeConfig", {})

        llm_config = await _get_llm_config()
        model_name = node_config.get("model") or llm_config["model"]
        temperature = node_config.get("temperature", config.get("agentConfig", {}).get("temperature", 0.7))

        system_prompt, messages = _build_messages(config, state)

        print(f"[agent_node_stream] model={model_name}, base_url={llm_config['baseUrl']}")

        llm = ChatOpenAI(
            model=model_name,
            temperature=temperature,
            api_key=llm_config["apiKey"],
            base_url=llm_config["baseUrl"],
            streaming=True,
        )

        # 动态加载工具
        tool_schemas: list[dict[str, Any]] = []
        ui_tool_codes_set: set[str] = set()
        business_tool_codes_set: set[str] = set()

        if session:
            # 加载业务工具
            business_codes = node_config.get("toolCodes", [])
            if business_codes:
                business_tools = await _load_tools_from_db(session, business_codes)
                for t in business_tools:
                    tool_schemas.append(_tool_to_openai_schema(t))
                    business_tool_codes_set.add(t["code"])

            # 加载 UI 工具
            enable_ui_tools = node_config.get("enableUITools", config.get("agentConfig", {}).get("enableTools", True))
            if enable_ui_tools:
                ui_codes = node_config.get("uiToolCodes", None)
                ui_tools = await _load_ui_tools_from_db(session, ui_codes)
                for t in ui_tools:
                    tool_schemas.append(_tool_to_openai_schema(t))
                    ui_tool_codes_set.add(t["code"])
                    component_name = (t.get("config") or {}).get("componentName", t["code"])
                    if t["code"] not in TOOL_COMPONENT_MAP:
                        TOOL_COMPONENT_MAP[t["code"]] = component_name
        else:
            # 无 session 时回退：加载所有启用的 UI 工具（兼容旧调用方式）
            enable_tools = config.get("agentConfig", {}).get("enableTools", True)
            if enable_tools:
                fallback_engine = create_async_engine(settings.agent_database_url)
                fallback_session_maker = sessionmaker(fallback_engine, class_=AsyncSession, expire_on_commit=False)
                async with fallback_session_maker() as fallback_session:
                    ui_tools = await _load_ui_tools_from_db(fallback_session)
                    for t in ui_tools:
                        tool_schemas.append(_tool_to_openai_schema(t))
                        ui_tool_codes_set.add(t["code"])
                        component_name = (t.get("config") or {}).get("componentName", t["code"])
                        if t["code"] not in TOOL_COMPONENT_MAP:
                            TOOL_COMPONENT_MAP[t["code"]] = component_name
                await fallback_engine.dispose()

        if tool_schemas:
            llm_with_tools = llm.bind_tools(tool_schemas)
        else:
            llm_with_tools = llm

        full_content = ""
        tool_calls_buffer: dict[int, dict] = {}

        async for chunk in llm_with_tools.astream(messages):
            if chunk.content:
                full_content += chunk.content
                yield {"type": "token", "component": "markdown", "content": chunk.content}

            if hasattr(chunk, "tool_call_chunks") and chunk.tool_call_chunks:
                for tc_chunk in chunk.tool_call_chunks:
                    idx = tc_chunk.get("index", 0)
                    if idx not in tool_calls_buffer:
                        tool_calls_buffer[idx] = {"name": "", "args": ""}
                    if tc_chunk.get("name"):
                        tool_calls_buffer[idx]["name"] = tc_chunk["name"]
                    if tc_chunk.get("args"):
                        tool_calls_buffer[idx]["args"] += tc_chunk["args"]

        # 流结束后，处理完整的 tool calls
        all_blocks: list[dict[str, Any]] = []
        all_tool_calls: list[dict[str, Any]] = []

        for _idx, tc in sorted(tool_calls_buffer.items()):
            tool_name = tc["name"]
            try:
                args = json.loads(tc["args"]) if tc["args"] else {}
            except json.JSONDecodeError:
                args = {}

            # UI 工具：推送 block 事件
            component_name = TOOL_COMPONENT_MAP.get(tool_name)
            if component_name:
                all_blocks.append({
                    "component": component_name,
                    "toolCode": tool_name,
                    "data": args,
                })
                yield {"type": "block", "component": component_name, "data": args}
                continue

            # 业务工具：实际执行
            if tool_name in business_tool_codes_set and session:
                yield {"type": "tool_start", "tool": tool_name, "input": args}
                start_time = time.time()
                executor = ToolExecutor(session)
                result = await executor.execute(tool_name, args)
                duration_ms = int((time.time() - start_time) * 1000)
                all_tool_calls.append({
                    "toolCode": tool_name,
                    "input": args,
                    "output": result.get("output"),
                    "status": result.get("status", "success"),
                    "durationMs": duration_ms,
                })
                yield {"type": "tool_end", "tool": tool_name, "output": result.get("output"), "status": result.get("status", "success"), "durationMs": duration_ms}

        yield {
            "type": "done",
            "content": full_content,
            "prompt_snapshot": system_prompt,
            "blocks": all_blocks,
            "tool_calls": all_tool_calls,
        }

    return _run_stream
