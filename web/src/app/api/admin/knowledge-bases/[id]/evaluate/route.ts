/**
 * 知识库检索评估：转发到 agent-service /knowledge/{id}/evaluate。
 * 接受 testCases + topK + threshold + rerankEnabled + useLlmJudge + ndcgK，
 * 返回 hit_rate / mrr / ndcg / relevance_score 聚合指标 + 每条用例详情。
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
    const res = await fetch(`${AGENT_SERVICE_URL}/knowledge/${id}/evaluate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (error) {
    console.error("Failed to evaluate knowledge base:", error);
    return NextResponse.json({ error: "评估失败" }, { status: 502 });
  }
}
