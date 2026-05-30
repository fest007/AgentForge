from fastapi import APIRouter

from app.api.agent_run import router as agent_run_router
from app.api.domains import router as domains_router
from app.api.external import router as external_router
from app.api.knowledge import router as knowledge_router
from app.api.mcp import router as mcp_router
from app.api.skill import router as skill_router
from app.api.tool_execute import router as tool_execute_router

api_router = APIRouter()
api_router.include_router(agent_run_router, prefix="/agent", tags=["agent"])
api_router.include_router(domains_router, prefix="/domains", tags=["domains"])
api_router.include_router(tool_execute_router, prefix="/tools", tags=["tools"])
api_router.include_router(knowledge_router, prefix="/knowledge", tags=["knowledge"])
api_router.include_router(skill_router, prefix="/skills", tags=["skills"])
api_router.include_router(mcp_router, prefix="/mcp", tags=["mcp"])
api_router.include_router(external_router, prefix="/v1", tags=["external"])
