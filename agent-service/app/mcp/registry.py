"""
MCP Registry：从 DB 读取 McpServer 配置，构造 transport，并把发现结果写回。
config 字段约定：
- stdio:           {command, args?, env?, cwd?}
- sse:             {url, headers?}
- streamable-http: {url, headers?}
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from langsmith import traceable
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from .client import McpClient
from .transport import (
    SseTransport,
    StdioTransport,
    StreamableHttpTransport,
    Transport,
)

def _parse_json_field(value: Any) -> Any:
    """asyncpg 取出来的 jsonb 已经是 dict/list；text 则需要解析。"""
    if value is None:
        return None
    if isinstance(value, (dict, list)):
        return value
    if isinstance(value, (bytes, bytearray)):
        value = value.decode("utf-8")
    if isinstance(value, str):
        try:
            return json.loads(value)
        except json.JSONDecodeError:
            return None
    return value


def _row_to_dict(row: Any) -> dict[str, Any]:
    data = dict(row)
    for k in ("config", "tools", "resources", "prompts"):
        if k in data:
            data[k] = _parse_json_field(data[k])
    for k in ("createdAt", "updatedAt", "lastPingAt"):
        if k in data and isinstance(data[k], datetime):
            data[k] = data[k].isoformat()
    return data


class McpRegistry:
    """从 DB 读取 MCP 服务器配置；提供 discover / call_tool / ping。"""

    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_server(self, code_or_id: str) -> dict[str, Any] | None:
        result = await self.session.execute(
            text(
                'SELECT * FROM "McpServer" WHERE id = :v OR code = :v LIMIT 1'
            ),
            {"v": code_or_id},
        )
        row = result.mappings().first()
        return _row_to_dict(row) if row else None

    async def list_servers(self, enabled_only: bool = False) -> list[dict[str, Any]]:
        sql = 'SELECT * FROM "McpServer"'
        if enabled_only:
            sql += ' WHERE enabled = TRUE'
        sql += ' ORDER BY "createdAt" DESC'
        result = await self.session.execute(text(sql))
        return [_row_to_dict(r) for r in result.mappings().all()]

    def make_transport(self, server: dict[str, Any]) -> Transport:
        """按 transport 字段实例化对应 Transport。"""
        cfg = server.get("config") or {}
        transport_type = (server.get("transport") or "").lower()
        if transport_type == "stdio":
            return StdioTransport(
                command=cfg.get("command", ""),
                args=cfg.get("args") or [],
                env=cfg.get("env") or {},
                cwd=cfg.get("cwd"),
            )
        if transport_type == "sse":
            return SseTransport(
                sse_url=cfg.get("url", ""),
                headers=cfg.get("headers") or {},
            )
        if transport_type in ("streamable-http", "http"):
            return StreamableHttpTransport(
                url=cfg.get("url", ""),
                headers=cfg.get("headers") or {},
            )
        raise ValueError(f"未知 MCP transport: {transport_type}")

    async def discover(self, code_or_id: str) -> dict[str, Any]:
        """连接 → 拉取 tools/resources/prompts → 写回 DB。"""
        server = await self.get_server(code_or_id)
        if not server:
            raise ValueError(f"MCP server '{code_or_id}' 不存在")
        transport = self.make_transport(server)
        try:
            async with McpClient(transport) as client:
                tools = await client.list_tools()
                resources = await client.list_resources()
                prompts = await client.list_prompts()
                await self._update_status(
                    server["id"],
                    status="connected",
                    tools=tools,
                    resources=resources,
                    prompts=prompts,
                    error=None,
                    bump_ping=True,
                )
                return {
                    "serverId": server["id"],
                    "serverInfo": client.server_info,
                    "capabilities": client.server_capabilities,
                    "tools": tools,
                    "resources": resources,
                    "prompts": prompts,
                }
        except Exception as exc:  # noqa: BLE001
            await self._update_status(
                server["id"],
                status="error",
                error=str(exc),
                bump_ping=False,
            )
            raise

    @traceable(
        run_type="tool",
        name="mcp_call_tool",
        process_inputs=lambda d: {k: v for k, v in d.items() if k != "self"},
    )
    async def call_tool(
        self,
        code_or_id: str,
        tool_name: str,
        arguments: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        server = await self.get_server(code_or_id)
        if not server:
            raise ValueError(f"MCP server '{code_or_id}' 不存在")
        if not server.get("enabled", True):
            raise ValueError(f"MCP server '{code_or_id}' 已禁用")
        transport = self.make_transport(server)
        async with McpClient(transport) as client:
            return await client.call_tool(tool_name, arguments)

    async def ping(self, code_or_id: str) -> dict[str, Any]:
        """测试服务连通性。"""
        server = await self.get_server(code_or_id)
        if not server:
            raise ValueError(f"MCP server '{code_or_id}' 不存在")
        transport = self.make_transport(server)
        try:
            async with McpClient(transport) as client:
                await self._update_status(
                    server["id"],
                    status="connected",
                    error=None,
                    bump_ping=True,
                )
                return {
                    "ok": True,
                    "serverInfo": client.server_info,
                    "capabilities": client.server_capabilities,
                }
        except Exception as exc:  # noqa: BLE001
            await self._update_status(
                server["id"],
                status="error",
                error=str(exc),
                bump_ping=False,
            )
            return {"ok": False, "error": str(exc)}

    async def _update_status(
        self,
        server_id: str,
        *,
        status: str,
        error: str | None = None,
        tools: list[dict[str, Any]] | None = None,
        resources: list[dict[str, Any]] | None = None,
        prompts: list[dict[str, Any]] | None = None,
        bump_ping: bool = False,
    ) -> None:
        sets = ['status = :status', '"lastError" = :err']
        params: dict[str, Any] = {
            "id": server_id,
            "status": status,
            "err": error,
        }
        if tools is not None:
            sets.append('tools = CAST(:tools AS jsonb)')
            params["tools"] = json.dumps(tools, ensure_ascii=False)
        if resources is not None:
            sets.append('resources = CAST(:resources AS jsonb)')
            params["resources"] = json.dumps(resources, ensure_ascii=False)
        if prompts is not None:
            sets.append('prompts = CAST(:prompts AS jsonb)')
            params["prompts"] = json.dumps(prompts, ensure_ascii=False)
        if bump_ping:
            sets.append('"lastPingAt" = :ping_at')
            params["ping_at"] = datetime.now(timezone.utc)
        sql = f'UPDATE "McpServer" SET {", ".join(sets)} WHERE id = :id'
        await self.session.execute(text(sql), params)
        await self.session.commit()
