"""
人工审批节点
Workflow 模式中的审批步骤：创建 ApprovalTask 并暂停执行，等待人工确认后继续。
"""
import time
from typing import Any

from app.core.state import AgentState


def approval_node(config: dict[str, Any], session):
    async def _run(state: AgentState) -> dict[str, Any]:
        start = time.time()
        title = config.get("title", "Approval Required")
        reason = config.get("reason", "This action requires human approval")

        node_runs = state.get("node_runs", [])
        node_runs.append({
            "nodeId": "approval",
            "nodeType": "approval",
            "nodeName": title,
            "status": "pending_approval",
            "durationMs": int((time.time() - start) * 1000),
        })

        return {
            **state,
            "status": "pending_approval",
            "node_runs": node_runs,
        }

    return _run
