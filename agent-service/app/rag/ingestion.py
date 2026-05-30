"""
文档摄取流水线（Document Ingestion Pipeline）

完整流程：parse → chunk → embed → index
- 从 KnowledgeBase.config.indexConfig 读取切分/向量化参数
- 解析失败时把错误写入 content 字段，便于运维排查
- 切分/向量化/写入失败时保留 parsed text，只把 status 切到 failed，便于 reindex 重试
- 原始文件落到 settings.upload_dir，供 reindex 使用

涉及的状态机：
    uploaded（创建后） → processing（解析完成） → ready（向量入库完成）
                                               ↓
                                          failed（任一阶段出错）

写入位置：
    - "KnowledgeDocument" 表：每个文档一条记录（含原文）
    - "KnowledgeChunk" 表：每个 chunk 一条记录（带 embeddingRef）
    - 向量库（Chroma/Qdrant）：每个 chunk 一条记录（按 kb_<id> 分集合）
    - 本地磁盘：原始文件存到 {upload_dir}/{kb_id}/{doc_id}.{ext}
"""
from __future__ import annotations

import asyncio
import json
import os
import shutil
from typing import Any
from uuid import uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.rag.chunker import DocumentChunker
from app.rag.embedder import Embedder
from app.rag.graph_builder import (
    build_communities,
    extract_entities_relations,
    summarize_community,
)
from app.rag.parser import (
    DocumentParseError,
    detect_format,
    parse_document,
)
from app.rag.retriever import collection_name_for
from app.rag.vector_store import (
    BaseVectorStore,
    ChunkWithEmbedding,
    create_vector_store,
)


