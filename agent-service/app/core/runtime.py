"""
Agent 运行时（Runtime）
整个执行的总调度器：
1. 加载 Domain 配置和 Workflow 定义
2. 根据有无 Workflow 选择执行模式：
   - 有 Workflow → 按 DAG 拓扑顺序执行节点（Workflow 模式）
   - 无 Workflow → 交给 ReactAgent 自主循环（ReAct 模式）
3. 持久化执行记录到 AgentRun 表

LangSmith 接入：run() / run_stream() 都建立一个 trace 根（_begin_trace）；
内部 LangChain ChatOpenAI / @traceable 自动 nest 子 span。嵌套调用
（skill type=workflow → runtime.run() 子调用）通过 ContextVar 自动认到父。
当 _begin_trace 失败时，整条链路用 tracing_context(enabled=False) 禁用，
避免内层 @traceable 各自开根导致一条请求散成多棵无关联的树。
"""
import json
import os
import random
import time
from typing import Any, AsyncGenerator
from uuid import uuid4

from langsmith import tracing_context
from langsmith.run_helpers import get_current_run_tree
from langsmith.run_trees import RunTree
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.checkpointer import get_checkpointer
from app.core.graph_builder import GraphBuilder
from app.core.react_agent import ReactAgent
from app.core.state import AgentState


# ────────────────── LangSmith trace helpers ──────────────────
# 仅在 LANGSMITH_TRACING=true 且有 API key 时生效；缺失任一退化为 no-op。
# RunTree.post() / patch() 失败仅打日志，不影响业务逻辑（trace 是观测，不是关键路径）。

def _tracing_enabled() -> bool:
    return (
        os.environ.get("LANGSMITH_TRACING", "").lower() == "true"
        and bool(os.environ.get("LANGSMITH_API_KEY"))
    )


def _should_sample() -> bool:
    """LANGSMITH_SAMPLING_RATE（0.0-1.0）控制采样率，默认 1.0 全量。
    LangSmith SDK 的 RunTree 不会自动应用这个 env，需要我们手动判一下。"""
    rate = os.environ.get("LANGSMITH_SAMPLING_RATE")
    if not rate:
        return True
    try:
        r = float(rate)
    except ValueError:
        return True
    if r >= 1.0:
        return True
    if r <= 0.0:
        return False
    return random.random() < r


def _should_trace_request() -> bool:
    """单次请求级 trace 决策：(env 开 + 当前 context 不是 disabled + 采样命中) 全真才返回 True。

    没合并这三层会留下"采样 miss 但 ChatOpenAI / @traceable 仍上报"的 P1 bug：
    本函数返回 False 时调用方必须用 tracing_context(enabled=False) 把整条链路 disable，
    内层 @traceable / ChatOpenAI 才会真 no-op。
    """
    if not _tracing_enabled():
        return False
    # 父 context 已被显式 disable 时（嵌套场景），尊重它
    try:
        from langsmith.utils import tracing_is_enabled
        if not tracing_is_enabled():
            return False
    except ImportError:
        pass
    # 已经在父 trace 内（skill workflow → runtime.run 嵌套场景）：父都 trace 了，
    # 子如果再独立 roll 采样可能 miss，导致父 trace 下面"漏一个孩子"。直接跟随父。
    if get_current_run_tree() is not None:
        return True
    return _should_sample()


def _build_trace_meta(
    domain_code: str,
    agent_code: str | None,
    workflow_code: str | None,
    source: str,
    thread_id: str | None,
    api_key_id: str | None,
    run_id: str,
) -> dict[str, Any]:
    """统一组装 root span 的 name / metadata / tags。"""
    return {
        "name": f"{source}:{workflow_code or agent_code or 'react'}",
        "metadata": {
            "agentforge_run_id": run_id,
            "domain_code": domain_code,
            "agent_code": agent_code or "default",
            "workflow_code": workflow_code,
            "source": source,
            "api_key_id": api_key_id,
            "thread_id": thread_id,
        },
        "tags": [
            f"domain:{domain_code}",
            f"source:{source}",
            f"workflow:{workflow_code}" if workflow_code else "mode:react",
        ],
    }


