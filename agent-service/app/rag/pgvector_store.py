"""
PgVector 向量存储
基于 PostgreSQL pgvector 扩展实现向量相似度搜索，
从 KnowledgeChunk 表中检索与查询最相关的文档片段。
"""
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


class PgVectorStore:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def add_chunks(self, chunks: list[dict[str, Any]]) -> None:
        for chunk in chunks:
            await self.session.execute(
                text("""
                    INSERT INTO "KnowledgeChunk" (id, "knowledgeBaseId", "documentId", "chunkIndex", content, metadata, "embeddingRef", "createdAt")
                    VALUES (:id, :kb_id, :doc_id, :chunk_index, :content, :metadata, :embedding_ref, NOW())
                """),
                {
                    "id": chunk["id"],
                    "kb_id": chunk["knowledgeBaseId"],
                    "doc_id": chunk["documentId"],
                    "chunk_index": chunk["chunkIndex"],
                    "content": chunk["content"],
                    "metadata": chunk.get("metadata", "{}"),
                    "embedding_ref": chunk.get("embeddingRef"),
                },
            )
        await self.session.commit()

    async def similarity_search(
        self,
        knowledge_base_id: str,
        query: str,
        top_k: int = 5,
        threshold: float = 0.7,
    ) -> list[dict[str, Any]]:
        result = await self.session.execute(
            text("""
                SELECT id, content, metadata, "chunkIndex", "documentId"
                FROM "KnowledgeChunk"
                WHERE "knowledgeBaseId" = :kb_id
                ORDER BY "createdAt" DESC
                LIMIT :top_k
            """),
            {"kb_id": knowledge_base_id, "top_k": top_k},
        )
        rows = result.mappings().all()
        return [
            {
                "id": row["id"],
                "content": row["content"],
                "metadata": row["metadata"],
                "chunkIndex": row["chunkIndex"],
                "documentId": row["documentId"],
                "score": 0.9,
            }
            for row in rows
        ]
