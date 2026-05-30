"""
RAG 共用工具：分词 / BM25 / RRF 融合 / 余弦相似度。
四个策略共享，避免重复实现。
"""
from __future__ import annotations

import math
import re
from collections import Counter

from app.rag.vector_store import SearchResult


_TOKEN_PATTERN = re.compile(r"[a-zA-Z]+|[0-9]+")
_CJK_PATTERN = re.compile(r"[一-鿿]+")


def tokenize(text_value: str) -> list[str]:
    """轻量分词：ASCII 字母/数字 + CJK 2-gram。"""
    if not text_value:
        return []
    lower = text_value.lower()
    tokens: list[str] = _TOKEN_PATTERN.findall(lower)
    for cjk_run in _CJK_PATTERN.findall(lower):
        if len(cjk_run) == 1:
            tokens.append(cjk_run)
        else:
            for i in range(len(cjk_run) - 1):
                tokens.append(cjk_run[i:i + 2])
    return tokens


def bm25_scores(
    query: str,
    docs: list[str],
    k1: float = 1.5,
    b: float = 0.75,
) -> list[float]:
    """经典 BM25 评分（内存级）。调用方需控制候选规模在数百以内。"""
    if not docs or not query.strip():
        return [0.0] * len(docs)
    query_terms = tokenize(query)
    if not query_terms:
        return [0.0] * len(docs)

    tokenized = [tokenize(d) for d in docs]
    n = len(docs)
    avgdl = sum(len(d) for d in tokenized) / max(n, 1)

    df: Counter[str] = Counter()
    unique = set(query_terms)
    for d_tokens in tokenized:
        d_set = set(d_tokens)
        for term in unique:
            if term in d_set:
                df[term] += 1
    idf = {
        term: math.log((n - df[term] + 0.5) / (df[term] + 0.5) + 1.0)
        for term in unique
    }

    scores: list[float] = []
    for d_tokens in tokenized:
        tf = Counter(d_tokens)
        dl = max(len(d_tokens), 1)
        score = 0.0
        for term in query_terms:
            if term not in tf:
                continue
            f = tf[term]
            denom = f + k1 * (1 - b + b * dl / max(avgdl, 1.0))
            score += idf.get(term, 0.0) * (f * (k1 + 1)) / max(denom, 1e-6)
        scores.append(score)
    return scores


def rrf_fuse(
    result_lists: list[list[SearchResult]],
    weights: list[float] | None = None,
    k: int = 60,
) -> list[SearchResult]:
    """RRF：score(d) = Σ_l w_l / (k + rank_l(d))。对原始分数尺度差异不敏感。"""
    if not result_lists:
        return []
    if weights is None:
        weights = [1.0] * len(result_lists)
    if len(weights) != len(result_lists):
        raise ValueError("weights length must match result_lists length")

    fused_scores: dict[str, float] = {}
    item_map: dict[str, SearchResult] = {}
    for w, results in zip(weights, result_lists):
        for rank, item in enumerate(results):
            key = item.id
            fused_scores[key] = fused_scores.get(key, 0.0) + w * (1.0 / (k + rank + 1))
            if key not in item_map:
                item_map[key] = item
    sorted_keys = sorted(fused_scores.keys(), key=lambda x: fused_scores[x], reverse=True)
    fused: list[SearchResult] = []
    for key in sorted_keys:
        item = item_map[key]
        item.score = fused_scores[key]
        fused.append(item)
    return fused


def cosine_similarity(a: list[float], b: list[float]) -> float:
    """余弦相似度。"""
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0 or nb == 0:
        return 0.0
    return dot / (na * nb)
