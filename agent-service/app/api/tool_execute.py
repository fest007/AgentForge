"""
工具测试执行端点
提供 POST /tools/execute 接口，用于后台在线测试工具是否正常工作。
"""
from fastapi import APIRouter
from pydantic import BaseModel
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.orm import sessionmaker

from app.config import settings
from app.tools.executor import ToolExecutor

router = APIRouter()


class ToolExecuteRequest(BaseModel):
    toolCode: str
    input: dict[str, Any] = {}


@router.post("/execute")
async def execute_tool(request: ToolExecuteRequest):
    engine = create_async_engine(settings.agent_database_url)
    async_session = sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    async with async_session() as session:
        executor = ToolExecutor(session)
        result = await executor.execute(request.toolCode, request.input)
    await engine.dispose()
    return result
