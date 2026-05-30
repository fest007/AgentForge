"""
MCP API
- GET  /mcp/servers                  列出所有 MCP 服务（节点面板用）
- POST /mcp/servers/{id}/discover    连接服务并刷新 tools/resources/prompts
- POST /mcp/servers/{id}/ping        测试连通性
- POST /mcp/servers/{id}/call-tool   调用某个 MCP 工具
"""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.mcp import McpRegistry

router = APIRouter()


class CallToolRequest(BaseModel):
    toolName: str
    arguments: dict[str, Any] = {}


@router.get("/servers")
async def list_servers(
    enabled_only: bool = False,
    session: AsyncSession = Depends(get_session),
) -> list[dict[str, Any]]:
    """列出所有 MCP 服务器（前端节点面板可调用）。"""
    registry = McpRegistry(session)
    return await registry.list_servers(enabled_only=enabled_only)


@router.post("/servers/{server_id}/discover")
async def discover_server(
    server_id: str,
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    """连接 MCP 服务并刷新工具/资源/prompt 列表。"""
    registry = McpRegistry(session)
    try:
        return await registry.discover(server_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"MCP discover 失败: {exc}")


@router.post("/servers/{server_id}/ping")
async def ping_server(
    server_id: str,
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    """测试连通性。失败时不抛 5xx，把错误塞进 ok=false 返回。"""
    registry = McpRegistry(session)
    try:
        return await registry.ping(server_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.post("/servers/{server_id}/call-tool")
async def call_tool(
    server_id: str,
    request: CallToolRequest,
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    """调用某个 MCP 工具，返回原始结果（含 content 数组等）。"""
    registry = McpRegistry(session)
    try:
        result = await registry.call_tool(server_id, request.toolName, request.arguments)
        return {"ok": True, "result": result}
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"MCP call-tool 失败: {exc}")
