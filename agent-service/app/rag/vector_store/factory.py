"""
VectorStore 工厂
根据配置创建对应的向量存储实例（Chroma 或 Qdrant）。
"""
from app.rag.vector_store.base import BaseVectorStore


def create_vector_store() -> BaseVectorStore:
    """根据环境配置创建向量存储实例"""
    from app.config import settings

    store_type = getattr(settings, "vector_store_type", "chroma")

    if store_type == "qdrant":
        from app.rag.vector_store.qdrant_store import QdrantVectorStore

        return QdrantVectorStore(
            url=getattr(settings, "qdrant_url", "http://localhost:6333"),
            api_key=getattr(settings, "qdrant_api_key", ""),
        )
    else:
        from app.rag.vector_store.chroma_store import ChromaVectorStore

        return ChromaVectorStore(
            persist_directory=getattr(settings, "chroma_persist_dir", "./data/chroma"),
        )
