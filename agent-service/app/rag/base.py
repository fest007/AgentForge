"""
检索器基类与统一命名约定

所有 RAG 策略实现继承 BaseRetriever。Retriever 编排器在 retrieve() 时按
KB.ragStrategy 字段动态选择并实例化对应的策略类。

策略注册位置：app/rag/strategies/__init__.py 的 build_strategy()。
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.rag.embedder import Embedder
from app.rag.vector_store import BaseVectorStore, SearchResult


def collection_name_for(kb_id: str) -> str:
    """统一的向量集合命名规则，retriever / ingestor 必须保持一致。"""
    return f"kb_{kb_id}"


class BaseRetriever(ABC):
    """单策略检索器基类。一次实例服务一个 KB 的一次 retrieve 调用。"""

    name: str = "base"

    def __init__(
        self,
        session: AsyncSession,
        embedder: Embedder,
        vector_store: BaseVectorStore,
    ):
        self.session = session
        self.embedder = embedder
        self.vector_store = vector_store

    @abstractmethod
    async def retrieve(
        self,
        kb_id: str,
        query: str,
        retrieval_cfg: dict[str, Any],
        kb_full: dict[str, Any],
    ) -> list[SearchResult]:
        """
        kb_full 包含 ragStrategy/indexConfig/retrievalConfig/graphData/config 等
        从 KnowledgeBase 表加载到的全部字段。策略可按需读取。
        """
        ...
