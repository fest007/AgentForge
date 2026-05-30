"""
Agent 执行 API 路由
- POST /run — 同步执行，等待完整结果返回
- POST /run/stream — 流式执行，通过 SSE 逐步推送事件（token、tool_call、done 等）
- POST /runs/{run_id}/resume — 恢复被暂停的执行（如人工审批后继续）
"""
from typing import Any

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.runtime import AgentRuntime
from app.db.session import get_session

router = APIRouter()


class AgentRunRequest(BaseModel):
    domainCode: str
    agentCode: str | None = None
    workflowCode: str | None = None
    userInput: str
    formInput: dict[str, Any] | None = None
    source: str = "front_app"
    conversationHistory: list[dict[str, str]] | None = None
    threadId: str | None = None


class AgentRunResponse(BaseModel):
    runId: str
    status: str
    structuredResult: dict[str, Any] | None = None
    timeline: list[dict[str, Any]] = []
    toolCalls: list[dict[str, Any]] = []
    # 端到端透传 LangSmith trace 引用；前端用它跳转到对应 trace 树
    traceProvider: str | None = None
    traceRunId: str | None = None


@router.post("/run")
async def run_agent(
    request: AgentRunRequest,
    session: AsyncSession = Depends(get_session),
) -> AgentRunResponse:
    runtime = AgentRuntime(session)
    result = await runtime.run(
        domain_code=request.domainCode,
        agent_code=request.agentCode,
        workflow_code=request.workflowCode,
        user_input=request.userInput,
        form_input=request.formInput,
        source=request.source,
    )
    return AgentRunResponse(**result)


@router.post("/run/stream")
async def run_agent_stream(
    request: AgentRunRequest,
    session: AsyncSession = Depends(get_session),
):
    import json

    runtime = AgentRuntime(session)

    async def event_generator():
        async for event in runtime.run_stream(
            domain_code=request.domainCode,
            agent_code=request.agentCode,
            workflow_code=request.workflowCode,
            user_input=request.userInput,
            form_input=request.formInput,
            source=request.source,
            conversation_history=request.conversationHistory,
            thread_id=request.threadId,
        ):
            yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/runs/{run_id}/resume")
async def resume_run(
    run_id: str,
    action: dict[str, Any],
    session: AsyncSession = Depends(get_session),
):
    runtime = AgentRuntime(session)
    result = await runtime.resume(run_id, action)
    return result
