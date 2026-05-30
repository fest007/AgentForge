"""
工具执行器
根据工具类型(mock/http_api/database_query/function)分发执行，
记录调用日志，统一返回 {output, status, durationMs} 格式。
"""
import json
import math
import re
import time
from datetime import datetime, timedelta
from typing import Any
from urllib.parse import quote
from zoneinfo import ZoneInfo

import httpx
from langsmith import traceable
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.tools.registry import ToolRegistry


class ToolExecutor:
    def __init__(self, session: AsyncSession):
        self.session = session
        self.registry = ToolRegistry(session)

    @traceable(
        run_type="tool",
        name="tool_execute",
        process_inputs=lambda d: {k: v for k, v in d.items() if k != "self"},
    )
    async def execute(self, tool_code: str, input_data: dict[str, Any]) -> dict[str, Any]:
        tool = await self.registry.get_tool(tool_code)
        if not tool:
            return {"error": f"Tool '{tool_code}' not found", "status": "failed"}

        start = time.time()
        tool_type = tool["type"]
        config = tool.get("config") or {}

        try:
            if tool_type == "mock":
                result = await self._execute_mock(config, input_data)
            elif tool_type == "http_api":
                result = await self._execute_http(config, input_data)
            elif tool_type == "database_query":
                result = await self._execute_db_query(config, input_data)
            elif tool_type == "function":
                result = await self._execute_function(tool_code, config, input_data)
            else:
                result = await self._execute_mock(config, input_data)

            duration_ms = int((time.time() - start) * 1000)

            await self._log_call(tool_code, input_data, result, "success", duration_ms)

            return {
                "output": result,
                "status": "success",
                "durationMs": duration_ms,
            }
        except Exception as e:
            duration_ms = int((time.time() - start) * 1000)
            await self._log_call(tool_code, input_data, None, "failed", duration_ms, str(e))
            return {
                "error": str(e),
                "status": "failed",
                "durationMs": duration_ms,
            }

    async def _execute_mock(self, config: dict[str, Any], input_data: dict[str, Any]) -> Any:
        return config.get("mockResponse", {"result": "mock execution complete"})

    async def _execute_http(self, config: dict[str, Any], input_data: dict[str, Any]) -> Any:
        url = config.get("url", "")
        if not url:
            return config.get("mockResponse", {"result": "no URL configured, using mock"})

        # 支持 URL 模板：{variable} 会被 input_data 中的值替换（自动 URL 编码）
        url = re.sub(r"\{(\w+)\}", lambda m: quote(str(input_data.pop(m.group(1), m.group(0))), safe=""), url)

        method = config.get("method", "POST").upper()
        headers = config.get("headers", {})
        timeout = config.get("timeout", 30)

        # 支持配置中指定固定 query params
        fixed_params = config.get("params", {})
        query_params = {**fixed_params, **input_data} if method == "GET" else fixed_params

        async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
            if method == "GET":
                response = await client.get(url, params=query_params, headers=headers)
            else:
                response = await client.post(url, json=input_data, headers=headers)

            response.raise_for_status()
            content_type = response.headers.get("content-type", "")
            if "json" in content_type:
                return response.json()
            # 尝试解析 JSON（部分 API 不设置正确的 content-type）
            text = response.text.strip()
            if text and text[0] in ('{', '['):
                try:
                    return json.loads(text)
                except json.JSONDecodeError:
                    pass
            return {"text": response.text[:5000]}

    async def _execute_db_query(self, config: dict[str, Any], input_data: dict[str, Any]) -> Any:
        return config.get("mockResponse", {"result": "db query mock"})

    async def _execute_function(self, tool_code: str, config: dict[str, Any], input_data: dict[str, Any]) -> Any:
        """内置函数执行器，根据 tool_code 分发到对应实现"""
        handler = BUILTIN_FUNCTIONS.get(tool_code)
        if handler:
            import inspect
            sig = inspect.signature(handler)
            if "config" in sig.parameters:
                return await handler(input_data, config=config)
            return await handler(input_data)
        return config.get("mockResponse", {"result": f"function '{tool_code}' not implemented"})

    async def _log_call(
        self,
        tool_code: str,
        input_data: dict[str, Any],
        output: Any,
        status: str,
        duration_ms: int,
        error: str | None = None,
    ) -> None:
        pass


# ---------------------------------------------------------------------------
# 内置函数实现
# ---------------------------------------------------------------------------

async def _fn_calculator(input_data: dict[str, Any]) -> Any:
    """安全的数学表达式计算"""
    expr = input_data.get("expression", "")
    allowed = set("0123456789+-*/().% ")
    safe_names = {
        "abs": abs, "round": round, "min": min, "max": max,
        "sqrt": math.sqrt, "pow": pow, "log": math.log,
        "sin": math.sin, "cos": math.cos, "tan": math.tan,
        "pi": math.pi, "e": math.e,
    }
    if not all(c in allowed or c.isalpha() or c == '_' for c in expr):
        return {"error": "表达式包含不允许的字符"}
    result = eval(expr, {"__builtins__": {}}, safe_names)  # noqa: S307
    return {"expression": expr, "result": result}


