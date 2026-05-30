"""
Agent 运行时（Runtime）
整个执行的总调度器：
1. 加载 Domain 配置和 Workflow 定义
2. 根据有无 Workflow 选择执行模式：
   - 有 Workflow → 按 DAG 拓扑顺序执行节点（Workflow 模式）
   - 无 Workflow → 交给 ReactAgent 自主循环（ReAct 模式）
3. 持久化执行记录到 AgentRun 表
"""
import json
import time
from typing import Any, AsyncGenerator
from uuid import uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.checkpointer import get_checkpointer
from app.core.graph_builder import GraphBuilder
from app.core.react_agent import ReactAgent
from app.core.state import AgentState


class AgentRuntime:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def _load_domain_config(self, domain_code: str) -> dict[str, Any]:
        result = await self.session.execute(
            text('SELECT id, name, code, config FROM "Domain" WHERE code = :code AND status = \'enabled\''),
            {"code": domain_code},
        )
        row = result.mappings().first()
        if not row:
            raise ValueError(f"Domain '{domain_code}' not found or not enabled")
        return dict(row)

    async def _load_workflow(self, domain_code: str, workflow_code: str | None) -> dict[str, Any] | None:
        query = text(
            'SELECT * FROM "WorkflowDefinition" WHERE "domainCode" = :dc AND status = \'published\' ORDER BY version DESC LIMIT 1'
        )
        if workflow_code:
            query = text(
                'SELECT * FROM "WorkflowDefinition" WHERE "domainCode" = :dc AND code = :wc AND status = \'published\' ORDER BY version DESC LIMIT 1'
            )
        params = {"dc": domain_code}
        if workflow_code:
            params["wc"] = workflow_code
        result = await self.session.execute(query, params)
        row = result.mappings().first()
        return dict(row) if row else None

    async def _save_run(self, run_id: str, domain_id: str, state: AgentState) -> None:
        await self.session.execute(
            text("""
                INSERT INTO "AgentRun" (id, "domainId", "agentCode", source, "userInput", "formInput",
                    "promptSnapshot", "knowledgeHits", output, status, "durationMs", "createdAt", "updatedAt")
                VALUES (:id, :domain_id, :agent_code, :source, :user_input, :form_input,
                    :prompt_snapshot, :knowledge_hits, :output, :status, :duration_ms, NOW(), NOW())
            """),
            {
                "id": run_id,
                "domain_id": domain_id,
                "agent_code": state.get("agent_code", "default"),
                "source": state.get("source", "front_app"),
                "user_input": state["user_input"],
                "form_input": json.dumps(state.get("form_input")),
                "prompt_snapshot": state.get("prompt_snapshot"),
                "knowledge_hits": json.dumps(state.get("knowledge_hits")),
                "output": json.dumps(state.get("structured_result")),
                "status": state.get("status", "success"),
                "duration_ms": state.get("duration_ms"),
            },
        )
        await self.session.commit()

    async def run(
        self,
        domain_code: str,
        agent_code: str | None,
        workflow_code: str | None,
        user_input: str,
        form_input: dict[str, Any] | None,
        source: str,
    ) -> dict[str, Any]:
        start_time = time.time()
        run_id = f"run_{uuid4().hex[:12]}"

        domain = await self._load_domain_config(domain_code)
        workflow = await self._load_workflow(domain_code, workflow_code)

        initial_state: AgentState = {
            "domain_code": domain_code,
            "agent_code": agent_code or "default",
            "user_input": user_input,
            "form_input": form_input or {},
            "source": source,
            "run_id": run_id,
            "knowledge_hits": [],
            "tool_calls": [],
            "node_runs": [],
            "intermediate_results": {},
            "status": "running",
            "conversation_history": [],
        }

        if workflow and workflow.get("definition"):
            # Workflow 模式：按编排顺序执行
            builder = GraphBuilder(self.session, domain["config"], workflow)
            graph = builder.build()
            final_state = await graph.ainvoke(initial_state)
        else:
            # ReAct 模式：Agent 自主决定工具调用
            react_agent = ReactAgent(self.session, domain["config"])
            final_state = dict(initial_state)
            async for event in react_agent.run_stream(initial_state):
                if event["type"] == "done":
                    final_state["structured_result"] = {"text": event["content"]}
                    final_state["prompt_snapshot"] = event.get("prompt_snapshot", "")
                    final_state["tool_calls"] = event.get("tool_calls", [])
                    final_state["knowledge_hits"] = event.get("knowledge_hits", [])
                    final_state["node_runs"] = [{
                        "nodeId": "react_agent",
                        "nodeType": "react",
                        "nodeName": "ReAct Agent",
                        "status": "completed",
                        "iterations": event.get("iterations", 1),
                    }]

        duration_ms = int((time.time() - start_time) * 1000)
        final_state["status"] = "success"
        final_state["duration_ms"] = duration_ms

        await self._save_run(run_id, domain["id"], final_state)

        return {
            "runId": run_id,
            "status": final_state["status"],
            "structuredResult": final_state.get("structured_result"),
            "timeline": final_state.get("node_runs", []),
            "toolCalls": final_state.get("tool_calls", []),
        }

    async def run_stream(
        self,
        domain_code: str,
        agent_code: str | None,
        workflow_code: str | None,
        user_input: str,
        form_input: dict[str, Any] | None,
        source: str,
        conversation_history: list[dict[str, str]] | None = None,
        thread_id: str | None = None,
    ) -> AsyncGenerator[dict[str, Any], None]:
        start_time = time.time()
        run_id = f"run_{uuid4().hex[:12]}"

        # 首轮对话未传 thread_id 时自动生成
        if thread_id is None:
            thread_id = f"thread_{uuid4().hex[:12]}"

        yield {"type": "run_started", "runId": run_id, "threadId": thread_id}

        domain = await self._load_domain_config(domain_code)
        domain_config = domain["config"]
        workflow = await self._load_workflow(domain_code, workflow_code)

        initial_state: AgentState = {
            "domain_code": domain_code,
            "agent_code": agent_code or "default",
            "user_input": user_input,
            "form_input": form_input or {},
            "source": source,
            "run_id": run_id,
            "knowledge_hits": [],
            "tool_calls": [],
            "node_runs": [],
            "intermediate_results": {},
            "status": "running",
            "conversation_history": conversation_history or [],
        }

        # 有 workflow 定义 → 按编排顺序执行（Workflow 模式）
        # 无 workflow → ReAct 模式，Agent 自主决定工具调用
        if workflow and workflow.get("definition"):
            async for event in self._run_workflow_stream(domain_config, workflow, initial_state):
                yield event
        else:
            async for event in self._run_react_stream(domain_config, initial_state, thread_id):
                yield event

        duration_ms = int((time.time() - start_time) * 1000)

        final_state: AgentState = {
            **initial_state,
            "status": "success",
            "duration_ms": duration_ms,
        }

        await self._save_run(run_id, domain["id"], final_state)

        yield {
            "type": "done",
            "runId": run_id,
            "status": "success",
            "durationMs": duration_ms,
        }

    async def _run_react_stream(
        self,
        domain_config: dict[str, Any],
        state: AgentState,
        thread_id: str | None = None,
    ) -> AsyncGenerator[dict[str, Any], None]:
        """ReAct 模式：Agent 自主决定工具调用和知识检索，通过 checkpointer 实现短期记忆"""
        stream_enabled = domain_config.get("agentConfig", {}).get("streamOutput", True)
        react_agent = ReactAgent(self.session, domain_config)

        # 获取 checkpointer 用于短期记忆
        checkpointer = await get_checkpointer()

        if stream_enabled:
            async for event in react_agent.run_stream(state, checkpointer=checkpointer, thread_id=thread_id):
                if event["type"] == "token":
                    yield event
                elif event["type"] == "block":
                    yield event
                elif event["type"] in ("tool_start", "tool_end", "react_iteration"):
                    yield event
                elif event["type"] == "done":
                    blocks = event.get("blocks", [])
                    structured = {"text": event["content"]}
                    if blocks:
                        structured["blocks"] = blocks
                    state["structured_result"] = structured
                    state["prompt_snapshot"] = event.get("prompt_snapshot", "")
                    state["tool_calls"] = event.get("tool_calls", [])
                    state["knowledge_hits"] = event.get("knowledge_hits", [])
                    state["node_runs"] = [{
                        "nodeId": "react_agent",
                        "nodeType": "react",
                        "nodeName": "ReAct Agent",
                        "status": "completed",
                        "iterations": event.get("iterations", 1),
                    }]
        else:
            buffered_content = ""
            async for event in react_agent.run_stream(state, checkpointer=checkpointer, thread_id=thread_id):
                if event["type"] == "token":
                    buffered_content += event.get("content", "")
                elif event["type"] == "block":
                    yield event
                elif event["type"] in ("tool_start", "tool_end", "react_iteration"):
                    yield event
                elif event["type"] == "done":
                    buffered_content = event["content"]
                    blocks = event.get("blocks", [])
                    structured = {"text": buffered_content}
                    if blocks:
                        structured["blocks"] = blocks
                    state["structured_result"] = structured
                    state["prompt_snapshot"] = event.get("prompt_snapshot", "")
                    state["tool_calls"] = event.get("tool_calls", [])
                    state["knowledge_hits"] = event.get("knowledge_hits", [])
                    state["node_runs"] = [{
                        "nodeId": "react_agent",
                        "nodeType": "react",
                        "nodeName": "ReAct Agent",
                        "status": "completed",
                        "iterations": event.get("iterations", 1),
                    }]
            if buffered_content:
                yield {"type": "token", "component": "markdown", "content": buffered_content}

    async def _run_workflow_stream(
        self,
        domain_config: dict[str, Any],
        workflow: dict[str, Any],
        state: AgentState,
    ) -> AsyncGenerator[dict[str, Any], None]:
        """Workflow 模式：按编排顺序严格执行节点，agent 节点流式输出"""
        from app.nodes.agent_node import agent_node_stream
        from app.nodes.rag_node import rag_node
        from app.nodes.tool_node import tool_node
        from app.nodes.output_node import output_node
        from app.nodes.skill_node import skill_node
        from app.nodes.mcp_tool_node import mcp_tool_node

        definition = workflow.get("definition", {})
        nodes = definition.get("nodes", [])
        edges = definition.get("edges", [])

        # 拓扑排序：按 edges 确定执行顺序
        execution_order = self._topological_sort(nodes, edges)

        all_node_runs: list[dict[str, Any]] = []
        full_content = ""
        prompt_snapshot = ""

        for node_def in execution_order:
            node_id = node_def["id"]
            node_type = node_def["type"]
            node_config = node_def.get("config", {})
            node_name = node_def.get("name", node_id)

            if node_type in ("start", "end"):
                continue

            yield {"type": "node_started", "nodeId": node_id, "nodeType": node_type, "nodeName": node_name}

            start_time = time.time()

            if node_type == "agent" or node_type == "multi_agent":
                config = {**domain_config, "nodeConfig": node_config}
                stream_enabled = domain_config.get("agentConfig", {}).get("streamOutput", True)

                if stream_enabled:
                    # 流式输出
                    stream_fn = agent_node_stream(config, session=self.session)
                    node_content = ""

                    async for event in stream_fn(state):
                        if event["type"] == "token":
                            node_content += event.get("content", "")
                            yield event
                        elif event["type"] == "block":
                            yield event
                        elif event["type"] == "done":
                            node_content = event["content"]
                            prompt_snapshot = event.get("prompt_snapshot", "")
                            blocks = event.get("blocks", [])
                            if blocks:
                                state["structured_result"] = {"text": node_content, "blocks": blocks}
                else:
                    # 一次性返回
                    from app.nodes.agent_node import agent_node
                    node_fn_sync = agent_node(config)
                    state = await node_fn_sync(state)
                    node_content = state.get("structured_result", {}).get("text", "")
                    prompt_snapshot = state.get("prompt_snapshot", "")
                    if node_content:
                        yield {"type": "token", "component": "markdown", "content": node_content}

                full_content = node_content
                if "structured_result" not in state or not state["structured_result"].get("blocks"):
                    state["structured_result"] = {"text": node_content}

            elif node_type == "rag":
                node_fn = rag_node(node_config, self.session)
                state = await node_fn(state)

            elif node_type == "tool":
                node_fn = tool_node(node_config, self.session)
                state = await node_fn(state)

            elif node_type == "skill":
                node_fn = skill_node({**domain_config, "nodeConfig": node_config}, self.session)
                state = await node_fn(state)

            elif node_type == "mcp_tool":
                node_fn = mcp_tool_node({**domain_config, "nodeConfig": node_config}, self.session)
                state = await node_fn(state)

            elif node_type == "output":
                node_fn = output_node({**domain_config, "nodeConfig": node_config})
                state = await node_fn(state)

            else:
                from app.nodes.agent_node import agent_node
                config = {**domain_config, "nodeConfig": node_config}
                node_fn_sync = agent_node(config)
                state = await node_fn_sync(state)

            duration_ms = int((time.time() - start_time) * 1000)
            all_node_runs.append({
                "nodeId": node_id,
                "nodeType": node_type,
                "nodeName": node_name,
                "status": "completed",
                "durationMs": duration_ms,
            })

            yield {"type": "node_finished", "nodeId": node_id, "nodeType": node_type, "nodeName": node_name, "status": "completed", "durationMs": duration_ms}

        state["structured_result"] = state.get("structured_result", {"text": full_content})
        state["prompt_snapshot"] = prompt_snapshot
        state["node_runs"] = all_node_runs

    def _topological_sort(self, nodes: list[dict], edges: list[dict]) -> list[dict]:
        """按 edges 拓扑排序节点"""
        node_map = {n["id"]: n for n in nodes}
        in_degree: dict[str, int] = {n["id"]: 0 for n in nodes}
        adj: dict[str, list[str]] = {n["id"]: [] for n in nodes}

        for edge in edges:
            src, tgt = edge["source"], edge["target"]
            if src in adj and tgt in in_degree:
                adj[src].append(tgt)
                in_degree[tgt] += 1

        queue = [nid for nid, deg in in_degree.items() if deg == 0]
        result = []

        while queue:
            nid = queue.pop(0)
            if nid in node_map:
                result.append(node_map[nid])
            for neighbor in adj.get(nid, []):
                in_degree[neighbor] -= 1
                if in_degree[neighbor] == 0:
                    queue.append(neighbor)

        return result

    async def resume(self, run_id: str, action: dict[str, Any]) -> dict[str, Any]:
        return {"runId": run_id, "status": "resumed", "action": action}
