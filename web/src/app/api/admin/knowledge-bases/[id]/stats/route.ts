/**
 * 知识库概览：转发到 agent-service /knowledge/{id}/stats。
 * 返回文档/chunk 数量、向量集合状态、当前向量库类型，用于详情面板展示。
 */
import { NextRequest, NextResponse } from "next/server";

const AGENT_SERVICE_URL = process.env.AGENT_SERVICE_URL || "http://localhost:8000";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const res = await fetch(`${AGENT_SERVICE_URL}/knowledge/${id}/stats`);
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (error) {
    console.error("Failed to fetch KB stats:", error);
    return NextResponse.json({ error: "获取概览失败" }, { status: 502 });
  }
}
