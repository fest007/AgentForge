"""
工具注册表
从数据库 Tool 表查询可用工具定义，供 ToolExecutor 和 ReactAgent 使用。
"""
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


class ToolRegistry:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_tool(self, tool_code: str) -> dict[str, Any] | None:
        result = await self.session.execute(
            text('SELECT * FROM "Tool" WHERE code = :code AND enabled = true'),
            {"code": tool_code},
        )
        row = result.mappings().first()
        return dict(row) if row else None

    async def get_tools_for_domain(self, tool_codes: list[str]) -> list[dict[str, Any]]:
        if not tool_codes:
            return []
        result = await self.session.execute(
            text('SELECT * FROM "Tool" WHERE code = ANY(:codes) AND enabled = true'),
            {"codes": tool_codes},
        )
        return [dict(row) for row in result.mappings().all()]

    async def list_tools(self) -> list[dict[str, Any]]:
        result = await self.session.execute(
            text('SELECT * FROM "Tool" ORDER BY "createdAt" DESC')
        )
        return [dict(row) for row in result.mappings().all()]
