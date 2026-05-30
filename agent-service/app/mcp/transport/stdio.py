"""
stdio 传输层：以子进程方式启动 MCP 服务器，stdin/stdout 收发 JSON 行。
"""
from __future__ import annotations

import asyncio
import json
import os
from typing import Any

from .base import Transport


class StdioTransport(Transport):
    """通过 subprocess.PIPE 与 MCP 服务器子进程双向通信。"""

    def __init__(
        self,
        command: str,
        args: list[str] | None = None,
        env: dict[str, str] | None = None,
        cwd: str | None = None,
    ):
        self.command = command
        self.args = args or []
        self.env = env or {}
        self.cwd = cwd
        self._proc: asyncio.subprocess.Process | None = None

    async def connect(self) -> None:
        if self._proc is not None:
            return
        if not self.command:
            raise ValueError("stdio transport 缺少 command")
        # 合并当前进程 env，便于继承 PATH 等
        full_env = {**os.environ, **self.env}
        self._proc = await asyncio.create_subprocess_exec(
            self.command,
            *self.args,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            env=full_env,
            cwd=self.cwd,
        )

    async def close(self) -> None:
        if self._proc is None:
            return
        try:
            if self._proc.stdin and not self._proc.stdin.is_closing():
                self._proc.stdin.close()
            try:
                await asyncio.wait_for(self._proc.wait(), timeout=5.0)
            except asyncio.TimeoutError:
                self._proc.kill()
                await self._proc.wait()
        finally:
            self._proc = None

    async def send(self, message: dict[str, Any]) -> None:
        if not self._proc or not self._proc.stdin:
            raise RuntimeError("stdio transport 未连接")
        line = (json.dumps(message, ensure_ascii=False) + "\n").encode("utf-8")
        self._proc.stdin.write(line)
        await self._proc.stdin.drain()

    async def receive(self, timeout: float | None = None) -> dict[str, Any] | None:
        if not self._proc or not self._proc.stdout:
            return None
        # 循环读取，跳过空行与非 JSON 日志行（部分 server 会输出诊断信息）
        while True:
            if timeout is not None:
                line = await asyncio.wait_for(
                    self._proc.stdout.readline(), timeout=timeout
                )
            else:
                line = await self._proc.stdout.readline()
            if not line:
                return None
            text_line = line.decode("utf-8", errors="ignore").strip()
            if not text_line:
                continue
            try:
                return json.loads(text_line)
            except json.JSONDecodeError:
                continue
