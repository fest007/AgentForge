"""
Skill 执行 API
- POST /skills/execute  在线测试技能：传 skillCode + input，返回 {output, status, durationMs, steps?}
- GET  /skills          列出所有可用技能（供节点面板下拉）
"""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.skills.executor import SkillExecutor
from app.skills.registry import SkillRegistry

router = APIRouter()


class SkillExecuteRequest(BaseModel):
    skillCode: str
    input: dict[str, Any] = {}


@router.post("/execute")
async def execute_skill(
    request: SkillExecuteRequest,
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    """按 skillCode 执行单个技能并返回结果。"""
    executor = SkillExecutor(session)
    return await executor.execute(request.skillCode, request.input)


@router.get("")
async def list_skills(
    category: str | None = None,
    type: str | None = None,
    session: AsyncSession = Depends(get_session),
) -> list[dict[str, Any]]:
    """列出技能，按 category / type 过滤。前端节点面板用得到。"""
    registry = SkillRegistry(session)
    return await registry.list_skills(category=category, skill_type=type)
