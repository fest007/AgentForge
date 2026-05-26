"""
条件分支节点
Workflow 模式中的条件判断步骤：根据上游输出评估条件表达式，决定走哪条分支。
"""
import time
from typing import Any

from app.core.state import AgentState


def condition_node(config: dict[str, Any]):
    async def _run(state: AgentState) -> dict[str, Any]:
        start = time.time()
        expression = config.get("expression", "true")

        result = state.get("structured_result", {})
        intermediate = state.get("intermediate_results", {})

        eval_context = {"result": result, "intermediate": intermediate, "state": state}

        try:
            condition_met = bool(eval(expression, {"__builtins__": {}}, eval_context))
        except Exception:
            condition_met = True

        node_runs = state.get("node_runs", [])
        node_runs.append({
            "nodeId": "condition",
            "nodeType": "condition",
            "nodeName": config.get("name", "Condition Check"),
            "status": "completed",
            "durationMs": int((time.time() - start) * 1000),
            "output": {"conditionMet": condition_met},
        })

        return {
            **state,
            "node_runs": node_runs,
            "intermediate_results": {
                **intermediate,
                "_condition_result": condition_met,
            },
        }

    return _run
