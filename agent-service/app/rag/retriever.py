"""
检索器编排（dispatcher）

按 KB.ragStrategy 选择策略，按 KB.retrievalConfig 提供参数；
具体检索由 BaseRetriever 子类执行。

接口契约保持兼容：
- collection_name_for(kb_id) 仍可从本模块导入（实际定义在 base.py）
- Retriever.retrieve(...) 签名不变
- 输出 dict 字段不变
"""
from __future__ import annotations

import json
from typing import Any

from langsmith import traceable
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

# 重新导出，保留向后兼容（ingestion.py 等仍 from app.rag.retriever import collection_name_for）
from app.rag.base import collection_name_for  # noqa: F401
from app.rag.embedder import Embedder
from app.rag.reranker import Reranker
from app.rag.strategies import build_strategy
from app.rag.vector_store import BaseVectorStore, SearchResult, create_vector_store


class Retriever:
    """多 KB 编排检索器：按 ragStrategy 调度对应策略。"""

    _shared_store: BaseVectorStore | None = None

    def __init__(self, session: AsyncSession, embedder: Embedder | None = None):
        self.session = session
        self.embedder = embedder or Embedder()
        if Retriever._shared_store is None:
            Retriever._shared_store = create_vector_store()
        self.store: BaseVectorStore = Retriever._shared_store
        self.reranker = Reranker()

    @traceable(
        run_type="retriever",
        name="rag_retrieve",
        process_inputs=lambda d: {k: v for k, v in d.items() if k != "self"},
    )
    async def retrieve(
        self,
        knowledge_base_ids: list[str],
        query: str,
        top_k: int = 5,
        threshold: float = 0.0,
        rerank_enabled: bool = False,
    ) -> list[dict[str, Any]]:
        if not knowledge_base_ids or not query or not query.strip():
            return []

        all_results: list[dict[str, Any]] = []
        for kb_id in knowledge_base_ids:
            kb_full = await self._load_kb_full(kb_id)
            if not kb_full:
                continue
            strategy_name = kb_full.get("ragStrategy") or "traditional"
            retrieval_cfg = self._merge_retrieval_config(
                kb_full, top_k, threshold, rerank_enabled
            )
            strategy = build_strategy(
                strategy_name,
                session=self.session,
                embedder=self.embedder,
                vector_store=self.store,
            )
            try:
                kb_results = await strategy.retrieve(kb_id, query, retrieval_cfg, kb_full)
            except Exception as exc:  # noqa: BLE001
                print(f"[retriever] kb={kb_id} strategy={strategy_name} failed: {exc}")
                kb_results = []
            for r in kb_results:
                all_results.append(self._to_dict(r, kb_id))

        all_results.sort(key=lambda x: x.get("score", 0.0), reverse=True)

        if rerank_enabled and all_results:
            all_results = await self.reranker.rerank(query, all_results, top_k)

        return all_results[:top_k]

    async def _load_kb_full(self, kb_id: str) -> dict[str, Any] | None:
        """读取 KB 全字段（含新增的 ragStrategy/indexConfig/retrievalConfig/graphData）。"""
        result = await self.session.execute(
            text("""
                SELECT id, "ragStrategy", "indexConfig", "retrievalConfig",
                       "graphData", config
                FROM "KnowledgeBase" WHERE id = :id
            """),
            {"id": kb_id},
        )
        row = result.mappings().first()
        if not row:
            return None
        return {
            "id": row["id"],
            "ragStrategy": row["ragStrategy"],
            "indexConfig": self._parse_json(row["indexConfig"]),
            "retrievalConfig": self._parse_json(row["retrievalConfig"]),
            "graphData": self._parse_json(row["graphData"]),
            "config": self._parse_json(row["config"]),
        }

    @staticmethod
    def _parse_json(value: Any) -> dict[str, Any]:
        if value is None:
            return {}
        if isinstance(value, str):
            try:
                return json.loads(value)
            except json.JSONDecodeError:
                return {}
        return dict(value) if hasattr(value, "items") else {}

    def _merge_retrieval_config(
        self,
        kb_full: dict[str, Any],
        default_top_k: int,
        default_threshold: float,
        default_rerank: bool,
    ) -> dict[str, Any]:
        """优先从显式列读，回退到 config.retrievalConfig（兼容老数据）。"""
        rc: dict[str, Any] = dict(kb_full.get("retrievalConfig") or {})
        if not rc:
            cfg = kb_full.get("config") or {}
            rc = dict(cfg.get("retrievalConfig") or {})
        # 字段双名兼容（plan 用 search_type/vector_top_k；旧前端用 mode/topK）
        mode = (rc.get("search_type") or rc.get("mode") or "vector").lower()
        if mode == "text":
            mode = "bm25"
        if mode not in ("vector", "bm25", "hybrid"):
            mode = "vector"
        merged = {**rc}
        merged["search_type"] = mode
        merged["mode"] = mode
        merged["topK"] = int(rc.get("topK", rc.get("vector_top_k", default_top_k)))
        merged["threshold"] = float(
            rc.get("threshold", rc.get("similarity_threshold", default_threshold))
        )
        merged["rerankEnabled"] = bool(
            rc.get("rerankEnabled", rc.get("rerank_enabled", default_rerank))
        )
        return merged

    @staticmethod
    def _to_dict(r: SearchResult, kb_id: str) -> dict[str, Any]:
        return {
            "id": r.id,
            "content": r.content,
            "score": float(r.score),
            "metadata": r.metadata or {},
            "documentId": r.document_id or (r.metadata or {}).get("document_id", ""),
            "chunkIndex": r.chunk_index or (r.metadata or {}).get("chunk_index", 0),
            "knowledgeBaseId": kb_id,
        }
