/**
 * 单个文档的删除路由，转发到 agent-service。
 * 删除时会同步清理 KnowledgeChunk、向量库记录与原始文件。
 */
import { NextRequest, NextResponse } from "next/server";

const AGENT_SERVICE_URL = process.env.AGENT_SERVICE_URL || "http://localhost:8000";

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; docId: string }> }
) {
  try {
    const { id, docId } = await params;
    const res = await fetch(
      `${AGENT_SERVICE_URL}/knowledge/${id}/documents/${docId}`,
      { method: "DELETE" }
    );
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (error) {
    console.error("Failed to delete document:", error);
    return NextResponse.json({ error: "删除文档失败" }, { status: 502 });
  }
}
