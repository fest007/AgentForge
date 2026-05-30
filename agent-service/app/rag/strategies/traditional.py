"""
传统 RAG 策略：vector / bm25 / hybrid 三种检索方式。

按 retrieval_cfg["search_type"] 或老字段 "mode" 选择子模式。
hybrid 走 RRF 融合；候选量按 topK*2 召回再截断。
"""
from __future__ import annotations

from typing import Any

from sqlalchemy import text

from app.rag.base import BaseRetriever, collection_name_for
from app.rag.utils import bm25_scores, rrf_fuse, tokenize
from app.rag.vector_store import SearchResult


class TraditionalRetriever(BaseRetriever):
    name = "traditional"

    async def retrieve(
        self,
        kb_id: str,
        query: str,
        retrieval_cfg: dict[str, Any],
        kb_full: dict[str, Any],
    ) -> list[SearchResult]:
        search_type = (
            retrieval_cfg.get("search_type") or retrieval_cfg.get("mode") or "vector"
        ).lower()
        if search_type == "vector":
            return await self._vector(kb_id, query, retrieval_cfg)
        if search_type in ("bm25", "text"):
            return await self._bm25(kb_id, query, retrieval_cfg)
        return await self._hybrid(kb_id, query, retrieval_cfg)

    async def _vector(self, kb_id: str, query: str, cfg: dict[str, Any]) -> list[SearchResult]:
        top_k = int(cfg.get("vector_top_k", cfg.get("topK", 10)))
        threshold = float(cfg.get("similarity_threshold", cfg.get("threshold", 0.0)))
        qv = await self.embedder.embed_text(query)
        return await self.vector_store.search(
            collection_name=collection_name_for(kb_id),
            query_vector=qv,
            top_k=top_k,
            filters=None,
            score_threshold=threshold,
        )

    async def _bm25(self, kb_id: str, query: str, cfg: dict[str, Any]) -> list[SearchResult]:
        terms = tokenize(query)
        if not terms:
            return []
        unique_terms = list(dict.fromkeys(terms))[:8]
        conditions = " OR ".join(
            f'content ILIKE :term_{i}' for i in range(len(unique_terms))
        )
        params: dict[str, Any] = {f"term_{i}": f"%{t}%" for i, t in enumerate(unique_terms)}
        params["kb_id"] = kb_id
        sql = f"""
            SELECT id, content, "documentId", "chunkIndex", metadata
            FROM "KnowledgeChunk"
            WHERE "knowledgeBaseId" = :kb_id AND ({conditions})
            LIMIT 200
        """
        result = await self.session.execute(text(sql), params)
        rows = result.mappings().all()
        if not rows:
            return []
        docs = [row["content"] for row in rows]
        k1 = float(cfg.get("bm25_k1", 1.5))
        b = float(cfg.get("bm25_b", 0.75))
        scores = bm25_scores(query, docs, k1=k1, b=b)
        threshold = float(cfg.get("threshold", 0.0))
        scored = [(s, dict(r)) for s, r in zip(scores, rows) if s >= threshold]
        scored.sort(key=lambda x: x[0], reverse=True)
        top_k = int(cfg.get("bm25_top_k", cfg.get("topK", 10)))
        return [
            SearchResult(
                id=row["id"],
                content=row["content"],
                score=float(s),
                metadata=row.get("metadata") or {},
                document_id=row["documentId"],
                chunk_index=row["chunkIndex"],
            )
            for s, row in scored[:top_k]
        ]

    async def _hybrid(self, kb_id: str, query: str, cfg: dict[str, Any]) -> list[SearchResult]:
        cand_cfg = dict(cfg)
        top_k = int(cfg.get("topK", cfg.get("vector_top_k", 10)))
        cand_cfg["vector_top_k"] = max(top_k * 2, 10)
        cand_cfg["bm25_top_k"] = max(top_k * 2, 10)
        vec = await self._vector(kb_id, query, cand_cfg)
        bm = await self._bm25(kb_id, query, cand_cfg)
        alpha = float(cfg.get("hybrid_alpha", cfg.get("vectorWeight", 0.7)))
        return rrf_fuse([vec, bm], weights=[alpha, 1 - alpha])[:top_k]
