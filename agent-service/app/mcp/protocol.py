"""
MCP (Model Context Protocol) JSON-RPC 2.0 协议原语。

Spec: https://spec.modelcontextprotocol.io/
- 所有消息均为 JSON-RPC 2.0：request / response / notification
- 初始化握手 method=initialize；后续 tools/list、tools/call 等
"""
from __future__ import annotations

import uuid
from typing import Any


# JSON-RPC 2.0 错误码
PARSE_ERROR = -32700
INVALID_REQUEST = -32600
METHOD_NOT_FOUND = -32601
INVALID_PARAMS = -32602
INTERNAL_ERROR = -32603

# MCP 协议版本（与官方规范保持一致）
PROTOCOL_VERSION = "2024-11-05"

# MCP 方法名常量
METHOD_INITIALIZE = "initialize"
METHOD_NOTIFY_INITIALIZED = "notifications/initialized"
METHOD_TOOLS_LIST = "tools/list"
METHOD_TOOLS_CALL = "tools/call"
METHOD_RESOURCES_LIST = "resources/list"
METHOD_RESOURCES_READ = "resources/read"
METHOD_PROMPTS_LIST = "prompts/list"
METHOD_PROMPTS_GET = "prompts/get"
METHOD_PING = "ping"


def make_request(
    method: str,
    params: dict[str, Any] | None = None,
    request_id: str | None = None,
) -> dict[str, Any]:
    """构造 JSON-RPC 2.0 请求消息。"""
    msg: dict[str, Any] = {
        "jsonrpc": "2.0",
        "id": request_id or str(uuid.uuid4()),
        "method": method,
    }
    if params is not None:
        msg["params"] = params
    return msg


def make_notification(
    method: str, params: dict[str, Any] | None = None
) -> dict[str, Any]:
    """构造 JSON-RPC 2.0 通知（无 id，不需要响应）。"""
    msg: dict[str, Any] = {"jsonrpc": "2.0", "method": method}
    if params is not None:
        msg["params"] = params
    return msg


def is_response(msg: dict[str, Any]) -> bool:
    """是否为 JSON-RPC 响应（含 id 与 result/error）。"""
    return "id" in msg and ("result" in msg or "error" in msg)


def is_notification(msg: dict[str, Any]) -> bool:
    """是否为 JSON-RPC 通知（无 id 但有 method）。"""
    return "id" not in msg and "method" in msg


def initialize_params(
    client_name: str = "agentforge",
    client_version: str = "0.1.0",
) -> dict[str, Any]:
    """构造 initialize 握手参数。"""
    return {
        "protocolVersion": PROTOCOL_VERSION,
        "capabilities": {
            "roots": {"listChanged": False},
            "sampling": {},
        },
        "clientInfo": {"name": client_name, "version": client_version},
    }


class McpError(Exception):
    """MCP 协议错误，包含 JSON-RPC error 字段。"""

    def __init__(self, code: int, message: str, data: Any = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.data = data
