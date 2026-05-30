/**
 * 技能在线测试代理：转发到 agent-service /skills/execute。
 * Body: { skillCode, input }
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
    // 优先用 body.skillCode，其次回退到路由 id（前端可只传 input）
    const skillCode = body.skillCode || id;
    const res = await fetch(`${AGENT_SERVICE_URL}/skills/execute`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        skillCode,
        input: body.input ?? {},
      }),
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (error) {
    console.error("Failed to execute skill:", error);
    return NextResponse.json({ error: "执行失败" }, { status: 502 });
  }
}
