"""
外部 API 鉴权与限流
- verify_api_key: 校验 Bearer token，比对 SHA-256 hash，返回 ApiKey 行
- check_rate_limit: Redis 滑动窗口（ZSET）双层限流：单 key + 全局
- log_call: 异步写入 ApiCallLog
"""
from __future__ import annotations

import hashlib
import secrets
import time
from typing import Any

from fastapi import HTTPException, Request, status
from redis.asyncio import Redis
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings

GLOBAL_RATE_LIMIT_PER_MIN = 1000
WINDOW_SECONDS = 60

_redis: Redis | None = None


async def get_redis() -> Redis:
    """单例 Redis 客户端。"""
    global _redis
    if _redis is None:
        _redis = Redis.from_url(settings.redis_url, decode_responses=True)
    return _redis


def hash_api_key(plain: str) -> str:
    """SHA-256 哈希 API key。"""
    return hashlib.sha256(plain.encode("utf-8")).hexdigest()


def extract_bearer(request: Request) -> str:
    """从 Authorization header 提取 Bearer token。"""
    auth = request.headers.get("authorization") or request.headers.get("Authorization")
    if not auth or not auth.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or malformed Authorization header (expect: Bearer <key>)",
        )
    return auth.split(" ", 1)[1].strip()


async def verify_api_key(request: Request, session: AsyncSession) -> dict[str, Any]:
    """
    校验 Bearer token：
    1. 取 token，SHA-256 后查 ApiKey 表
    2. 校验 enabled、expiresAt
    3. 返回 ApiKey 行 dict
    """
    token = extract_bearer(request)
    hashed = hash_api_key(token)

    result = await session.execute(
        text(
            'SELECT id, name, prefix, scopes, "workflowIds", "domainCodes", '
            '"rateLimit", enabled, "expiresAt" '
            'FROM "ApiKey" WHERE "hashedKey" = :h'
        ),
        {"h": hashed},
    )
    row = result.mappings().first()
    if not row:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid API key")

    api_key = dict(row)
    if not api_key["enabled"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="API key disabled")
    if api_key.get("expiresAt"):
        # 与当前时间比较；过期则 403
        from datetime import datetime, timezone
        expires = api_key["expiresAt"]
        now = datetime.now(timezone.utc) if expires.tzinfo else datetime.utcnow()
        if expires < now:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="API key expired")

    # 异步更新 lastUsedAt（不等待）
    await session.execute(
        text('UPDATE "ApiKey" SET "lastUsedAt" = NOW() WHERE id = :id'),
        {"id": api_key["id"]},
    )
    await session.commit()

    return api_key


async def check_rate_limit(api_key: dict[str, Any]) -> None:
    """
    Redis 滑动窗口限流（ZSET + score=timestamp）：
    - 全局：所有 key 共享 GLOBAL_RATE_LIMIT_PER_MIN
    - 单 key：api_key['rateLimit']
    任一超限 → 429
    """
    redis = await get_redis()
    now_ms = int(time.time() * 1000)
    window_start = now_ms - WINDOW_SECONDS * 1000

    key_id = api_key["id"]
    per_key_limit = int(api_key.get("rateLimit") or 100)

    per_key = f"ratelimit:key:{key_id}"
    global_key = "ratelimit:global"

    # 滑动窗口：先剔除过期项，再统计
    pipe = redis.pipeline()
    pipe.zremrangebyscore(per_key, 0, window_start)
    pipe.zcard(per_key)
    pipe.zremrangebyscore(global_key, 0, window_start)
    pipe.zcard(global_key)
    _, per_count, _, global_count = await pipe.execute()

    if per_count >= per_key_limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Rate limit exceeded ({per_key_limit}/min per key)",
            headers={"Retry-After": "60"},
        )
    if global_count >= GLOBAL_RATE_LIMIT_PER_MIN:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Global rate limit exceeded ({GLOBAL_RATE_LIMIT_PER_MIN}/min)",
            headers={"Retry-After": "60"},
        )

    # 记录本次请求
    # member 必须唯一：同一 key 在同一毫秒打进来的多个请求若共用 "{ms}:{key}"，
    # ZSET 会按 member 去重，导致 zcard 把 N 次并发算成 1 次，限流被低估。
    # 加 16 hex 随机后缀（64 bit 熵），同毫秒碰撞概率可忽略。
    member = f"{now_ms}:{key_id}:{secrets.token_hex(8)}"
    pipe = redis.pipeline()
    pipe.zadd(per_key, {member: now_ms})
    pipe.expire(per_key, WINDOW_SECONDS * 2)
    pipe.zadd(global_key, {member: now_ms})
    pipe.expire(global_key, WINDOW_SECONDS * 2)
    await pipe.execute()


def assert_scope(api_key: dict[str, Any], required: str) -> None:
    """断言 ApiKey 拥有指定 scope。scopes 为 JSON 数组。"""
    scopes = api_key.get("scopes") or []
    if isinstance(scopes, str):
        import json
        try:
            scopes = json.loads(scopes)
        except Exception:
            scopes = []
    if "*" in scopes or required in scopes:
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=f"Missing scope: {required}",
    )


def assert_workflow_allowed(api_key: dict[str, Any], workflow_id: str | None) -> None:
    """如果 ApiKey 限定了 workflowIds，则只允许这些 ID。"""
    allowed = api_key.get("workflowIds") or []
    if not allowed:
        return  # 空 = 不限制
    if workflow_id not in allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="API key not authorized for this workflow",
        )


async def log_api_call(
    session: AsyncSession,
    api_key_id: str,
    endpoint: str,
    method: str,
    status_code: int,
    duration_ms: int,
    workflow_id: str | None = None,
    request_size: int | None = None,
    response_size: int | None = None,
    error_message: str | None = None,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> None:
    """写入调用日志，失败时静默吞掉以避免影响主流程。"""
    try:
        await session.execute(
            text("""
                INSERT INTO "ApiCallLog" (
                    id, "apiKeyId", "workflowId", endpoint, method, "statusCode",
                    "durationMs", "requestSize", "responseSize", "errorMessage",
                    "ipAddress", "userAgent", "createdAt"
                ) VALUES (
                    'log_' || substr(md5(random()::text), 1, 16),
                    :api_key_id, :workflow_id, :endpoint, :method, :status_code,
                    :duration_ms, :request_size, :response_size, :error_message,
                    :ip_address, :user_agent, NOW()
                )
            """),
            {
                "api_key_id": api_key_id,
                "workflow_id": workflow_id,
                "endpoint": endpoint,
                "method": method,
                "status_code": status_code,
                "duration_ms": duration_ms,
                "request_size": request_size,
                "response_size": response_size,
                "error_message": error_message,
                "ip_address": ip_address,
                "user_agent": user_agent,
            },
        )
        await session.commit()
    except Exception:  # noqa: BLE001
        pass
