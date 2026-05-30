"""
Qdrant 向量存储实现（生产环境）
高性能向量数据库，支持 HNSW 索引、payload filtering、水平分片。
"""
import uuid
from typing import Any

from app.rag.vector_store.base import (
    BaseVectorStore,
    ChunkWithEmbedding,
    CollectionInfo,
    SearchResult,
)


class QdrantVectorStore(BaseVectorStore):
    """Qdrant 向量存储，适用于生产环境"""

    def __init__(self, url: str = "http://localhost:6333", api_key: str = ""):
        from qdrant_client import AsyncQdrantClient

        self._client = AsyncQdrantClient(url=url, api_key=api_key or None)

    async def ensure_collection(self, collection_name: str, dimension: int) -> None:
        from qdrant_client.models import Distance, VectorParams

        collections = await self._client.get_collections()
        existing = [c.name for c in collections.collections]
        if collection_name not in existing:
            await self._client.create_collection(
                collection_name=collection_name,
                vectors_config=VectorParams(size=dimension, distance=Distance.COSINE),
            )

    async def upsert(self, collection_name: str, chunks: list[ChunkWithEmbedding]) -> None:
        if not chunks:
            return
        from qdrant_client.models import PointStruct

        points = [
            PointStruct(
                id=c.id or str(uuid.uuid4()),
                vector=c.embedding,
                payload={
                    "content": c.content,
                    "knowledge_base_id": c.knowledge_base_id,
                    "document_id": c.document_id,
                    "chunk_index": c.chunk_index,
                    **c.metadata,
                },
            )
            for c in chunks
        ]
        # 分批写入，每批 100 条
        batch_size = 100
        for i in range(0, len(points), batch_size):
            batch = points[i : i + batch_size]
            await self._client.upsert(collection_name=collection_name, points=batch)

    async def search(
        self,
        collection_name: str,
        query_vector: list[float],
        top_k: int = 10,
        filters: dict[str, Any] | None = None,
        score_threshold: float = 0.0,
    ) -> list[SearchResult]:
        from qdrant_client.models import Filter, FieldCondition, MatchValue

        query_filter = None
        if filters:
            conditions = [
                FieldCondition(key=k, match=MatchValue(value=v))
                for k, v in filters.items()
            ]
            query_filter = Filter(must=conditions)

        results = await self._client.search(
            collection_name=collection_name,
            query_vector=query_vector,
            limit=top_k,
            query_filter=query_filter,
            score_threshold=score_threshold,
        )

        return [
            SearchResult(
                id=str(hit.id),
                content=hit.payload.get("content", "") if hit.payload else "",
                score=hit.score,
                metadata={k: v for k, v in (hit.payload or {}).items() if k != "content"},
                document_id=hit.payload.get("document_id", "") if hit.payload else "",
                chunk_index=hit.payload.get("chunk_index", 0) if hit.payload else 0,
            )
            for hit in results
        ]

    async def delete(self, collection_name: str, ids: list[str]) -> None:
        if not ids:
            return
        from qdrant_client.models import PointIdsList

        await self._client.delete(
            collection_name=collection_name,
            points_selector=PointIdsList(points=ids),
        )

    async def delete_by_filter(self, collection_name: str, filters: dict[str, Any]) -> None:
        from qdrant_client.models import Filter, FieldCondition, MatchValue

        conditions = [
            FieldCondition(key=k, match=MatchValue(value=v))
            for k, v in filters.items()
        ]
        await self._client.delete(
            collection_name=collection_name,
            points_selector=Filter(must=conditions),
        )

    async def get_collection_info(self, collection_name: str) -> CollectionInfo | None:
        try:
            info = await self._client.get_collection(collection_name)
            return CollectionInfo(
                name=collection_name,
                count=info.points_count or 0,
                dimension=info.config.params.vectors.size if info.config else 0,
            )
        except Exception:
            return None

    async def drop_collection(self, collection_name: str) -> None:
        await self._client.delete_collection(collection_name)
