"""
streamable-http 传输层：每条消息一次 POST，响应可能是 application/json
或 text/event-stream（流式）。新版 MCP 协议推荐方式。
"""
from __future__ import annotations

import asyncio
import json
from typing import Any

import httpx

from .base import Transport


class StreamableHttpTransport(Transport):
    """单端点 POST：req 一次往返，resp 可能流式返回多条消息。"""

    def __init__(self, url: str, headers: dict[str, str] | None = None):
        self.url = url
        self.headers = headers or {}
        self._client: httpx.AsyncClient | None = None
        self._session_id: str | None = None
        self._queue: asyncio.Queue[dict[str, Any] | None] = asyncio.Queue()

    async def connect(self) -> None:
        if self._client is not None:
            return
        if not self.url:
            raise ValueError("streamable-http transport 缺少 url")
        self._client = httpx.AsyncClient(
            timeout=httpx.Timeout(connect=10.0, read=60.0, write=10.0, pool=10.0)
        )

    async def close(self) -> None:
        if self._client:
            await self._client.aclose()
            self._client = None

    async def send(self, message: dict[str, Any]) -> None:
        if not self._client:
            raise RuntimeError("http transport 未连接")
        headers = {
            **self.headers,
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
        }
        if self._session_id:
            headers["Mcp-Session-Id"] = self._session_id

        async with self._client.stream(
            "POST", self.url, json=message, headers=headers
        ) as resp:
            # 服务端可能在第一次响应里下发 session id，记下来供后续请求使用
            sid = resp.headers.get("Mcp-Session-Id") or resp.headers.get("mcp-session-id")
            if sid:
                self._session_id = sid

            # 202 表示通知已接收，无 body
            if resp.status_code == 202:
                return
            resp.raise_for_status()
            content_type = resp.headers.get("content-type", "").lower()
            if "text/event-stream" in content_type:
                await self._consume_sse(resp)
            else:
                # JSON 单条响应
                body = await resp.aread()
                if not body:
                    return
                try:
                    data = json.loads(body)
                except json.JSONDecodeError:
                    return
                if isinstance(data, list):
                    for item in data:
                        await self._queue.put(item)
                else:
                    await self._queue.put(data)

    async def receive(self, timeout: float | None = None) -> dict[str, Any] | None:
        if timeout is not None:
            return await asyncio.wait_for(self._queue.get(), timeout=timeout)
        return await self._queue.get()

    async def _consume_sse(self, resp: httpx.Response) -> None:
        """解析 SSE 流，把每条 message 事件 enqueue。"""
        event = ""
        data_lines: list[str] = []
        async for line in resp.aiter_lines():
            if line == "":
                if data_lines:
                    if event in ("", "message"):
                        try:
                            await self._queue.put(json.loads("\n".join(data_lines)))
                        except json.JSONDecodeError:
                            pass
                event = ""
                data_lines = []
                continue
            if line.startswith(":"):
                continue
            if line.startswith("event:"):
                event = line[6:].strip()
            elif line.startswith("data:"):
                data_lines.append(line[5:].lstrip())