def _begin_trace(meta: dict[str, Any], inputs: dict[str, Any]) -> RunTree | None:
    """创建 trace 根。已在 trace context 内时自动 nest 成 parent 的 child；
    否则在配置的 LANGSMITH_PROJECT 下开新树。

    本函数 *只* 做 RunTree 的创建/post，**不再做** enabled/sampling 判断 ——
    那些前置决策由 _should_trace_request() 统一管，调用方根据它的返回值
    决定是否进入 _begin_trace + tracing_context(parent=rt)，或者退到
    tracing_context(enabled=False) 把整条链路 disable。

    实现备注：用 RunTree 而不是 @traceable，原因：
    - run_stream 是 async generator，@traceable 会 buffer 所有 yield 出去的事件
    - 让 run / run_stream 共享同一段 begin/end 模板
    - RunTree.post() 默认走 langsmith.Client 的 auto_batch_tracing 后台 worker，
      不是同步 HTTP，LangSmith 抖动不会直接打到业务延迟。
    """
    try:
        parent = get_current_run_tree()
        if parent is not None:
            rt = parent.create_child(
                name=meta["name"],
                run_type="chain",
                inputs=inputs,
                tags=meta["tags"],
                extra={"metadata": meta["metadata"]},
            )
        else:
            rt = RunTree(
                name=meta["name"],
                run_type="chain",
                inputs=inputs,
                tags=meta["tags"],
                extra={"metadata": meta["metadata"]},
                project_name=os.environ.get("LANGSMITH_PROJECT") or "default",
            )
        rt.post()
        return rt
    except Exception as exc:  # noqa: BLE001
        print(f"[runtime] LangSmith _begin_trace failed: {exc}")
        return None


def _end_trace(
    rt: RunTree | None,
    outputs: dict[str, Any] | None = None,
    error: str | None = None,
) -> None:
    if rt is None:
        return
    try:
        rt.end(outputs=outputs, error=error)
        rt.patch()
    except Exception as exc:  # noqa: BLE001
        print(f"[runtime] LangSmith _end_trace failed: {exc}")


def _trace_ctx(rt: RunTree | None, *, should_trace: bool):
    """单次请求级的 trace context：

    - should_trace=False → tracing_context(enabled=False)：把整条链路 disable，
      ChatOpenAI / 内层 @traceable 都会变成 no-op（修了"采样 miss 留零散根"的 P1）
    - should_trace=True 且 rt 不空 → tracing_context(parent=rt)：正常挂在 rt 下
    - should_trace=True 但 rt is None（_begin_trace 失败）→ tracing_context(enabled=False)：
      整条链路静默 disable，避免内层 @traceable 各自开根导致一条请求在 LangSmith 里
      散成多棵无关联的树（P2 finding）。
    """
    if not should_trace or rt is None:
        return tracing_context(enabled=False)
    return tracing_context(parent=rt)


def _update_trace_path(
    rt: RunTree | None,
    *,
    actual_workflow_code: str | None,
    agent_code: str | None,
    source: str,
) -> None:
    """加载完 workflow 后回填 trace 的 name / tags / metadata.workflow_code。

    必要性：调用方未传 workflow_code 但 runtime 自动选了最新已发布 workflow 时，
    早建的 trace meta 是按 mode:react 打的。这里按真实执行路径修正一次，否则
    LangSmith 上按 workflow:xxx 过滤会漏掉这部分流量（P2 finding）。
    """
    if rt is None:
        return
    try:
        new_name = f"{source}:{actual_workflow_code or agent_code or 'react'}"
        try:
            rt.name = new_name
        except Exception:  # noqa: BLE001
            # 某些 langsmith 版本 RunTree.name 是 frozen field，吞掉只更新 metadata
            pass

        # tags：去掉旧的 workflow:* / mode:react，加上对应的新 tag
        existing_tags = list(rt.tags or [])
        cleaned = [
            t for t in existing_tags
            if not t.startswith("workflow:") and t != "mode:react"
        ]
        cleaned.append(
            f"workflow:{actual_workflow_code}"
            if actual_workflow_code else "mode:react"
        )
        rt.tags = cleaned

        # metadata：workflow_code 字段
        extra = rt.extra or {}
        meta_dict = dict(extra.get("metadata") or {})
        meta_dict["workflow_code"] = actual_workflow_code
        extra["metadata"] = meta_dict
        rt.extra = extra
    except Exception as exc:  # noqa: BLE001
        print(f"[runtime] LangSmith _update_trace_path failed: {exc}")


