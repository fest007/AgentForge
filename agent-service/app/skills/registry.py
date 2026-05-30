"""
Skill 注册表
从数据库 Skill 表读取技能定义，供 SkillExecutor / 工作流节点 / 外部 API 复用。
"""
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


class SkillRegistry:
    """Skill 表的薄封装。所有 SQL 查询统一在这里收口。"""

    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_skill(self, code_or_id: str) -> dict[str, Any] | None:
        """按 code 查询，找不到时再按 id 找；只返回 enabled=true 的记录。"""
        result = await self.session.execute(
            text("""
                SELECT * FROM "Skill"
                WHERE (code = :key OR id = :key) AND enabled = true
                LIMIT 1
            """),
            {"key": code_or_id},
        )
        row = result.mappings().first()
        return dict(row) if row else None

    async def list_skills(
        self,
        category: str | None = None,
        skill_type: str | None = None,
    ) -> list[dict[str, Any]]:
        """列出所有技能，可按 category / type 过滤。"""
        clauses = []
        params: dict[str, Any] = {}
        if category:
            clauses.append("category = :category")
            params["category"] = category
        if skill_type:
            clauses.append('"type" = :skill_type')
            params["skill_type"] = skill_type
        where = (" WHERE " + " AND ".join(clauses)) if clauses else ""
        result = await self.session.execute(
            text(f'SELECT * FROM "Skill"{where} ORDER BY "createdAt" DESC'),
            params,
        )
        return [dict(row) for row in result.mappings().all()]
