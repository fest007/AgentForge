/**
 * 知识库文档列表与上传：
 * - GET  转发到 agent-service /knowledge/{id}/documents，返回文档列表（含 chunk 数）
 * - POST 接收 multipart/form-data（file、title?），转发到 agent-service 完成解析+切分+向量化
 */
import { NextRequest, NextResponse } from "next/server";

const AGENT_SERVICE_URL = process.env.AGENT_SERVICE_URL || "http://localhost:8000";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const res = await fetch(`${AGENT_SERVICE_URL}/knowledge/${id}/documents`);
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (error) {
    console.error("Failed to list documents:", error);
    return NextResponse.json({ error: "无法获取文档列表" }, { status: 502 });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const incoming = await request.formData();

    // 重组 FormData 以保证字段名/顺序与 agent-service 端期望一致
    const file = incoming.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "缺少 file 字段" }, { status: 400 });
    }
    const title = incoming.get("title");

    const forward = new FormData();
    forward.append("file", file, file.name);
    if (typeof title === "string" && title.trim()) {
      forward.append("title", title);
    }

    const res = await fetch(`${AGENT_SERVICE_URL}/knowledge/${id}/documents`, {
      method: "POST",
      body: forward,
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (error) {
    console.error("Failed to upload document:", error);
    return NextResponse.json({ error: "上传文档失败" }, { status: 502 });
  }
}
