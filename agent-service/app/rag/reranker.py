"""
Rerank 精排模块

支持两种 provider：
- http   ：调用外部 rerank API（BAAI/bge-reranker、Cohere、Voyage 等通用接口）
- none   ：占位，原序返回

外部 API 约定：
    POST {rerank_api_url}
    body: {"model": str, "query": str, "documents": [str], "top_n": int?}
    resp: {"results": [{"index": int, "relevance_score": float}, ...]}
"""
from __future__ import annotations

from typing import Any

import httpx

from app.config import settings


class Reranker:
    """二阶段精排器，按 settings.rerank_* 配置切换 provider。"""

    def __init__(
        self,
        provider: str | None = None,
        api_url: str | None = None,
        api_key: str | None = None,
        model: str | None = None,
    ):
        self.provider = provider or settings.rerank_provider
        self.api_url = api_url if api_url is not None else settings.rerank_api_url
        self.api_key = api_key if api_key is not None else settings.rerank_api_key
        self.model = model or settings.rerank_model

    async def rerank(
        self,
        query: str,
        results: list[dict[str, Any]],
        top_k: int | None = None,
    ) -> list[dict[str, Any]]:
        if not results or not query.strip():
            return results[:top_k] if top_k else results
        if self.provider == "http" and self.api_url:
            try:
                return await self._rerank_http(query, results, top_k)
            except Exception as exc:  # noqa: BLE001
                print(f"[reranker] http rerank failed: {exc}")
        return results[:top_k] if top_k else results

    async def _rerank_http(
        self,
        query: str,
        results: list[dict[str, Any]],
        top_k: int | None,
    ) -> list[dict[str, Any]]:
        payload: dict[str, Any] = {
            "model": self.model,
            "query": query,
            "documents": [r["content"] for r in results],
        }
        if top_k:
            payload["top_n"] = top_k
        headers: dict[str, str] = {}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(self.api_url, json=payload, headers=headers)
            resp.raise_for_status()
            data = resp.json()
        items = data.get("results") or []
        if not items:
            return results[:top_k] if top_k else results
        sorted_items = sorted(
            items,
            key=lambda x: float(x.get("relevance_score", 0.0)),
            reverse=True,
        )
        ranked: list[dict[str, Any]] = []
        for it in sorted_items:
            idx = int(it["index"])
            if 0 <= idx < len(results):
                r = dict(results[idx])
                r["score"] = float(it.get("relevance_score", 0.0))
                meta = dict(r.get("metadata") or {})
                meta["rerank"] = True
                r["metadata"] = meta
                ranked.append(r)
        return ranked[:top_k] if top_k else ranked
