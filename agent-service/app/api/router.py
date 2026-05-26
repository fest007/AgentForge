from fastapi import APIRouter

from app.api.agent_run import router as agent_run_router
from app.api.domains import router as domains_router
from app.api.tool_execute import router as tool_execute_router

api_router = APIRouter()
api_router.include_router(agent_run_router, prefix="/agent", tags=["agent"])
api_router.include_router(domains_router, prefix="/domains", tags=["domains"])
api_router.include_router(tool_execute_router, prefix="/tools", tags=["tools"])
