"""
外部 API v1 端点（router 在 app/api/router.py 以 prefix="/v1" 挂载）
- POST /v1/workflows/{id}/run         同步执行（结构化结果）
- POST /v1/workflows/{id}/run/stream  SSE 流式执行
均需 Bearer 鉴权 + 双层限流 + apiEnabled 校验。
"""
from __future__ import annotations

import json
import time
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.auth import (
    assert_scope,
    assert_workflow_allowed,
    check_rate_limit,
    log_api_call,
    verify_api_key,
)
from app.core.runtime import AgentRuntime
from app.db.session import get_session

router = APIRouter()


class WorkflowRunRequest(BaseModel):
    userInput: str
    formInput: dict[str, Any] | None = None
    conversationHistory: list[dict[str, str]] | None = None
    threadId: str | None = None


async def _load_workflow_for_api(
    session: AsyncSession,
    workflow_id: str,
    api_key: dict[str, Any],
) -> dict[str, Any]:
    """按 id 或 code 加载 workflow，并做权限/启用校验。"""
    result = await session.execute(
        text(
            'SELECT id, code, "domainCode", definition, status, "apiEnabled" '
            'FROM "WorkflowDefinition" '
            'WHERE (id = :wid OR code = :wid) AND status = \'published\' '
            'ORDER BY version DESC LIMIT 1'
        ),
        {"wid": workflow_id},
    )
    row = result.mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="Workflow not found or not published")
    workflow = dict(row)
    if not workflow.get("apiEnabled"):
        raise HTTPException(status_code=403, detail="Workflow API is disabled")

    assert_workflow_allowed(api_key, workflow["id"])
    # 域限制
    allowed_domains = api_key.get("domainCodes") or []
    if allowed_domains and workflow["domainCode"] not in allowed_domains:
        raise HTTPException(status_code=403, detail="API key not authorized for this domain")

    return workflow


@router.post("/workflows/{workflow_id}/run")
async def run_workflow(
    workflow_id: str,
    body: WorkflowRunRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
):
    """同步执行已发布、apiEnabled=true 的 workflow。"""
    start = time.time()
    api_key = await verify_api_key(request, session)
    assert_scope(api_key, "workflow:execute")
    await check_rate_limit(api_key)

    workflow = await _load_workflow_for_api(session, workflow_id, api_key)

    error_message: str | None = None
    status_code = 200
    result: dict[str, Any] = {}
    try:
        runtime = AgentRuntime(session)
        result = await runtime.run(
            domain_code=workflow["domainCode"],
            agent_code=None,
            workflow_code=workflow["code"],
            user_input=body.userInput,
            form_input=body.formInput,
            source="external_api",
            api_key_id=api_key["id"],
        )
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001
        status_code = 500
        error_message = str(exc)
        raise HTTPException(status_code=500, detail=error_message)
    finally:
        duration = int((time.time() - start) * 1000)
        await log_api_call(
            session=session,
            api_key_id=api_key["id"],
            endpoint=f"/v1/workflows/{workflow_id}/run",
            method="POST",
            status_code=status_code,
            duration_ms=duration,
            workflow_id=workflow["id"],
            error_message=error_message,
            ip_address=request.client.host if request.client else None,
            user_agent=request.headers.get("user-agent"),
        )

    return result


@router.post("/workflows/{workflow_id}/run/stream")
async def run_workflow_stream(
    workflow_id: str,
    body: WorkflowRunRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
):
    """SSE 流式执行。每条事件 `data: <json>\n\n`。"""
    start = time.time()
    api_key = await verify_api_key(request, session)
    assert_scope(api_key, "workflow:execute")
    await check_rate_limit(api_key)
    workflow = await _load_workflow_for_api(session, workflow_id, api_key)

    runtime = AgentRuntime(session)

    async def event_generator():
        error_message: str | None = None
        try:
            async for event in runtime.run_stream(
                domain_code=workflow["domainCode"],
                agent_code=None,
                workflow_code=workflow["code"],
                user_input=body.userInput,
                form_input=body.formInput,
                source="external_api",
                conversation_history=body.conversationHistory,
                thread_id=body.threadId,
                api_key_id=api_key["id"],
            ):
                yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
        except Exception as exc:  # noqa: BLE001
            error_message = str(exc)
            err = {"type": "error", "message": error_message}
            yield f"data: {json.dumps(err, ensure_ascii=False)}\n\n"
        finally:
            duration = int((time.time() - start) * 1000)
            await log_api_call(
                session=session,
                api_key_id=api_key["id"],
                endpoint=f"/v1/workflows/{workflow_id}/run/stream",
                method="POST",
                status_code=200 if not error_message else 500,
                duration_ms=duration,
                workflow_id=workflow["id"],
                error_message=error_message,
                ip_address=request.client.host if request.client else None,
                user_agent=request.headers.get("user-agent"),
            )

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/workflows")
async def list_authorized_workflows(
    request: Request,
    session: AsyncSession = Depends(get_session),
):
    """列出 ApiKey 可访问的、已发布且 apiEnabled 的 workflow。"""
    api_key = await verify_api_key(request, session)
    assert_scope(api_key, "workflow:read")

    result = await session.execute(
        text(
            'SELECT id, code, name, "domainCode", "inputSchema", "outputSchema", version '
            'FROM "WorkflowDefinition" '
            'WHERE status = \'published\' AND "apiEnabled" = true'
        )
    )
    rows = [dict(r) for r in result.mappings().all()]

    allowed_workflow_ids = api_key.get("workflowIds") or []
    allowed_domains = api_key.get("domainCodes") or []
    if allowed_workflow_ids:
        rows = [r for r in rows if r["id"] in allowed_workflow_ids]
    if allowed_domains:
        rows = [r for r in rows if r["domainCode"] in allowed_domains]

    return {"items": rows, "total": len(rows)}
