/** Agent 同步执行接口 — 将请求代理转发到 Python Agent 服务，等待完整结果返回 */
import { NextResponse } from "next/server";

const AGENT_SERVICE_URL =
  process.env.AGENT_SERVICE_URL || "http://localhost:8000";

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const response = await fetch(`${AGENT_SERVICE_URL}/agent/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorText = await response.text();
      return NextResponse.json(
        { error: "Agent service error", detail: errorText },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error) {
    console.error("Failed to proxy agent run:", error);
    return NextResponse.json(
      { error: "Failed to connect to agent service" },
      { status: 502 }
    );
  }
}
