"""
知识库管理 API
提供文档上传、解析、向量化入库、检索测试、清理等接口。

主要端点（前缀 /knowledge）：
- POST   /{kb_id}/documents              上传单个文档并立即摄取（同步）
- GET    /{kb_id}/documents              列出该 KB 下所有文档（含 chunk 数）
- DELETE /{kb_id}/documents/{doc_id}     删除文档及其 chunks/向量
- POST   /{kb_id}/documents/{doc_id}/reindex   重新摄取（用于失败重试或参数变更）
- POST   /{kb_id}/search                 检索测试，返回 top_k 命中结果
- POST   /{kb_id}/cleanup                清空 KB 下所有数据（保留 KB 自身）
- GET    /{kb_id}/stats                  返回 KB 概览（文档数、chunk 数、向量集合状态）
"""
from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.db.session import get_session
from app.rag.evaluator import evaluate_test_cases
from app.rag.ingestion import DocumentIngestor
from app.rag.parser import DocumentParseError, detect_format
from app.rag.retriever import Retriever, collection_name_for

router = APIRouter()


# ---------------------------------------------------------------------------
# 请求 / 响应模型
# ---------------------------------------------------------------------------

class SearchRequest(BaseModel):
    query: str
    topK: int = 5
    threshold: float = 0.0
    rerankEnabled: bool = False


class EvaluateTestCase(BaseModel):
    """单条评估用例。expected_chunks 为预期命中的 chunk id 列表，可选。"""
    query: str
    expected_chunks: list[str] = []
    expected_answer: Optional[str] = None


class EvaluateRequest(BaseModel):
    """
    检索评估请求。
    - testCases：评估集
    - topK / threshold / rerankEnabled：检索参数（覆盖 KB 默认）
    - useLlmJudge：是否调 LLM 计算相关度（开销较大）
    - ndcgK：NDCG@k 的 k 值
    """
    testCases: list[EvaluateTestCase]
    topK: int = 5
    threshold: float = 0.0
    rerankEnabled: bool = False
    useLlmJudge: bool = True
    ndcgK: int = 5


class DocumentSummary(BaseModel):
    id: str
    title: str
    sourceType: str
    status: str
    chunkCount: int
    createdAt: str
    updatedAt: str


# ---------------------------------------------------------------------------
# 端点实现
# ---------------------------------------------------------------------------

@router.post("/{kb_id}/documents")
async def upload_document(
    kb_id: str,
    file: UploadFile = File(...),
    title: Optional[str] = Form(None),
    session: AsyncSession = Depends(get_session),
):
    """
    上传文档并同步摄取。
    返回 {documentId, chunks, status, format}。
    上传体积超过 max_upload_size_mb 或格式不支持时直接 400。
    """
    raw = await file.read()
    size_mb = len(raw) / (1024 * 1024)
    if size_mb > settings.max_upload_size_mb:
        raise HTTPException(
            status_code=413,
            detail=f"文件过大: {size_mb:.2f}MB > {settings.max_upload_size_mb}MB",
        )

    # 提前校验格式，让用户尽快失败
    try:
        fmt = detect_format(file.filename or "", file.content_type)
    except DocumentParseError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    final_title = title or file.filename or "未命名文档"
    ingestor = DocumentIngestor(session)

    # 校验 KB 是否存在
    kb_check = await session.execute(
        text('SELECT id FROM "KnowledgeBase" WHERE id = :id'),
        {"id": kb_id},
    )
    if not kb_check.first():
        raise HTTPException(status_code=404, detail=f"KnowledgeBase {kb_id} 不存在")

    doc_id = await ingestor.create_document_record(kb_id, final_title, fmt)
    ingestor.save_raw(kb_id, doc_id, raw, file.filename or f"{doc_id}.{fmt}")

    try:
        result = await ingestor.ingest_document(
            kb_id=kb_id,
            doc_id=doc_id,
            raw=raw,
            filename=file.filename or f"{doc_id}.{fmt}",
            content_type=file.content_type,
        )
        return result
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=f"摄取失败: {exc}")


@router.get("/{kb_id}/documents")
async def list_documents(
    kb_id: str,
    session: AsyncSession = Depends(get_session),
) -> list[DocumentSummary]:
    """列出 KB 下所有文档，附带每个文档的 chunk 数量。"""
    result = await session.execute(
        text("""
            SELECT d.id, d.title, d."sourceType", d.status, d."createdAt", d."updatedAt",
                   COALESCE(c.cnt, 0) AS chunk_count
            FROM "KnowledgeDocument" d
            LEFT JOIN (
                SELECT "documentId", COUNT(*) AS cnt
                FROM "KnowledgeChunk"
                WHERE "knowledgeBaseId" = :kb_id
                GROUP BY "documentId"
            ) c ON c."documentId" = d.id
            WHERE d."knowledgeBaseId" = :kb_id
            ORDER BY d."createdAt" DESC
        """),
        {"kb_id": kb_id},
    )
    rows = result.mappings().all()
    return [
        DocumentSummary(
            id=row["id"],
            title=row["title"],
            sourceType=row["sourceType"],
            status=row["status"],
            chunkCount=int(row["chunk_count"]),
            createdAt=row["createdAt"].isoformat() if row["createdAt"] else "",
            updatedAt=row["updatedAt"].isoformat() if row["updatedAt"] else "",
        )
        for row in rows
    ]