# ─────────────────────────────────────────────────────────────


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

    # 类级缓存：trace 列是否已落库；首次访问 _save_run 时探测一次。
    # 这是为了让"代码先于 migration 部署"也能跑——LANGSMITH_TRACING=false 时
    # 业务请求绝不该因列缺失而失败（.env.example 里也是这么承诺的）。
    _trace_columns_present: bool | None = None

    async def _detect_trace_columns(self) -> bool:
        """information_schema 探测一次；结果缓存到类级变量，进程内不再重查。"""
        if AgentRuntime._trace_columns_present is not None:
            return AgentRuntime._trace_columns_present
        try:
            result = await self.session.execute(
                text(
                    "SELECT column_name FROM information_schema.columns "
                    "WHERE table_name = 'AgentRun' "
                    "AND column_name IN ('traceProvider', 'traceRunId')"
                )
            )
            cols = {row[0] for row in result.all()}
            AgentRuntime._trace_columns_present = (
                "traceProvider" in cols and "traceRunId" in cols
            )
        except Exception as exc:  # noqa: BLE001
            print(f"[runtime] _detect_trace_columns failed: {exc}")
            AgentRuntime._trace_columns_present = False
        return AgentRuntime._trace_columns_present

    async def _save_run(self, run_id: str, domain_id: str, state: AgentState) -> None:
        has_trace_cols = await self._detect_trace_columns()
        if has_trace_cols:
            sql = text("""
                INSERT INTO "AgentRun" (id, "domainId", "agentCode", source, "userInput", "formInput",
                    "promptSnapshot", "knowledgeHits", output, status, "durationMs",
                    "traceProvider", "traceRunId", "createdAt", "updatedAt")
                VALUES (:id, :domain_id, :agent_code, :source, :user_input, :form_input,
                    :prompt_snapshot, :knowledge_hits, :output, :status, :duration_ms,
                    :trace_provider, :trace_run_id, NOW(), NOW())
            """)
        else:
            # 旧 schema 兼容路径：trace 列还没落库时按原 INSERT 走，trace id 丢就丢
            sql = text("""
                INSERT INTO "AgentRun" (id, "domainId", "agentCode", source, "userInput", "formInput",
                    "promptSnapshot", "knowledgeHits", output, status, "durationMs", "createdAt", "updatedAt")
                VALUES (:id, :domain_id, :agent_code, :source, :user_input, :form_input,
                    :prompt_snapshot, :knowledge_hits, :output, :status, :duration_ms, NOW(), NOW())
            """)
        params: dict[str, Any] = {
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
        }
        if has_trace_cols:
            params["trace_provider"] = state.get("trace_provider")
            params["trace_run_id"] = state.get("trace_run_id")
        await self.session.execute(sql, params)
        await self.session.commit()

    async def run(
        self,
        domain_code: str,
        agent_code: str | None,
        workflow_code: str | None,
        user_input: str,
        form_input: dict[str, Any] | None,
        source: str,
        api_key_id: str | None = None,
    ) -> dict[str, Any]:
        start_time = time.time()
        run_id = f"run_{uuid4().hex[:12]}"

        # ─── trace 决策 + 建根 必须在所有 IO 之前 ───
        # 提前到 _load_* 之前，让 domain / workflow 加载失败也能进 trace。
        # should_trace=False 时整条链路用 tracing_context(enabled=False) disable，
        # 内层 ChatOpenAI / @traceable 也 no-op，避免采样 miss 留零散根（P1 finding）。
        should_trace = _should_trace_request()
        meta = _build_trace_meta(
            domain_code, agent_code, workflow_code, source,
            None, api_key_id, run_id,
        )
        rt = _begin_trace(meta, {
            "user_input": user_input,
            "form_input": form_input or {},
        }) if should_trace else None
        trace_run_id = str(rt.id) if rt is not None else None
        trace_provider = "langsmith" if rt is not None else None

        try:
            with _trace_ctx(rt, should_trace=should_trace):
                domain = await self._load_domain_config(domain_code)
                workflow = await self._load_workflow(domain_code, workflow_code)

                # 用真实命中 workflow 修正 trace meta（caller 没传 workflow_code 但
                # runtime 自动选了最新已发布 workflow 时，早建的 trace 是按 mode:react 打的）
                actual_workflow_code = workflow.get("code") if workflow else None
                _update_trace_path(
                    rt,
                    actual_workflow_code=actual_workflow_code,
                    agent_code=agent_code,
                    source=source,
                )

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
        except Exception as exc:
            _end_trace(rt, error=str(exc) or type(exc).__name__)
            raise

        duration_ms = int((time.time() - start_time) * 1000)
        final_state["status"] = "success"
        final_state["duration_ms"] = duration_ms
        final_state["trace_provider"] = trace_provider
        final_state["trace_run_id"] = trace_run_id

        # _save_run 失败时也要把 trace 收尾，避免 LangSmith 留 orphan root run
        try:
            await self._save_run(run_id, domain["id"], final_state)
        except BaseException as exc:
            _end_trace(rt, error=f"_save_run failed: {exc}")
            raise
        else:
            _end_trace(rt, outputs={
                "structured_result": final_state.get("structured_result"),
                "duration_ms": duration_ms,
            })

        return {
            "runId": run_id,
            "status": final_state["status"],
            "structuredResult": final_state.get("structured_result"),
            "timeline": final_state.get("node_runs", []),
            "toolCalls": final_state.get("tool_calls", []),
            "traceProvider": trace_provider,
            "traceRunId": trace_run_id,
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
        api_key_id: str | None = None,
    ) -> AsyncGenerator[dict[str, Any], None]:
        start_time = time.time()
        run_id = f"run_{uuid4().hex[:12]}"

        # 首轮对话未传 thread_id 时自动生成
        if thread_id is None:
            thread_id = f"thread_{uuid4().hex[:12]}"

        # ─── trace 决策 + 建根 必须在所有 IO + run_started 之前 ───
        # run_started 也挪到 trace 之后 yield，把 traceRunId 带给客户端；
        # 入口级失败（domain/workflow 加载）也能进 trace（修 P2 finding）。
        should_trace = _should_trace_request()
        meta = _build_trace_meta(
            domain_code, agent_code, workflow_code, source,
            thread_id, api_key_id, run_id,
        )
        rt = _begin_trace(meta, {
            "user_input": user_input,
            "form_input": form_input or {},
            "thread_id": thread_id,
        }) if should_trace else None
        trace_run_id = str(rt.id) if rt is not None else None
        trace_provider = "langsmith" if rt is not None else None

        # 客户端拿到 traceRunId 后可以立刻链到 LangSmith
        yield {
            "type": "run_started",
            "runId": run_id,
            "threadId": thread_id,
            "traceProvider": trace_provider,
            "traceRunId": trace_run_id,
        }

        try:
            with _trace_ctx(rt, should_trace=should_trace):
                domain = await self._load_domain_config(domain_code)
                domain_config = domain["config"]
                workflow = await self._load_workflow(domain_code, workflow_code)

                # 用真实命中 workflow 修正 trace meta（caller 没传 workflow_code 但
                # runtime 自动选了最新已发布 workflow 时，早建的 trace 是按 mode:react
                # 打的，按 workflow:xxx 过滤会漏掉这部分流量）
                actual_workflow_code = workflow.get("code") if workflow else None
                _update_trace_path(
                    rt,
                    actual_workflow_code=actual_workflow_code,
                    agent_code=agent_code,
                    source=source,
                )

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
        except BaseException as exc:
            # GeneratorExit / CancelledError / 普通异常都先收尾再 raise
            _end_trace(rt, error=str(exc) or type(exc).__name__)
            raise

        duration_ms = int((time.time() - start_time) * 1000)

        final_state: AgentState = {
            **initial_state,
            "status": "success",
            "duration_ms": duration_ms,
            "trace_provider": trace_provider,
            "trace_run_id": trace_run_id,
        }

        # _save_run 失败时也要把 trace 收尾，避免 LangSmith 留 orphan root run
        try:
            await self._save_run(run_id, domain["id"], final_state)
        except BaseException as exc:
            _end_trace(rt, error=f"_save_run failed: {exc}")
            raise
        else:
            _end_trace(rt, outputs={
                "structured_result": initial_state.get("structured_result"),
                "node_runs": initial_state.get("node_runs"),
                "duration_ms": duration_ms,
            })

        yield {
            "type": "done",
            "runId": run_id,
            "status": "success",
            "durationMs": duration_ms,
            "traceProvider": trace_provider,
            "traceRunId": trace_run_id,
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
