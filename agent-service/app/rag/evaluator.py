"""
检索效果评估器

四个指标：
- hit_rate(retrieved_ids, expected_ids)
- mrr(retrieved_ids, expected_ids)
- ndcg_at_k(retrieved_ids, expected_ids, k)
- llm_relevance_score(query, content)：LLM 判 0-1 相关度

evaluate_test_cases() 是入口：批量跑 test_cases，输出聚合指标 + 详情。
"""
from __future__ import annotations

import math
import re
from typing import Any, Awaitable, Callable

import httpx

from app.config import settings


def hit_rate(retrieved_ids: list[str], expected_ids: list[str]) -> float:
    """命中率：retrieved 与 expected 任一 id 重合即视为命中。"""
    if not expected_ids:
        return 0.0
    return 1.0 if set(retrieved_ids) & set(expected_ids) else 0.0


def mrr(retrieved_ids: list[str], expected_ids: list[str]) -> float:
    """Mean Reciprocal Rank：第一个相关文档的排名倒数。"""
    if not expected_ids:
        return 0.0
    expected_set = set(expected_ids)
    for rank, rid in enumerate(retrieved_ids, start=1):
        if rid in expected_set:
            return 1.0 / rank
    return 0.0


def ndcg_at_k(
    retrieved_ids: list[str],
    expected_ids: list[str],
    k: int = 5,
) -> float:
    """NDCG@k：DCG / IDCG。expected 中的 chunk 视为 relevance=1。"""
    if not expected_ids or not retrieved_ids:
        return 0.0
    expected_set = set(expected_ids)
    dcg = 0.0
    for rank, rid in enumerate(retrieved_ids[:k], start=1):
        if rid in expected_set:
            dcg += 1.0 / math.log2(rank + 1)
    n_relevant = min(len(expected_set), k)
    idcg = sum(1.0 / math.log2(i + 1) for i in range(1, n_relevant + 1))
    if idcg == 0:
        return 0.0
    return dcg / idcg


_RELEVANCE_PROMPT = """判断以下内容片段对于用户查询的相关程度（0.0 - 1.0）：
- 1.0：完全回答了查询
- 0.7-0.9：包含查询所需的主要信息
- 0.4-0.6：部分相关
- 0.0-0.3：基本不相关

查询：{query}

内容片段：
{content}

只返回一个 0 到 1 之间的浮点数，不要任何其他文字。"""


async def llm_relevance_score(
    query: str,
    content: str,
    model: str = "gpt-4o-mini",
) -> float:
    """LLM 给出 retrieve 结果与 query 的相关度（0-1）。失败返回 0。"""
    api_key = getattr(settings, "openai_api_key", "") or ""
    base_url = getattr(settings, "openai_base_url", "") or "https://api.openai.com/v1"
    if not api_key:
        return 0.0
    payload = {
        "model": model,
        "messages": [{
            "role": "user",
            "content": _RELEVANCE_PROMPT.format(query=query, content=content[:2000]),
        }],
        "temperature": 0.0,
    }
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                f"{base_url}/chat/completions", json=payload, headers=headers
            )
            resp.raise_for_status()
            data = resp.json()
        text_out = data["choices"][0]["message"]["content"].strip()
        m = re.search(r"[0-9]*\.?[0-9]+", text_out)
        if m:
            return max(0.0, min(1.0, float(m.group())))
    except Exception as exc:  # noqa: BLE001
        print(f"[evaluator] llm_relevance failed: {exc}")
    return 0.0


async def evaluate_test_cases(
    test_cases: list[dict[str, Any]],
    retrieve_fn: Callable[[str], Awaitable[list[dict]]],
    use_llm_judge: bool = True,
    ndcg_k: int = 5,
) -> dict[str, Any]:
    """
    批量评估。
    test_cases: [{"query": str, "expected_chunks": [chunk_id]?, "expected_answer": str?}]
    retrieve_fn: async (query) → [{"id", "content", "score", ...}]
    """
    if not test_cases:
        return {"overall_score": 0.0, "metrics": {}, "details": []}

    sums = {"hit_rate": 0.0, "mrr": 0.0, "ndcg": 0.0, "relevance_score": 0.0}
    details: list[dict[str, Any]] = []
    n = len(test_cases)

    for case in test_cases:
        query = case.get("query", "")
        expected = case.get("expected_chunks", []) or []
        retrieved = await retrieve_fn(query)
        retrieved_ids = [r["id"] for r in retrieved]

        hr = hit_rate(retrieved_ids, expected)
        m = mrr(retrieved_ids, expected)
        nd = ndcg_at_k(retrieved_ids, expected, ndcg_k)
        rel = 0.0
        if use_llm_judge and retrieved:
            rel = await llm_relevance_score(query, retrieved[0]["content"])

        sums["hit_rate"] += hr
        sums["mrr"] += m
        sums["ndcg"] += nd
        sums["relevance_score"] += rel

        details.append({
            "query": query,
            "expected_chunks": expected,
            "retrieved": [
                {"id": r["id"], "score": r["score"], "preview": r["content"][:200]}
                for r in retrieved[:5]
            ],
            "metrics": {"hit_rate": hr, "mrr": m, "ndcg": nd, "relevance": rel},
        })

    metrics = {k: round(v / n, 4) for k, v in sums.items()}
    overall = round(
        metrics["hit_rate"] * 0.2
        + metrics["mrr"] * 0.3
        + metrics["ndcg"] * 0.3
        + metrics["relevance_score"] * 0.2,
        4,
    )
    return {"overall_score": overall, "metrics": metrics, "details": details}
