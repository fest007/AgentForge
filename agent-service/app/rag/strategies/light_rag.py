"""
LightRAG 策略：双层架构

低层（low level）：标准 chunk 向量检索（语义召回）
高层（high level）：基于 chunk.entities / chunk.relations 三元组关键词匹配

最终结果用 RRF 融合（权重 0.6/0.4）。比 GraphRAG 轻：不需要构建社区，
仅在 chunk 上挂三元组即可。
"""
from __future__ import annotations

from typing import Any

from sqlalchemy import text

from app.rag.base import BaseRetriever, collection_name_for
from app.rag.utils import rrf_fuse, tokenize
from app.rag.vector_store import SearchResult


class LightRagRetriever(BaseRetriever):
    name = "light_rag"

    async def retrieve(
        self,
        kb_id: str,
        query: str,
        retrieval_cfg: dict[str, Any],
        kb_full: dict[str, Any],
    ) -> list[SearchResult]:
        top_k = int(retrieval_cfg.get("topK", 5))
        low_k = int(retrieval_cfg.get("lightrag_low_level_top_k", 10))
        high_k = int(retrieval_cfg.get("lightrag_high_level_top_k", 5))

        low = await self._low_level(kb_id, query, low_k)
        high = await self._high_level(kb_id, query, high_k)

        if not high:
            return low[:top_k]
        if not low:
            return high[:top_k]
        return rrf_fuse([low, high], weights=[0.6, 0.4])[:top_k]

    async def _low_level(self, kb_id: str, query: str, top_k: int) -> list[SearchResult]:
        qv = await self.embedder.embed_text(query)
        return await self.vector_store.search(
            collection_name=collection_name_for(kb_id),
            query_vector=qv,
            top_k=top_k,
        )

    async def _high_level(self, kb_id: str, query: str, top_k: int) -> list[SearchResult]:
        terms = set(tokenize(query))
        if not terms:
            return []
        result = await self.session.execute(
            text("""
                SELECT id, content, "documentId", "chunkIndex", metadata, entities, relations
                FROM "KnowledgeChunk"
                WHERE "knowledgeBaseId" = :kb_id
                  AND (entities IS NOT NULL OR relations IS NOT NULL)
                LIMIT 500
            """),
            {"kb_id": kb_id},
        )
        rows = result.mappings().all()
        scored: list[tuple[float, dict]] = []
        for row in rows:
            score = 0.0
            for ent in (row.get("entities") or []):
                name = ent.get("name", "") if isinstance(ent, dict) else str(ent)
                ent_terms = set(tokenize(name))
                # 实体命中权重高
                score += len(ent_terms & terms) * 2.0
            for rel in (row.get("relations") or []):
                desc = rel.get("description", "") if isinstance(rel, dict) else str(rel)
                rel_terms = set(tokenize(desc))
                score += len(rel_terms & terms) * 1.0
            if score > 0:
                scored.append((score, dict(row)))
        scored.sort(key=lambda x: x[0], reverse=True)
        return [
            SearchResult(
                id=row["id"],
                content=row["content"],
                score=score,
                metadata={**(row.get("metadata") or {}), "high_level": True},
                document_id=row["documentId"],
                chunk_index=row["chunkIndex"],
            )
            for score, row in scored[:top_k]
        ]
