"""
知识图谱构建器

供 GraphRAG / LightRAG 摄取流程调用：
- extract_entities_relations(text)：单段文本抽取实体与关系（LLM 调用）
- build_communities(entities, relations)：基于关系图发现社区（NetworkX）
- summarize_community(...)：LLM 生成社区摘要

LLM 调用采用 OpenAI 兼容接口，配置从 settings 读取。失败时返回空结构，
不阻塞主摄取流程。
"""
from __future__ import annotations

import json
from typing import Any

import httpx

from app.config import settings


def _llm_endpoint() -> tuple[str, str]:
    """返回 (api_key, base_url)。读取配置时使用 getattr 防御。"""
    api_key = getattr(settings, "openai_api_key", "") or ""
    base_url = getattr(settings, "openai_base_url", "") or "https://api.openai.com/v1"
    return api_key, base_url


_EXTRACTION_PROMPT = """从以下文本中抽取关键实体（entities）与实体间关系（relations）。

文本：
{text}

返回严格的 JSON，格式：
{{
  "entities": [
    {{"name": "实体名", "type": "person|organization|location|concept|other", "description": "简短描述"}}
  ],
  "relations": [
    {{"source": "实体A", "target": "实体B", "description": "关系描述"}}
  ]
}}

只返回 JSON，不要任何额外文字。"""


async def extract_entities_relations(
    text_content: str,
    model: str = "gpt-4o-mini",
) -> dict[str, list]:
    """从一段文本中抽取实体和关系。失败返回空结构。"""
    if not text_content or not text_content.strip():
        return {"entities": [], "relations": []}
    api_key, base_url = _llm_endpoint()
    if not api_key:
        return {"entities": [], "relations": []}

    payload = {
        "model": model,
        "messages": [
            {"role": "user", "content": _EXTRACTION_PROMPT.format(text=text_content[:4000])}
        ],
        "temperature": 0.0,
        "response_format": {"type": "json_object"},
    }
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.post(
                f"{base_url}/chat/completions", json=payload, headers=headers
            )
            resp.raise_for_status()
            data = resp.json()
        content = data["choices"][0]["message"]["content"]
        parsed = json.loads(content)
        return {
            "entities": parsed.get("entities", []) or [],
            "relations": parsed.get("relations", []) or [],
        }
    except Exception as exc:  # noqa: BLE001
        print(f"[graph_builder] extract failed: {exc}")
        return {"entities": [], "relations": []}


def build_communities(
    entities: list[dict],
    relations: list[dict],
) -> list[dict]:
    """
    用 NetworkX 做社区发现。
    优先 Louvain，失败回退到连通分量。返回空列表表示无法构建。
    """
    if not entities:
        return []
    try:
        import networkx as nx
    except ImportError:
        return []

    name_to_idx = {e.get("name", ""): i for i, e in enumerate(entities) if e.get("name")}
    g = nx.Graph()
    g.add_nodes_from(name_to_idx.keys())
    for r in relations:
        s = r.get("source")
        t = r.get("target")
        if s and t and s in name_to_idx and t in name_to_idx:
            g.add_edge(s, t, description=r.get("description", ""))

    try:
        from networkx.algorithms.community import louvain_communities
        partitions = louvain_communities(g, seed=42)
    except Exception:  # noqa: BLE001
        partitions = list(nx.connected_components(g))

    communities: list[dict] = []
    for i, members in enumerate(partitions):
        member_names = [m for m in members if m in name_to_idx]
        member_ids = [name_to_idx[m] for m in member_names]
        if not member_names:
            continue
        communities.append({
            "id": f"community_{i}",
            "level": 0,
            "members": member_ids,
            "member_names": member_names,
            "summary": "",
            "embedding": None,
        })
    return communities


_SUMMARY_PROMPT = """为以下实体集合生成一段简洁中文摘要（200-400 字），描述这些实体的共同主题与关系结构。

实体：
{entities}

关系：
{relations}

直接返回摘要文本，不要任何前缀。"""


async def summarize_community(
    entities: list[dict],
    relations: list[dict],
    member_names: list[str],
    model: str = "gpt-4o-mini",
) -> str:
    """让 LLM 给社区一段摘要。失败返回空串。"""
    if not member_names:
        return ""
    api_key, base_url = _llm_endpoint()
    if not api_key:
        return ""

    rel_subset = [
        r for r in relations
        if r.get("source") in member_names and r.get("target") in member_names
    ]
    ent_subset = [e for e in entities if e.get("name") in member_names]

    payload = {
        "model": model,
        "messages": [{
            "role": "user",
            "content": _SUMMARY_PROMPT.format(
                entities=json.dumps(ent_subset, ensure_ascii=False, indent=2),
                relations=json.dumps(rel_subset, ensure_ascii=False, indent=2),
            ),
        }],
        "temperature": 0.3,
    }
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.post(
                f"{base_url}/chat/completions", json=payload, headers=headers
            )
            resp.raise_for_status()
            data = resp.json()
        return data["choices"][0]["message"]["content"].strip()
    except Exception as exc:  # noqa: BLE001
        print(f"[graph_builder] summarize failed: {exc}")
        return ""
