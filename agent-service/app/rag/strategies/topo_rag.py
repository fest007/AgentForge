"""
拓扑增强 RAG 策略

向量检索拿到 seed chunks 后，扩展 seed 在同一文档内 chunkIndex ± N 的相邻
chunk，让上下文更完整。score 用线性距离衰减：相邻 d 的 chunk 拿到
seed_score * (1 - d/(N+1))。

适用场景：长文档、需要前后文衔接（合同条款、法规、技术手册）。
"""
from __future__ import annotations

from typing import Any

from sqlalchemy import text

from app.rag.base import BaseRetriever, collection_name_for
from app.rag.vector_store import SearchResult


class TopoRagRetriever(BaseRetriever):
    name = "topo_rag"

    async def retrieve(
        self,
        kb_id: str,
        query: str,
        retrieval_cfg: dict[str, Any],
        kb_full: dict[str, Any],
    ) -> list[SearchResult]:
        top_k = int(retrieval_cfg.get("topK", 5))
        context_window = int(retrieval_cfg.get("context_window", 2))
        threshold = float(retrieval_cfg.get("threshold", 0.0))

        qv = await self.embedder.embed_text(query)
        seeds = await self.vector_store.search(
            collection_name=collection_name_for(kb_id),
            query_vector=qv,
            top_k=top_k,
            score_threshold=threshold,
        )
        if not seeds or context_window <= 0:
            return seeds
        return await self._expand_neighbors(kb_id, seeds, context_window)

    async def _expand_neighbors(
        self,
        kb_id: str,
        seeds: list[SearchResult],
        window: int,
    ) -> list[SearchResult]:
        ranges: list[tuple[str, int, int]] = []
        for s in seeds:
            doc_id = s.document_id or (s.metadata or {}).get("document_id", "")
            idx = s.chunk_index or 0
            if doc_id:
                ranges.append((doc_id, max(0, idx - window), idx + window))
        if not ranges:
            return seeds

        conditions = " OR ".join(
            f'("documentId" = :d{i} AND "chunkIndex" BETWEEN :lo{i} AND :hi{i})'
            for i in range(len(ranges))
        )
        params: dict[str, Any] = {"kb_id": kb_id}
        for i, (d, lo, hi) in enumerate(ranges):
            params[f"d{i}"] = d
            params[f"lo{i}"] = lo
            params[f"hi{i}"] = hi
        sql = f"""
            SELECT id, content, "documentId", "chunkIndex", metadata
            FROM "KnowledgeChunk"
            WHERE "knowledgeBaseId" = :kb_id AND ({conditions})
            ORDER BY "documentId", "chunkIndex"
        """
        result = await self.session.execute(text(sql), params)
        rows = result.mappings().all()

        seed_scores: dict[str, float] = {s.id: s.score for s in seeds}
        seed_doc_idx: list[tuple[str, int, float]] = [
            (s.document_id or "", s.chunk_index or 0, s.score) for s in seeds
        ]

        expanded: list[SearchResult] = []
        for row in rows:
            cid = row["id"]
            doc = row["documentId"]
            idx = row["chunkIndex"]
            if cid in seed_scores:
                score = seed_scores[cid]
                is_expanded = False
            else:
                # 找到同一文档内距离最近的 seed，按线性衰减打分
                best = (window + 1, 0.0)
                for s_doc, s_idx, s_score in seed_doc_idx:
                    if s_doc != doc:
                        continue
                    d = abs(s_idx - idx)
                    if d < best[0]:
                        best = (d, s_score)
                dist, base = best
                score = base * (1.0 - dist / (window + 1)) if dist <= window else 0.0
                is_expanded = True
            expanded.append(SearchResult(
                id=cid,
                content=row["content"],
                score=float(score),
                metadata={**(row.get("metadata") or {}), "topo_expanded": is_expanded},
                document_id=doc,
                chunk_index=idx,
            ))
        expanded.sort(key=lambda x: x.score, reverse=True)
        return expanded
