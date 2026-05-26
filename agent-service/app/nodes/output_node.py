"""
输出格式化节点
Workflow 模式的最后一步：将 state.structured_result 整理为最终输出格式。
"""
from typing import Any

from app.core.state import AgentState


def output_node(config: dict[str, Any]):
    async def _run(state: AgentState) -> dict[str, Any]:
        return {**state, "status": "success"}

    return _run
