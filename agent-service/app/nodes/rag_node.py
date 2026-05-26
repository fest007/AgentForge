"""
知识检索(RAG)节点
Workflow 模式中的检索步骤：根据用户输入从指定知识库检索相关文档片段，
将结果写入 state.knowledge_hits 供下游 agent 节点作为上下文使用。
"""
import time
from typing import Any

from app.core.state import AgentState


def rag_node(config: dict[str, Any], session):
    async def _run(state: AgentState) -> dict[str, Any]:
        start = time.time()
        knowledge_hits = [
            {
                "content": "This is a mock knowledge retrieval result.",
                "source": "mock_knowledge_base",
                "score": 0.92,
            }
        ]

        duration = int((time.time() - start) * 1000)
        node_runs = state.get("node_runs", [])
        node_runs.append({
            "nodeId": "rag",
            "nodeType": "rag",
            "nodeName": config.get("name", "Knowledge Retrieval"),
            "status": "completed",
            "durationMs": duration,
        })

        return {
            **state,
            "knowledge_hits": knowledge_hits,
            "node_runs": node_runs,
        }

    return _run
