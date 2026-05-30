"""
MCP 工具节点
Workflow 模式中调用一个 MCP 服务器上的工具。

节点配置（node_config）字段：
- mcpServerId: str   — McpServer.id 或 code
- toolName:    str   — 该 MCP server 上的工具名（来自 discover 结果）
- argumentMap: dict | None — 参数映射；值为字符串时按模板渲染（同 skill_node）
- outputKey:   str | None  — 写入 intermediate_results 的 key（默认 toolName）
"""
from __future__ import annotations

import time
from typing import Any

from langsmith import traceable
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.state import AgentState
from app.mcp import McpRegistry
from app.nodes.skill_node import _render_str  # 复用模板渲染


def _build_arguments(argument_map: dict[str, Any] | None, state: AgentState) -> dict[str, Any]:
    """渲染 MCP 工具参数，支持字符串模板。"""
    if not argument_map:
        return {}
    out: dict[str, Any] = {}
    for key, val in argument_map.items():
        if isinstance(val, str):
            out[key] = _render_str(val, state)
        else:
            out[key] = val
    return out


def mcp_tool_node(config: dict[str, Any], session: AsyncSession):
    node_config = config.get("nodeConfig", config)

    @traceable(
        run_type="chain",
        name="node:mcp_tool",
        metadata={
            "node_type": "mcp_tool",
            "mcp_server_id": node_config.get("mcpServerId") or "",
            "tool_name": node_config.get("toolName") or "",
        },
    )
    async def _run(state: AgentState) -> dict[str, Any]:
        start = time.time()
        server_id = node_config.get("mcpServerId") or ""
        tool_name = node_config.get("toolName") or ""
        output_key = node_config.get("outputKey") or tool_name or "mcp_tool"

        result: Any = None
        node_status = "completed"
        error_msg: str | None = None

        if not server_id or not tool_name:
            node_status = "failed"
            error_msg = "mcp_tool_node 缺少 mcpServerId 或 toolName"
        else:
            try:
                arguments = _build_arguments(node_config.get("argumentMap"), state)
                registry = McpRegistry(session)
                # call_tool 返回 {content: [...], isError?: bool, ...}
                result = await registry.call_tool(server_id, tool_name, arguments)
                if isinstance(result, dict) and result.get("isError"):
                    node_status = "failed"
                    error_msg = "MCP tool 返回 isError=true"
            except Exception as exc:  # noqa: BLE001
                node_status = "failed"
                error_msg = str(exc)

        duration = int((time.time() - start) * 1000)
        intermediate = state.get("intermediate_results") or {}
        intermediate[output_key] = result

        node_runs = state.get("node_runs") or []
        node_runs.append({
            "nodeId": f"mcp_{tool_name}",
            "nodeType": "mcp_tool",
            "nodeName": node_config.get("name") or f"MCP: {tool_name}",
            "status": node_status,
            "durationMs": duration,
            **({"error": error_msg} if error_msg else {}),
        })

        return {
            **state,
            "intermediate_results": intermediate,
            "node_runs": node_runs,
        }

    return _run
