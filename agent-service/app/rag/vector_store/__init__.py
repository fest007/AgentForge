"""
向量存储抽象层
支持 Chroma（开发环境）和 Qdrant（生产环境）两种后端，通过配置切换。
"""
from app.rag.vector_store.base import BaseVectorStore, SearchResult, ChunkWithEmbedding
from app.rag.vector_store.factory import create_vector_store

__all__ = [
    "BaseVectorStore",
    "SearchResult",
    "ChunkWithEmbedding",
    "create_vector_store",
]