@router.delete("/{kb_id}/documents/{doc_id}")
async def delete_document(
    kb_id: str,
    doc_id: str,
    session: AsyncSession = Depends(get_session),
):
    """删除文档及其所有 chunk / 向量 / 原始文件。"""
    ingestor = DocumentIngestor(session)
    try:
        await ingestor.delete_document(kb_id, doc_id)
        return {"status": "deleted", "documentId": doc_id}
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=f"删除失败: {exc}")


@router.post("/{kb_id}/documents/{doc_id}/reindex")
async def reindex_document(
    kb_id: str,
    doc_id: str,
    session: AsyncSession = Depends(get_session),
):
    """从原始文件重新摄取（用于失败重试或 indexConfig 变更后刷新）。"""
    ingestor = DocumentIngestor(session)
    try:
        result = await ingestor.reindex_document(kb_id, doc_id)
        return result
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=f"重建索引失败: {exc}")


@router.post("/{kb_id}/search")
async def search_knowledge_base(
    kb_id: str,
    request: SearchRequest,
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    """检索测试入口：对单个 KB 执行检索，返回排序后的命中结果。"""
    retriever = Retriever(session)
    results = await retriever.retrieve(
        knowledge_base_ids=[kb_id],
        query=request.query,
        top_k=request.topK,
        threshold=request.threshold,
        rerank_enabled=request.rerankEnabled,
    )
    return {
        "knowledgeBaseId": kb_id,
        "query": request.query,
        "totalHits": len(results),
        "results": results,
    }


@router.post("/{kb_id}/evaluate")
async def evaluate_knowledge_base(
    kb_id: str,
    request: EvaluateRequest,
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    """
    检索效果评估：跑一组 test_cases，输出 hit_rate / mrr / ndcg / relevance 与详情。
    每条用例都会调用一次 retriever.retrieve；useLlmJudge=True 时再额外调 LLM 计算相关度。
    """
    if not request.testCases:
        raise HTTPException(status_code=400, detail="testCases 不能为空")

    # 校验 KB 是否存在
    kb_check = await session.execute(
        text('SELECT id FROM "KnowledgeBase" WHERE id = :id'),
        {"id": kb_id},
    )
    if not kb_check.first():
        raise HTTPException(status_code=404, detail=f"KnowledgeBase {kb_id} 不存在")

    retriever = Retriever(session)

    async def _retrieve_fn(query: str) -> list[dict[str, Any]]:
        return await retriever.retrieve(
            knowledge_base_ids=[kb_id],
            query=query,
            top_k=request.topK,
            threshold=request.threshold,
            rerank_enabled=request.rerankEnabled,
        )

    cases = [
        {
            "query": tc.query,
            "expected_chunks": tc.expected_chunks or [],
            "expected_answer": tc.expected_answer,
        }
        for tc in request.testCases
    ]
    report = await evaluate_test_cases(
        test_cases=cases,
        retrieve_fn=_retrieve_fn,
        use_llm_judge=request.useLlmJudge,
        ndcg_k=request.ndcgK,
    )
    report["knowledgeBaseId"] = kb_id
    return report


@router.post("/{kb_id}/cleanup")
async def cleanup_knowledge_base(
    kb_id: str,
    session: AsyncSession = Depends(get_session),
):
    """清空 KB 下所有 docs/chunks/向量集合，但保留 KnowledgeBase 自身。"""
    ingestor = DocumentIngestor(session)
    try:
        await ingestor.cleanup_knowledge_base(kb_id)
        return {"status": "cleaned", "knowledgeBaseId": kb_id}
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=f"清理失败: {exc}")


@router.get("/{kb_id}/stats")
async def get_kb_stats(
    kb_id: str,
    session: AsyncSession = Depends(get_session),
):
    """返回 KB 概览：文档数 / chunk 数 / 向量集合状态。"""
    kb_row = await session.execute(
        text('SELECT id, name, code, type, config FROM "KnowledgeBase" WHERE id = :id'),
        {"id": kb_id},
    )
    kb = kb_row.mappings().first()
    if not kb:
        raise HTTPException(status_code=404, detail=f"KnowledgeBase {kb_id} 不存在")

    doc_count_row = await session.execute(
        text('SELECT COUNT(*) AS cnt FROM "KnowledgeDocument" WHERE "knowledgeBaseId" = :id'),
        {"id": kb_id},
    )
    chunk_count_row = await session.execute(
        text('SELECT COUNT(*) AS cnt FROM "KnowledgeChunk" WHERE "knowledgeBaseId" = :id'),
        {"id": kb_id},
    )
    doc_count = doc_count_row.scalar() or 0
    chunk_count = chunk_count_row.scalar() or 0

    # 查询向量集合状态（容错：集合可能尚未创建）
    ingestor = DocumentIngestor(session)
    collection_info: dict[str, Any] | None = None
    try:
        info = await ingestor.store.get_collection_info(collection_name_for(kb_id))
        if info:
            collection_info = {
                "name": info.name,
                "count": info.count,
                "dimension": info.dimension,
            }
    except Exception as exc:  # noqa: BLE001
        print(f"[knowledge_api] get_collection_info failed: {exc}")

    return {
        "knowledgeBase": dict(kb),
        "documentCount": int(doc_count),
        "chunkCount": int(chunk_count),
        "vectorCollection": collection_info,
        "vectorStoreType": settings.vector_store_type,
    }
