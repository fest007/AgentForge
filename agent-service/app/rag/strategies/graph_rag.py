"""
GraphRAG 策略（微软方案精简版）

依赖 KB.graphData JSONB：
{
  "entities":  [{"id", "name", "type", "description"}],
  "relations": [{"source", "target", "description", "weight"}],
  "community_summaries": [
      {"id", "level", "members": [entity_names], "summary", "embedding"}
  ]
}

检索分两阶段：
- global 模式：query 向量 vs community_summary embedding，命中社区摘要
- local 模式：抽取 query 中实体名，沿关系扩展邻居，找包含这些实体的 chunks
- mixed 模式：global + local 合并去重
"""
from __future__ import annotations

from typing import Any

from sqlalchemy import text

from app.rag.base import BaseRetriever, collection_name_for
from app.rag.utils import cosine_similarity, tokenize
from app.rag.vector_store import SearchResult


class GraphRagRetriever(BaseRetriever):
    name = "graph_rag"

    async def retrieve(
        self,
        kb_id: str,
        query: str,
        retrieval_cfg: dict[str, Any],
        kb_full: dict[str, Any],
    ) -> list[SearchResult]:
        graph_data = kb_full.get("graphData") or {}
        top_k = int(retrieval_cfg.get("topK", 5))
        if not graph_data:
            return await self._fallback_vector(kb_id, query, top_k)
        mode = retrieval_cfg.get("graph_mode", "mixed")
        if mode == "local":
            return await self._local_search(kb_id, query, graph_data, top_k)
        if mode == "global":
            return await self._global_search(query, graph_data, top_k)
        # mixed：取一半全局一半局部，去重后排序
        gl = await self._global_search(query, graph_data, top_k)
        lc = await self._local_search(kb_id, query, graph_data, top_k)
        seen: set[str] = set()
        merged: list[SearchResult] = []
        for r in gl + lc:
            if r.id in seen:
                continue
            seen.add(r.id)
            merged.append(r)
        merged.sort(key=lambda r: r.score, reverse=True)
        return merged[:top_k]

    async def _global_search(
        self, query: str, graph_data: dict, top_k: int
    ) -> list[SearchResult]:
        summaries = graph_data.get("community_summaries", [])
        if not summaries:
            return []
        qv = await self.embedder.embed_text(query)
        scored: list[tuple[float, dict]] = []
        for s in summaries:
            emb = s.get("embedding") or []
            if not emb:
                continue
            score = cosine_similarity(qv, emb)
            scored.append((score, s))
        scored.sort(key=lambda x: x[0], reverse=True)
        return [
            SearchResult(
                id=f"community_{s.get('id', '')}",
                content=s.get("summary", ""),
                score=float(score),
                metadata={
                    "type": "community",
                    "level": s.get("level"),
                    "members": s.get("members", []),
                },
                document_id="",
                chunk_index=0,
            )
            for score, s in scored[:top_k]
        ]

    async def _local_search(
        self, kb_id: str, query: str, graph_data: dict, top_k: int
    ) -> list[SearchResult]:
        entities = graph_data.get("entities", []) or []
        relations = graph_data.get("relations", []) or []
        query_lower = query.lower()
        q_terms = set(tokenize(query))
        matched_names: set[str] = set()
        for e in entities:
            name = (e.get("name") or "").lower()
            if not name:
                continue
            if name in query_lower or set(tokenize(name)) & q_terms:
                matched_names.add(e.get("name"))
        if not matched_names:
            return await self._fallback_vector(kb_id, query, top_k)

        related: set[str] = set(matched_names)
        for r in relations:
            s, t = r.get("source"), r.get("target")
            if s in matched_names and t:
                related.add(t)
            if t in matched_names and s:
                related.add(s)
        if not related:
            return []

        result = await self.session.execute(
            text("""
                SELECT id, content, "documentId", "chunkIndex", metadata, entities
                FROM "KnowledgeChunk"
                WHERE "knowledgeBaseId" = :kb_id AND entities IS NOT NULL
                LIMIT 500
            """),
            {"kb_id": kb_id},
        )
        rows = result.mappings().all()
        scored: list[tuple[float, dict]] = []
        for row in rows:
            chunk_ents = row.get("entities") or []
            ent_names = {
                (e.get("name") if isinstance(e, dict) else str(e))
                for e in chunk_ents
            }
            overlap = len(ent_names & related)
            if overlap > 0:
                scored.append((float(overlap), dict(row)))
        scored.sort(key=lambda x: x[0], reverse=True)
        return [
            SearchResult(
                id=row["id"],
                content=row["content"],
                score=score,
                metadata={**(row.get("metadata") or {}), "graph_overlap": int(score)},
                document_id=row["documentId"],
                chunk_index=row["chunkIndex"],
            )
            for score, row in scored[:top_k]
        ]

    async def _fallback_vector(self, kb_id: str, query: str, top_k: int) -> list[SearchResult]:
        qv = await self.embedder.embed_text(query)
        return await self.vector_store.search(
            collection_name=collection_name_for(kb_id),
            query_vector=qv,
            top_k=top_k,
        )
