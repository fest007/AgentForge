/**
 * 文档重建索引：从原始文件重新解析、切分、向量化。
 * 用于失败重试，或在 indexConfig 变更后刷新现有文档。
 */
import { NextRequest, NextResponse } from "next/server";

const AGENT_SERVICE_URL = process.env.AGENT_SERVICE_URL || "http://localhost:8000";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; docId: string }> }
) {
  try {
    const { id, docId } = await params;
    const res = await fetch(
      `${AGENT_SERVICE_URL}/knowledge/${id}/documents/${docId}/reindex`,
      { method: "POST" }
    );
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (error) {
    console.error("Failed to reindex document:", error);
    return NextResponse.json({ error: "重建索引失败" }, { status: 502 });
  }
}
