"""
MCP (Model Context Protocol) 客户端实现。
- protocol: JSON-RPC 2.0 + MCP 方法常量
- transport/: stdio / sse / streamable-http 三种传输
- client: 高层调用封装（initialize/tools/list/tools/call/...）
- registry: DB 持久化 + transport 工厂
"""
from .client import McpClient
from .protocol import McpError
from .registry import McpRegistry

__all__ = ["McpClient", "McpError", "McpRegistry"]
