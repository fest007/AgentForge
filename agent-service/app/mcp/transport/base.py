"""
MCP 传输层抽象基类。
所有传输实现（stdio / sse / streamable-http）都需提供 connect/close/send/receive。
"""
from __future__ import annotations

import abc
from typing import Any


class Transport(abc.ABC):
    """传输层抽象基类。每个连接对应一个 Transport 实例。"""

    @abc.abstractmethod
    async def connect(self) -> None:
        """建立连接（启动子进程、打开 SSE 流等）。"""

    @abc.abstractmethod
    async def close(self) -> None:
        """关闭连接、清理资源。"""

    @abc.abstractmethod
    async def send(self, message: dict[str, Any]) -> None:
        """发送一条 JSON-RPC 消息。"""

    @abc.abstractmethod
    async def receive(self, timeout: float | None = None) -> dict[str, Any] | None:
        """
        接收下一条 JSON-RPC 消息。
        - timeout 秒后未到则抛 asyncio.TimeoutError；None 表示无限等待
        - 连接关闭返回 None
        """
