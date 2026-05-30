"""
知识检索(RAG)节点
Workflow 模式中的检索步骤：根据用户输入从指定知识库检索相关文档片段，
将结果写入 state.knowledge_hits 供下游 agent 节点作为上下文使用。

节点配置（node_config）字段：
- knowledgeBaseIds: list[str] — 要检索的知识库 ID 列表
- topK: int — 返回结果数（默认 5）
- threshold: float — 分数阈值（默认 0.0，hybrid 模式下分数尺度由 RRF 决定）
- rerankEnabled: bool — 是否走二阶段精排（默认 false）
- queryField: str — 从 state 中取查询语句的字段（默认 user_input，可选 form_input.<key>）
"""
import time
from typing import Any

from langsmith import traceable
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.state import AgentState
from app.rag.retriever import Retriever


def rag_node(config: dict[str, Any], session: AsyncSession):
    # node_config 在 closure 里只读取一次；@traceable 装饰内层 _run（不是工厂），
    # 不然只会 trace「创建 closure」而非节点执行。
    node_config = config.get("nodeConfig", config)

    @traceable(
        run_type="chain",
        name="node:rag",
        metadata={
            "node_type": "rag",
            "node_name": node_config.get("name", "Knowledge Retrieval"),
        },
    )
    async def _run(state: AgentState) -> dict[str, Any]:
        start = time.time()

        kb_ids: list[str] = node_config.get("knowledgeBaseIds", []) or []
        top_k = int(node_config.get("topK", 5))
        threshold = float(node_config.get("threshold", 0.0))
        rerank_enabled = bool(node_config.get("rerankEnabled", False))

        # 默认从 user_input 取查询语句，也支持指定 form_input.<key>
        query = state.get("user_input", "") or ""
        query_field = node_config.get("queryField")
        if query_field and query_field.startswith("form_input."):
            key = query_field.split(".", 1)[1]
            query = (state.get("form_input") or {}).get(key, query)

        knowledge_hits: list[dict[str, Any]] = []
        node_status = "completed"
        error_msg: str | None = None

        if kb_ids and query.strip():
            try:
                retriever = Retriever(session)
                knowledge_hits = await retriever.retrieve(
                    knowledge_base_ids=kb_ids,
                    query=query,
                    top_k=top_k,
                    threshold=threshold,
                    rerank_enabled=rerank_enabled,
                )
            except Exception as exc:  # noqa: BLE001
                # 检索失败不阻断 workflow，仅记录错误并返回空结果
                print(f"[rag_node] retrieve failed: {exc}")
                node_status = "failed"
                error_msg = str(exc)

        duration = int((time.time() - start) * 1000)
        node_runs = state.get("node_runs", []) or []
        node_runs.append({
            "nodeId": "rag",
            "nodeType": "rag",
            "nodeName": node_config.get("name", "Knowledge Retrieval"),
            "status": node_status,
            "durationMs": duration,
            "hits": len(knowledge_hits),
            **({"error": error_msg} if error_msg else {}),
        })

        return {
            **state,
            "knowledge_hits": knowledge_hits,
            "node_runs": node_runs,
        }

    return _run
