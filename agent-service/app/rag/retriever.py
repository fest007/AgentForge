"""
知识检索器（RAG Retriever）
对多个知识库执行向量相似度搜索，合并结果并按相关性排序。
支持可选的 rerank 二次排序（预留接口）。
"""
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.rag.pgvector_store import PgVectorStore


class Retriever:
    def __init__(self, session: AsyncSession):
        self.store = PgVectorStore(session)

    async def retrieve(
        self,
        knowledge_base_ids: list[str],
        query: str,
        top_k: int = 5,
        threshold: float = 0.7,
        rerank_enabled: bool = False,
    ) -> list[dict[str, Any]]:
        all_results = []

        for kb_id in knowledge_base_ids:
            results = await self.store.similarity_search(
                knowledge_base_id=kb_id,
                query=query,
                top_k=top_k,
                threshold=threshold,
            )
            all_results.extend(results)

        all_results.sort(key=lambda x: x.get("score", 0), reverse=True)

        if rerank_enabled:
            all_results = await self._rerank(query, all_results)

        return all_results[:top_k]

    async def _rerank(self, query: str, results: list[dict[str, Any]]) -> list[dict[str, Any]]:
        return results
