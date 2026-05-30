"""
Chroma 向量存储实现（开发环境）
嵌入式运行，数据持久化到本地文件，零配置启动。
"""
import uuid
from typing import Any

from app.rag.vector_store.base import (
    BaseVectorStore,
    ChunkWithEmbedding,
    CollectionInfo,
    SearchResult,
)


class ChromaVectorStore(BaseVectorStore):
    """Chroma 向量存储，适用于开发环境"""

    def __init__(self, persist_directory: str = "./data/chroma"):
        import chromadb

        self._client = chromadb.PersistentClient(path=persist_directory)
        self._collections: dict[str, Any] = {}

    def _get_collection(self, collection_name: str):
        if collection_name not in self._collections:
            self._collections[collection_name] = self._client.get_collection(collection_name)
        return self._collections[collection_name]

    async def ensure_collection(self, collection_name: str, dimension: int) -> None:
        collection = self._client.get_or_create_collection(
            name=collection_name,
            metadata={"hnsw:space": "cosine", "dimension": dimension},
        )
        self._collections[collection_name] = collection

    async def upsert(self, collection_name: str, chunks: list[ChunkWithEmbedding]) -> None:
        if not chunks:
            return
        collection = self._get_collection(collection_name)
        ids = [c.id or str(uuid.uuid4()) for c in chunks]
        embeddings = [c.embedding for c in chunks]
        documents = [c.content for c in chunks]
        metadatas = [
            {
                **c.metadata,
                "knowledge_base_id": c.knowledge_base_id,
                "document_id": c.document_id,
                "chunk_index": c.chunk_index,
            }
            for c in chunks
        ]
        collection.upsert(
            ids=ids,
            embeddings=embeddings,
            documents=documents,
            metadatas=metadatas,
        )

    async def search(
        self,
        collection_name: str,
        query_vector: list[float],
        top_k: int = 10,
        filters: dict[str, Any] | None = None,
        score_threshold: float = 0.0,
    ) -> list[SearchResult]:
        collection = self._get_collection(collection_name)
        where = filters if filters else None
        results = collection.query(
            query_embeddings=[query_vector],
            n_results=top_k,
            where=where,
            include=["documents", "metadatas", "distances"],
        )

        search_results = []
        if results["ids"] and results["ids"][0]:
            for i, doc_id in enumerate(results["ids"][0]):
                # Chroma 返回距离，转换为相似度分数（cosine distance → similarity）
                distance = results["distances"][0][i] if results["distances"] else 0
                score = 1.0 - distance
                if score < score_threshold:
                    continue
                metadata = results["metadatas"][0][i] if results["metadatas"] else {}
                search_results.append(SearchResult(
                    id=doc_id,
                    content=results["documents"][0][i] if results["documents"] else "",
                    score=score,
                    metadata=metadata,
                    document_id=metadata.get("document_id", ""),
                    chunk_index=metadata.get("chunk_index", 0),
                ))
        return search_results

    async def delete(self, collection_name: str, ids: list[str]) -> None:
        if not ids:
            return
        collection = self._get_collection(collection_name)
        collection.delete(ids=ids)

    async def delete_by_filter(self, collection_name: str, filters: dict[str, Any]) -> None:
        collection = self._get_collection(collection_name)
        collection.delete(where=filters)

    async def get_collection_info(self, collection_name: str) -> CollectionInfo | None:
        try:
            collection = self._get_collection(collection_name)
            count = collection.count()
            meta = collection.metadata or {}
            return CollectionInfo(
                name=collection_name,
                count=count,
                dimension=meta.get("dimension", 0),
            )
        except Exception:
            return None

    async def drop_collection(self, collection_name: str) -> None:
        self._client.delete_collection(collection_name)
        self._collections.pop(collection_name, None)
