"""
SSE 传输层：HTTP GET 拿事件流（服务端推送），通过单独 endpoint 用 POST 发送消息。
适配 MCP 旧版 SSE 协议（一个 GET + 一个 POST）。
"""
from __future__ import annotations

import asyncio
import json
from typing import Any
from urllib.parse import urljoin

import httpx

from .base import Transport


class SseTransport(Transport):
    """SSE 双通道：GET sse_url 收消息；POST endpoint_url 发消息。"""

    def __init__(self, sse_url: str, headers: dict[str, str] | None = None):
        self.sse_url = sse_url
        self.headers = headers or {}
        self._client: httpx.AsyncClient | None = None
        self._endpoint_url: str | None = None
        self._endpoint_ready = asyncio.Event()
        self._queue: asyncio.Queue[dict[str, Any] | None] = asyncio.Queue()
        self._reader_task: asyncio.Task[Any] | None = None

    async def connect(self) -> None:
        if self._client is not None:
            return
        if not self.sse_url:
            raise ValueError("SSE transport 缺少 url")
        self._client = httpx.AsyncClient(
            timeout=httpx.Timeout(connect=10.0, read=None, write=10.0, pool=10.0)
        )
        self._reader_task = asyncio.create_task(self._read_loop())
        # 等服务端推送 endpoint 事件后才能发消息
        try:
            await asyncio.wait_for(self._endpoint_ready.wait(), timeout=15.0)
        except asyncio.TimeoutError as exc:
            await self.close()
            raise RuntimeError("SSE endpoint 握手超时") from exc

    async def close(self) -> None:
        if self._reader_task and not self._reader_task.done():
            self._reader_task.cancel()
            try:
                await self._reader_task
            except (asyncio.CancelledError, Exception):  # noqa: BLE001
                pass
            self._reader_task = None
        if self._client:
            await self._client.aclose()
            self._client = None

    async def send(self, message: dict[str, Any]) -> None:
        if not self._client or not self._endpoint_url:
            raise RuntimeError("SSE transport 未握手完成")
        resp = await self._client.post(
            self._endpoint_url,
            json=message,
            headers={**self.headers, "Content-Type": "application/json"},
        )
        resp.raise_for_status()

    async def receive(self, timeout: float | None = None) -> dict[str, Any] | None:
        if timeout is not None:
            return await asyncio.wait_for(self._queue.get(), timeout=timeout)
        return await self._queue.get()

    async def _read_loop(self) -> None:
        """持续读取 SSE 流，把 message 事件放入队列；endpoint 事件用于设置发送地址。"""
        assert self._client is not None
        try:
            async with self._client.stream(
                "GET",
                self.sse_url,
                headers={**self.headers, "Accept": "text/event-stream"},
            ) as resp:
                resp.raise_for_status()
                event = ""
                data_lines: list[str] = []
                async for raw_line in resp.aiter_lines():
                    if raw_line == "":
                        if data_lines:
                            self._dispatch_event(event or "message", "\n".join(data_lines))
                        event = ""
                        data_lines = []
                        continue
                    if raw_line.startswith(":"):
                        continue  # SSE 注释
                    if raw_line.startswith("event:"):
                        event = raw_line[6:].strip()
                    elif raw_line.startswith("data:"):
                        data_lines.append(raw_line[5:].lstrip())
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001
            pass
        finally:
            await self._queue.put(None)

    def _dispatch_event(self, event: str, data: str) -> None:
        if event == "endpoint":
            # endpoint 路径可能是相对路径，需要拼接
            self._endpoint_url = urljoin(self.sse_url, data.strip())
            self._endpoint_ready.set()
            return
        if event == "message":
            try:
                self._queue.put_nowait(json.loads(data))
            except json.JSONDecodeError:
                pass