class DocumentIngestor:
    """
    文档摄取编排器。
    跨请求共享 VectorStore 客户端（单例），每次实例化都接收当次请求的 AsyncSession。
    """

    _shared_store: BaseVectorStore | None = None

    def __init__(self, session: AsyncSession):
        self.session = session
        # 类变量缓存 store，避免反复建立 Chroma/Qdrant 连接
        if DocumentIngestor._shared_store is None:
            DocumentIngestor._shared_store = create_vector_store()
        self.store: BaseVectorStore = DocumentIngestor._shared_store

    # ------------------------------------------------------------------
    # 配置加载与组件构建
    # ------------------------------------------------------------------

    async def _load_kb_config(self, kb_id: str) -> dict[str, Any]:
        result = await self.session.execute(
            text('SELECT config FROM "KnowledgeBase" WHERE id = :id'),
            {"id": kb_id},
        )
        row = result.mappings().first()
        if not row:
            raise ValueError(f"KnowledgeBase {kb_id} 不存在")
        cfg = row["config"]
        if isinstance(cfg, str):
            try:
                return json.loads(cfg)
            except json.JSONDecodeError:
                return {}
        return cfg or {}

    async def _load_kb_meta(self, kb_id: str) -> dict[str, Any]:
        """
        读取 KB 元数据：ragStrategy + indexConfig（显式列优先，回退 config.indexConfig）。
        老数据没有显式列时仍能跑通；新数据走显式列。
        """
        result = await self.session.execute(
            text("""
                SELECT "ragStrategy", "indexConfig", config
                FROM "KnowledgeBase" WHERE id = :id
            """),
            {"id": kb_id},
        )
        row = result.mappings().first()
        if not row:
            raise ValueError(f"KnowledgeBase {kb_id} 不存在")

        def _as_dict(v: Any) -> dict[str, Any]:
            if v is None:
                return {}
            if isinstance(v, str):
                try:
                    return json.loads(v)
                except json.JSONDecodeError:
                    return {}
            return dict(v) if hasattr(v, "items") else {}

        index_cfg = _as_dict(row["indexConfig"])
        if not index_cfg:
            cfg = _as_dict(row["config"])
            index_cfg = dict(cfg.get("indexConfig") or {})
        return {
            "ragStrategy": (row["ragStrategy"] or "traditional"),
            "indexConfig": index_cfg,
        }

    def _build_index_components(
        self, index_cfg: dict[str, Any]
    ) -> tuple[Embedder, DocumentChunker]:
        """
        根据 indexConfig 构建 embedder + chunker。
        预期字段：embeddingModel / embeddingDimension / chunkStrategy /
                  chunkSize / chunkOverlap / semanticThreshold
        """
        embedder = Embedder(
            model=index_cfg.get("embeddingModel") or settings.embedding_model,
            dimension=int(index_cfg.get("embeddingDimension") or settings.embedding_dimension),
        )
        strategy = (index_cfg.get("chunkStrategy") or "recursive").lower()
        chunker = DocumentChunker(
            chunk_size=int(index_cfg.get("chunkSize", 512)),
            overlap=int(index_cfg.get("chunkOverlap", 50)),
            strategy=strategy,
            embedder=embedder if strategy == "semantic" else None,
            semantic_threshold=float(index_cfg.get("semanticThreshold", 0.75)),
        )
        return embedder, chunker

    # ------------------------------------------------------------------
    # 文档记录与原始文件管理
    # ------------------------------------------------------------------

    async def create_document_record(
        self,
        kb_id: str,
        title: str,
        source_type: str,
    ) -> str:
        """先建一条 KnowledgeDocument（content 暂为空），返回 doc_id。"""
        doc_id = f"doc_{uuid4().hex[:16]}"
        await self.session.execute(
            text("""
                INSERT INTO "KnowledgeDocument"
                    (id, "knowledgeBaseId", title, content, "sourceType", status, "createdAt", "updatedAt")
                VALUES (:id, :kb_id, :title, '', :source_type, 'uploaded', NOW(), NOW())
            """),
            {"id": doc_id, "kb_id": kb_id, "title": title, "source_type": source_type},
        )
        await self.session.commit()
        return doc_id

    def save_raw(self, kb_id: str, doc_id: str, raw: bytes, filename: str) -> str:
        """把原始字节落盘，便于失败重试或参数变更后 reindex。返回保存路径。"""
        ext = ""
        if filename and "." in filename:
            ext = "." + filename.rsplit(".", 1)[-1].lower()
        upload_dir = os.path.join(settings.upload_dir, kb_id)
        os.makedirs(upload_dir, exist_ok=True)
        path = os.path.join(upload_dir, f"{doc_id}{ext}")
        with open(path, "wb") as f:
            f.write(raw)
        return path

    async def _update_doc_status(
        self,
        doc_id: str,
        status: str,
        content: str | None = None,
    ) -> None:
        """
        更新文档状态。
        content 为 None 时不动 content 字段；否则覆盖（用于解析后写入正文，或失败时写入错误信息）。
        """
        if content is None:
            await self.session.execute(
                text('UPDATE "KnowledgeDocument" SET status = :s, "updatedAt" = NOW() WHERE id = :id'),
                {"s": status, "id": doc_id},
            )
        else:
            await self.session.execute(
                text(
                    'UPDATE "KnowledgeDocument" SET status = :s, content = :c, "updatedAt" = NOW() WHERE id = :id'
                ),
                {"s": status, "c": content, "id": doc_id},
            )
        await self.session.commit()

    # ------------------------------------------------------------------
    # 主流水线
    # ------------------------------------------------------------------

    async def ingest_document(
        self,
        kb_id: str,
        doc_id: str,
        raw: bytes,
        filename: str,
        content_type: str | None = None,
    ) -> dict[str, Any]:
        """
        完整摄取流水线。
        失败时确保把 doc 状态标记为 failed 并向上抛出原始异常。
        当 ragStrategy ∈ {graph_rag, light_rag} 时，对每个 chunk 抽取实体/关系；
        graph_rag 还会在所有 chunk 写入后重建社区摘要写到 KnowledgeBase.graphData。
        """
        meta = await self._load_kb_meta(kb_id)
        rag_strategy = meta["ragStrategy"]
        index_cfg = meta["indexConfig"]

        # ---- 解析阶段：失败时用错误信息覆盖 content ----
        try:
            fmt = detect_format(filename, content_type)
            parsed = parse_document(raw, fmt)
        except DocumentParseError as exc:
            await self._update_doc_status(doc_id, "failed", f"[解析失败] {exc}")
            raise
        except Exception as exc:  # noqa: BLE001
            await self._update_doc_status(doc_id, "failed", f"[解析失败] {exc}")
            raise

        if not parsed.text or not parsed.text.strip():
            await self._update_doc_status(doc_id, "failed", "[解析失败] 未提取到有效文本")
            raise ValueError("文档解析后内容为空")

        # parsed text 写入 content，并切到 processing
        await self._update_doc_status(doc_id, "processing", parsed.text)

        # ---- 切分 / 向量化 / 写入阶段：失败时保留 parsed text，只更新 status ----
        try:
            embedder, chunker = self._build_index_components(index_cfg)
            chunks = await chunker.chunk(parsed.text, doc_id, kb_id)
            if not chunks:
                raise ValueError("切分未产生任何 chunk")

            for c in chunks:
                c["id"] = f"chunk_{uuid4().hex[:16]}"

            contents = [c["content"] for c in chunks]
            vectors = await embedder.embed_batch(contents)
            if len(vectors) != len(chunks):
                raise ValueError("向量化结果与 chunk 数量不一致")

            # graph_rag / light_rag：并发抽取实体与关系，挂到 chunk 上
            if rag_strategy in ("graph_rag", "light_rag"):
                await self._extract_chunk_graph(chunks)

            await self._persist_chunks(chunks)

            collection = collection_name_for(kb_id)
            await self.store.ensure_collection(collection, embedder.dimension)
            chunk_objs = [
                ChunkWithEmbedding(
                    id=c["id"],
                    content=c["content"],
                    embedding=v,
                    metadata=c.get("metadata") or {},
                    knowledge_base_id=kb_id,
                    document_id=doc_id,
                    chunk_index=int(c["chunkIndex"]),
                )
                for c, v in zip(chunks, vectors)
            ]
            await self.store.upsert(collection, chunk_objs)

            # graph_rag：所有 chunk 入库后重建全局社区摘要
            if rag_strategy == "graph_rag":
                try:
                    await self._rebuild_graph_data(kb_id, embedder)
                except Exception as exc:  # noqa: BLE001
                    # 图谱重建失败不阻塞文档 ready，但记录到日志
                    print(f"[ingestion] graph rebuild failed for kb={kb_id}: {exc}")

            await self._update_doc_status(doc_id, "ready")
            return {
                "documentId": doc_id,
                "chunks": len(chunks),
                "status": "ready",
                "format": parsed.metadata.get("format"),
                "ragStrategy": rag_strategy,
            }
        except Exception:
            try:
                await self._update_doc_status(doc_id, "failed")
            except Exception as exc:  # noqa: BLE001
                print(f"[ingestion] failed-status update error: {exc}")
            raise

    async def _extract_chunk_graph(self, chunks: list[dict[str, Any]]) -> None:
        """
        并发对 chunk 调用 LLM 抽取实体/关系，限制最大并发避免打爆速率。
        失败的 chunk 视为空三元组，不阻塞流水线。
        """
        sem = asyncio.Semaphore(4)

        async def _one(c: dict[str, Any]) -> None:
            async with sem:
                try:
                    res = await extract_entities_relations(c["content"])
                except Exception as exc:  # noqa: BLE001
                    print(f"[ingestion] extract failed: {exc}")
                    res = {"entities": [], "relations": []}
                c["entities"] = res.get("entities") or []
                c["relations"] = res.get("relations") or []

        await asyncio.gather(*(_one(c) for c in chunks))

    async def _rebuild_graph_data(self, kb_id: str, embedder: Embedder) -> None:
        """
        汇总 KB 下所有 chunk 的实体/关系，构建社区并生成摘要 + embedding，
        最终写入 KnowledgeBase.graphData。
        """
        result = await self.session.execute(
            text("""
                SELECT entities, relations
                FROM "KnowledgeChunk"
                WHERE "knowledgeBaseId" = :kb_id
                  AND (entities IS NOT NULL OR relations IS NOT NULL)
            """),
            {"kb_id": kb_id},
        )
        rows = result.mappings().all()
        if not rows:
            return

        # 实体按 name 去重，描述合并；关系全部保留
        ent_map: dict[str, dict[str, Any]] = {}
        relations: list[dict[str, Any]] = []
        for row in rows:
            for e in (row.get("entities") or []):
                if not isinstance(e, dict):
                    continue
                name = e.get("name", "")
                if not name:
                    continue
                if name not in ent_map:
                    ent_map[name] = {
                        "name": name,
                        "type": e.get("type", "other"),
                        "description": e.get("description", ""),
                    }
                else:
                    desc = e.get("description", "")
                    if desc and desc not in ent_map[name]["description"]:
                        ent_map[name]["description"] = (
                            ent_map[name]["description"] + " | " + desc
                        ).strip(" |")
            for r in (row.get("relations") or []):
                if isinstance(r, dict) and r.get("source") and r.get("target"):
                    relations.append(r)

        entities = list(ent_map.values())
        if not entities:
            return

        communities = build_communities(entities, relations)
        if not communities:
            return

        # 为每个社区生成摘要 + embedding
        sem = asyncio.Semaphore(3)

        async def _summarize(c: dict[str, Any]) -> None:
            async with sem:
                summary = await summarize_community(
                    entities, relations, c.get("member_names") or []
                )
                c["summary"] = summary or ""
                if summary:
                    try:
                        c["embedding"] = await embedder.embed_text(summary)
                    except Exception as exc:  # noqa: BLE001
                        print(f"[ingestion] community embed failed: {exc}")
                        c["embedding"] = None

        await asyncio.gather(*(_summarize(c) for c in communities))

        graph_data = {
            "entities": entities,
            "relations": relations,
            "communities": communities,
            "version": 1,
        }
        await self.session.execute(
            text("""
                UPDATE "KnowledgeBase"
                SET "graphData" = CAST(:gd AS jsonb), "updatedAt" = NOW()
                WHERE id = :id
            """),
            {"gd": json.dumps(graph_data, ensure_ascii=False), "id": kb_id},
        )
        await self.session.commit()

    async def _persist_chunks(self, chunks: list[dict[str, Any]]) -> None:
        """
        批量写入 KnowledgeChunk。embeddingRef 复用 chunk id 做向量库主键。
        graph_rag/light_rag 抽取出的 entities/relations 一并写入对应列；
        没有抽取的 chunk 写 NULL，保持兼容。
        """
        for c in chunks:
            entities = c.get("entities")
            relations = c.get("relations")
            await self.session.execute(
                text("""
                    INSERT INTO "KnowledgeChunk"
                        (id, "knowledgeBaseId", "documentId", "chunkIndex", content,
                         metadata, "embeddingRef", entities, relations, "createdAt")
                    VALUES (:id, :kb_id, :doc_id, :idx, :content,
                            CAST(:metadata AS jsonb), :embedding_ref,
                            CAST(:entities AS jsonb), CAST(:relations AS jsonb), NOW())
                """),
                {
                    "id": c["id"],
                    "kb_id": c["knowledgeBaseId"],
                    "doc_id": c["documentId"],
                    "idx": int(c["chunkIndex"]),
                    "content": c["content"],
                    "metadata": json.dumps(c.get("metadata") or {}, ensure_ascii=False),
                    "embedding_ref": c["id"],
                    "entities": (
                        json.dumps(entities, ensure_ascii=False)
                        if entities is not None else None
                    ),
                    "relations": (
                        json.dumps(relations, ensure_ascii=False)
                        if relations is not None else None
                    ),
                },
            )
        await self.session.commit()

    # ------------------------------------------------------------------
    # 删除 / 清理 / 重建索引
    # ------------------------------------------------------------------

    async def delete_document(self, kb_id: str, doc_id: str) -> None:
        """删除文档及其所有 chunk（DB + 向量库 + 原始文件）。"""
        result = await self.session.execute(
            text(
                'SELECT id FROM "KnowledgeChunk" WHERE "knowledgeBaseId" = :kb_id AND "documentId" = :doc_id'
            ),
            {"kb_id": kb_id, "doc_id": doc_id},
        )
        chunk_ids = [row[0] for row in result.fetchall()]

        if chunk_ids:
            try:
                await self.store.delete(collection_name_for(kb_id), chunk_ids)
            except Exception as exc:  # noqa: BLE001
                print(f"[ingestion] vector delete failed: {exc}")

        await self.session.execute(
            text('DELETE FROM "KnowledgeChunk" WHERE "knowledgeBaseId" = :kb_id AND "documentId" = :doc_id'),
            {"kb_id": kb_id, "doc_id": doc_id},
        )
        await self.session.execute(
            text('DELETE FROM "KnowledgeDocument" WHERE id = :id'),
            {"id": doc_id},
        )
        await self.session.commit()

        # 删除磁盘上的原始文件
        upload_dir = os.path.join(settings.upload_dir, kb_id)
        if os.path.isdir(upload_dir):
            for fname in os.listdir(upload_dir):
                if fname.startswith(doc_id):
                    try:
                        os.remove(os.path.join(upload_dir, fname))
                    except OSError:
                        pass

    async def cleanup_knowledge_base(self, kb_id: str) -> None:
        """清空知识库下所有 docs/chunks/向量集合/图谱数据，但保留 KnowledgeBase 自身。"""
        await self.session.execute(
            text('DELETE FROM "KnowledgeChunk" WHERE "knowledgeBaseId" = :kb_id'),
            {"kb_id": kb_id},
        )
        await self.session.execute(
            text('DELETE FROM "KnowledgeDocument" WHERE "knowledgeBaseId" = :kb_id'),
            {"kb_id": kb_id},
        )
        # 图谱数据也一并清空，避免后续检索读到过期社区
        await self.session.execute(
            text('UPDATE "KnowledgeBase" SET "graphData" = NULL, "updatedAt" = NOW() WHERE id = :id'),
            {"id": kb_id},
        )
        await self.session.commit()

        try:
            await self.store.drop_collection(collection_name_for(kb_id))
        except Exception as exc:  # noqa: BLE001
            print(f"[ingestion] drop_collection failed: {exc}")

        upload_dir = os.path.join(settings.upload_dir, kb_id)
        if os.path.isdir(upload_dir):
            try:
                shutil.rmtree(upload_dir)
            except OSError:
                pass

    async def reindex_document(self, kb_id: str, doc_id: str) -> dict[str, Any]:
        """从原始文件重新摄取，用于失败重试或 indexConfig 变更后刷新。"""
        upload_dir = os.path.join(settings.upload_dir, kb_id)
        target: str | None = None
        if os.path.isdir(upload_dir):
            for fname in os.listdir(upload_dir):
                if fname.startswith(doc_id):
                    target = os.path.join(upload_dir, fname)
                    break
        if not target:
            raise ValueError(f"原始文件不存在，无法 reindex: {doc_id}")

        with open(target, "rb") as f:
            raw = f.read()

        # 先清掉旧 chunks（DB + 向量库）
        result = await self.session.execute(
            text(
                'SELECT id FROM "KnowledgeChunk" WHERE "knowledgeBaseId" = :kb_id AND "documentId" = :doc_id'
            ),
            {"kb_id": kb_id, "doc_id": doc_id},
        )
        old_chunk_ids = [row[0] for row in result.fetchall()]
        if old_chunk_ids:
            try:
                await self.store.delete(collection_name_for(kb_id), old_chunk_ids)
            except Exception as exc:  # noqa: BLE001
                print(f"[ingestion] reindex vector delete failed: {exc}")
        await self.session.execute(
            text(
                'DELETE FROM "KnowledgeChunk" WHERE "knowledgeBaseId" = :kb_id AND "documentId" = :doc_id'
            ),
            {"kb_id": kb_id, "doc_id": doc_id},
        )
        await self.session.commit()

        return await self.ingest_document(
            kb_id=kb_id,
            doc_id=doc_id,
            raw=raw,
            filename=os.path.basename(target),
        )
