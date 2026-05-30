"""
RAG 策略注册中心

build_strategy(name, ...) 按 ragStrategy 名返回对应的 BaseRetriever 子类实例。
"""
from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from app.rag.base import BaseRetriever
from app.rag.embedder import Embedder
from app.rag.vector_store import BaseVectorStore

from .traditional import TraditionalRetriever
from .graph_rag import GraphRagRetriever
from .light_rag import LightRagRetriever
from .topo_rag import TopoRagRetriever


_REGISTRY: dict[str, type[BaseRetriever]] = {
    "traditional": TraditionalRetriever,
    "graph_rag": GraphRagRetriever,
    "light_rag": LightRagRetriever,
    "topo": TopoRagRetriever,
    "topo_rag": TopoRagRetriever,
}


def build_strategy(
    name: str,
    session: AsyncSession,
    embedder: Embedder,
    vector_store: BaseVectorStore,
) -> BaseRetriever:
    """按策略名构造检索器；未知名称回退为传统 RAG。"""
    cls = _REGISTRY.get((name or "traditional").lower(), TraditionalRetriever)
    return cls(session=session, embedder=embedder, vector_store=vector_store)


__all__ = [
    "build_strategy",
    "TraditionalRetriever",
    "GraphRagRetriever",
    "LightRagRetriever",
    "TopoRagRetriever",
]
