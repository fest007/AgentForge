"""
AgentForge Agent Service 入口
FastAPI 应用，提供 Agent 执行的 HTTP API。
Next.js 前端通过 /agent/run 和 /agent/run/stream 调用此服务。
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.router import api_router
from app.core.checkpointer import get_checkpointer, close_checkpointer
from app.db.session import engine


@asynccontextmanager
async def lifespan(app: FastAPI):
    # 启动时初始化 checkpointer，自动创建 checkpoint 表
    await get_checkpointer()
    yield
    await close_checkpointer()
    await engine.dispose()


app = FastAPI(title="AgentForge Agent Service", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)
