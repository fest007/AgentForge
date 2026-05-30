"""
AgentForge Agent Service 入口
FastAPI 应用，提供 Agent 执行的 HTTP API。
Next.js 前端通过 /agent/run 和 /agent/run/stream 调用此服务。
"""
# ─── 必须在 import langchain/langsmith 之前注入 .env ───
# uvicorn 启动时不会自动 source .env，但 langsmith 库直接读 os.environ。
# 优先级：进程已有 env > web/.env > 仓库根 .env（不存在则跳过）。
import os
from pathlib import Path


def _load_dotenv() -> None:
    """轻量 dotenv 加载器，避免引入 python-dotenv 多一个依赖。
    只解析 KEY=value / KEY="value" 形式；不覆盖进程已有的同名变量。
    """
    repo_root = Path(__file__).resolve().parents[2]
    candidates = [repo_root / "web" / ".env", repo_root / ".env"]
    for path in candidates:
        if not path.exists():
            continue
        try:
            for line in path.read_text(encoding="utf-8").splitlines():
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, _, val = line.partition("=")
                key = key.strip()
                val = val.strip().strip('"').strip("'")
                if key and key not in os.environ:
                    os.environ[key] = val
        except Exception as exc:  # noqa: BLE001
            print(f"[main] dotenv load failed for {path}: {exc}")


_load_dotenv()
# ────────────────────────────────────────────────────────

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
