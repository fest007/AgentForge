/** Agent 流式执行接口 — 将请求代理转发到 Python Agent 服务，以 SSE 流式返回执行过程 */
import { NextResponse } from "next/server";

const AGENT_SERVICE_URL =
  process.env.AGENT_SERVICE_URL || "http://localhost:8000";

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const response = await fetch(`${AGENT_SERVICE_URL}/agent/run/stream`, {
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

    if (!response.body) {
      return NextResponse.json(
        { error: "No stream body from agent service" },
        { status: 502 }
      );
    }

    const stream = response.body;

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    console.error("Failed to proxy agent stream:", error);
    return NextResponse.json(
      { error: "Failed to connect to agent service" },
      { status: 502 }
    );
  }
}