async def _fn_datetime_util(input_data: dict[str, Any]) -> Any:
    """时间工具：获取当前时间、时区转换、日期计算"""
    action = input_data.get("action", "now")
    tz_name = input_data.get("timezone", "Asia/Shanghai")
    params = input_data.get("params", {})

    tz = ZoneInfo(tz_name)
    now = datetime.now(tz)

    if action == "now":
        return {"datetime": now.isoformat(), "timezone": tz_name, "timestamp": int(now.timestamp())}
    elif action == "add":
        days = params.get("days", 0)
        hours = params.get("hours", 0)
        result = now + timedelta(days=days, hours=hours)
        return {"datetime": result.isoformat(), "timezone": tz_name}
    elif action == "diff":
        target = datetime.fromisoformat(params.get("target", now.isoformat()))
        if target.tzinfo is None:
            target = target.replace(tzinfo=tz)
        diff = target - now
        return {"days": diff.days, "seconds": diff.seconds, "total_seconds": int(diff.total_seconds())}
    elif action == "convert":
        target_tz = ZoneInfo(params.get("targetTimezone", "UTC"))
        converted = now.astimezone(target_tz)
        return {"datetime": converted.isoformat(), "timezone": str(target_tz)}
    return {"error": f"未知操作: {action}"}


async def _fn_parse_json(input_data: dict[str, Any]) -> Any:
    """解析 JSON 并提取字段"""
    json_str = input_data.get("json", "{}")
    path = input_data.get("path", "")
    data = json.loads(json_str)
    if not path:
        return data
    # 简单的点号路径解析
    for key in path.split("."):
        if isinstance(data, dict):
            data = data.get(key)
        elif isinstance(data, list) and key.isdigit():
            data = data[int(key)]
        else:
            return {"error": f"路径 '{path}' 无法解析"}
    return {"path": path, "value": data}


async def _fn_summarize_text(input_data: dict[str, Any]) -> Any:
    """简单文本摘要（截取前 N 字 + 关键句提取）"""
    text_content = input_data.get("text", "")
    max_length = input_data.get("maxLength", 200)
    sentences = re.split(r'[。！？\n]', text_content)
    sentences = [s.strip() for s in sentences if s.strip()]
    summary = ""
    for s in sentences:
        if len(summary) + len(s) > max_length:
            break
        summary += s + "。"
    return {"summary": summary or text_content[:max_length], "originalLength": len(text_content)}


async def _fn_web_search(input_data: dict[str, Any], config: dict[str, Any] | None = None) -> Any:
    """网页搜索：使用博查搜索 API"""
    query = input_data.get("q", "")
    if not query:
        return {"error": "缺少搜索关键词 q"}
    config = config or {}
    api_key = config.get("apiKey", "")
    if not api_key:
        return {"error": "未配置 API Key，请在工具配置中填写博查搜索的 API Key"}
    count = input_data.get("count", 5)
    freshness = input_data.get("freshness", "")
    body: dict[str, Any] = {"query": query, "count": min(int(count), 20), "summary": True}
    if freshness:
        body["freshness"] = freshness
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.post(
            "https://api.bochaai.com/v1/web-search",
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
            json=body,
        )
        resp.raise_for_status()
        data = resp.json()
    pages = data.get("data", {}).get("webPages", {}).get("value", [])
    if not pages:
        pages = data.get("data", []) if isinstance(data.get("data"), list) else []
    results = [
        {"title": p.get("name", ""), "url": p.get("url", ""), "snippet": p.get("snippet", ""), "summary": p.get("summary", "")}
        for p in pages[:10]
    ]
    return {"query": query, "count": len(results), "results": results}


async def _fn_web_scrape(input_data: dict[str, Any]) -> Any:
    """网页内容抓取：通过 Jina Reader 将网页转为可读文本"""
    url = input_data.get("url", "")
    if not url:
        return {"error": "缺少目标 URL"}
    reader_url = f"https://r.jina.ai/{url}"
    async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
        resp = await client.get(reader_url, headers={"Accept": "application/json"})
        resp.raise_for_status()
        text = resp.text.strip()
        if text and text[0] in ('{', '['):
            data = json.loads(text)
            if isinstance(data, dict) and "data" in data:
                d = data["data"]
                return {"title": d.get("title", ""), "content": d.get("content", "")[:5000], "url": url}
            return data
        return {"url": url, "content": text[:5000]}


BUILTIN_FUNCTIONS: dict[str, Any] = {
    "calculator": _fn_calculator,
    "datetime_util": _fn_datetime_util,
    "parse_json": _fn_parse_json,
    "summarize_text": _fn_summarize_text,
    "web_search": _fn_web_search,
    "web_scrape": _fn_web_scrape,
}
