/**
 * 知识库检索测试：转发到 agent-service /knowledge/{id}/search。
 * 用于在管理后台直接验证当前 indexConfig/retrievalConfig 的检索效果。
 */
import { NextRequest, NextResponse } from "next/server";

const AGENT_SERVICE_URL = process.env.AGENT_SERVICE_URL || "http://localhost:8000";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await request.json();
    const res = await fetch(`${AGENT_SERVICE_URL}/knowledge/${id}/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (error) {
    console.error("Failed to search knowledge base:", error);
    return NextResponse.json({ error: "检索失败" }, { status: 502 });
  }
}
