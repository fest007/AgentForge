"""
MCP 客户端：在 Transport 之上提供 initialize / tools / resources / prompts 方法。
单连接、单线程使用：每个调用方持有自己的 McpClient 实例。
"""
from __future__ import annotations

import asyncio
from typing import Any

from .protocol import (
    METHOD_INITIALIZE,
    METHOD_NOTIFY_INITIALIZED,
    METHOD_PROMPTS_GET,
    METHOD_PROMPTS_LIST,
    METHOD_RESOURCES_LIST,
    METHOD_RESOURCES_READ,
    METHOD_TOOLS_CALL,
    METHOD_TOOLS_LIST,
    McpError,
    initialize_params,
    is_response,
    make_notification,
    make_request,
)
from .transport.base import Transport


class McpClient:
    """High-level MCP client. 一个实例对应一个会话。"""

    def __init__(self, transport: Transport, request_timeout: float = 30.0):
        self.transport = transport
        self.request_timeout = request_timeout
        self.server_info: dict[str, Any] = {}
        self.server_capabilities: dict[str, Any] = {}
        self._initialized = False

    async def __aenter__(self) -> "McpClient":
        await self.transport.connect()
        await self.initialize()
        return self

    async def __aexit__(self, exc_type, exc, tb) -> None:
        await self.transport.close()

    async def initialize(self) -> dict[str, Any]:
        """完成 MCP 握手；返回服务端 info+capabilities。"""
        result = await self._request(METHOD_INITIALIZE, initialize_params())
        self.server_info = result.get("serverInfo", {})
        self.server_capabilities = result.get("capabilities", {})
        # 通知服务端已 ready，可以开始正常工作
        await self.transport.send(make_notification(METHOD_NOTIFY_INITIALIZED))
        self._initialized = True
        return result

    async def list_tools(self) -> list[dict[str, Any]]:
        if "tools" not in self.server_capabilities:
            return []
        result = await self._request(METHOD_TOOLS_LIST, {})
        return result.get("tools", [])

    async def call_tool(
        self, name: str, arguments: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        return await self._request(
            METHOD_TOOLS_CALL,
            {"name": name, "arguments": arguments or {}},
        )

    async def list_resources(self) -> list[dict[str, Any]]:
        if "resources" not in self.server_capabilities:
            return []
        result = await self._request(METHOD_RESOURCES_LIST, {})
        return result.get("resources", [])

    async def read_resource(self, uri: str) -> dict[str, Any]:
        return await self._request(METHOD_RESOURCES_READ, {"uri": uri})

    async def list_prompts(self) -> list[dict[str, Any]]:
        if "prompts" not in self.server_capabilities:
            return []
        result = await self._request(METHOD_PROMPTS_LIST, {})
        return result.get("prompts", [])

    async def get_prompt(
        self, name: str, arguments: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        params: dict[str, Any] = {"name": name}
        if arguments:
            params["arguments"] = arguments
        return await self._request(METHOD_PROMPTS_GET, params)

    # ------------------------------------------------------------------
    # 内部
    # ------------------------------------------------------------------

    async def _request(self, method: str, params: dict[str, Any]) -> dict[str, Any]:
        """发起请求并等待匹配 id 的响应，途中忽略不相关的通知。"""
        msg = make_request(method, params)
        await self.transport.send(msg)
        deadline = self.request_timeout
        # 循环消费消息，直到收到匹配 id 的响应
        while True:
            try:
                incoming = await self.transport.receive(timeout=deadline)
            except asyncio.TimeoutError as exc:
                raise McpError(-32000, f"MCP request timeout: {method}") from exc
            if incoming is None:
                raise McpError(-32000, f"MCP transport closed during {method}")
            if not is_response(incoming):
                # 通知或日志，跳过继续等
                continue
            if incoming.get("id") != msg["id"]:
                continue
            if "error" in incoming:
                err = incoming["error"]
                raise McpError(
                    int(err.get("code", -32603)),
                    str(err.get("message", "MCP error")),
                    err.get("data"),
                )
            return incoming.get("result", {})
