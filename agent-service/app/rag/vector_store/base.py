"""
VectorStore 抽象基类
定义向量存储的统一接口，所有具体实现（Chroma/Qdrant）必须遵循此接口。
"""
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any


@dataclass
class ChunkWithEmbedding:
    """带向量的文档块"""
    id: str
    content: str
    embedding: list[float]
    metadata: dict[str, Any] = field(default_factory=dict)
    knowledge_base_id: str = ""
    document_id: str = ""
    chunk_index: int = 0


@dataclass
class SearchResult:
    """检索结果"""
    id: str
    content: str
    score: float
    metadata: dict[str, Any] = field(default_factory=dict)
    document_id: str = ""
    chunk_index: int = 0


@dataclass
class CollectionInfo:
    """集合信息"""
    name: str
    count: int
    dimension: int


class BaseVectorStore(ABC):
    """向量存储抽象基类，Chroma 和 Qdrant 均实现此接口"""

    @abstractmethod
    async def ensure_collection(self, collection_name: str, dimension: int) -> None:
        """确保集合存在，不存在则创建"""
        ...

    @abstractmethod
    async def upsert(self, collection_name: str, chunks: list[ChunkWithEmbedding]) -> None:
        """批量写入或更新向量"""
        ...

    @abstractmethod
    async def search(
        self,
        collection_name: str,
        query_vector: list[float],
        top_k: int = 10,
        filters: dict[str, Any] | None = None,
        score_threshold: float = 0.0,
    ) -> list[SearchResult]:
        """向量相似度检索"""
        ...

    @abstractmethod
    async def delete(self, collection_name: str, ids: list[str]) -> None:
        """按 ID 删除向量"""
        ...

    @abstractmethod
    async def delete_by_filter(self, collection_name: str, filters: dict[str, Any]) -> None:
        """按条件批量删除"""
        ...

    @abstractmethod
    async def get_collection_info(self, collection_name: str) -> CollectionInfo | None:
        """获取集合信息"""
        ...

    @abstractmethod
    async def drop_collection(self, collection_name: str) -> None:
        """删除整个集合"""
        ...
