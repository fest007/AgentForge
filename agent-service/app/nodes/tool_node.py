"""
工具调用节点
Workflow 模式中的工具执行步骤：调用指定工具并将结果写入 state.intermediate_results。
"""
import json
import time
from typing import Any

from langsmith import traceable

from app.core.state import AgentState


def tool_node(config: dict[str, Any], session):
    # tool_node 在 graph_builder/runtime 里直接传 node_config（无 nodeConfig 包裹）
    @traceable(
        run_type="chain",
        name="node:tool",
        metadata={
            "node_type": "tool",
            "tool_code": config.get("toolCode", "unknown"),
        },
    )
    async def _run(state: AgentState) -> dict[str, Any]:
        start = time.time()
        tool_code = config.get("toolCode", "unknown")
        mock_output = config.get("mockResponse", {"result": "Mock tool execution result"})

        tool_call = {
            "toolCode": tool_code,
            "input": state.get("form_input", {}),
            "output": mock_output,
            "status": "success",
            "durationMs": int((time.time() - start) * 1000),
        }

        tool_calls = state.get("tool_calls", [])
        tool_calls.append(tool_call)

        node_runs = state.get("node_runs", [])
        node_runs.append({
            "nodeId": f"tool_{tool_code}",
            "nodeType": "tool",
            "nodeName": config.get("name", f"Tool: {tool_code}"),
            "status": "completed",
            "durationMs": tool_call["durationMs"],
        })

        intermediate = state.get("intermediate_results", {})
        intermediate[tool_code] = mock_output

        return {
            **state,
            "tool_calls": tool_calls,
            "node_runs": node_runs,
            "intermediate_results": intermediate,
        }

    return _run
