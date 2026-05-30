/**
 * 调用 MCP 工具：转发到 agent-service /mcp/servers/{id}/call-tool。
 * Body: { toolName, arguments }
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
    const res = await fetch(`${AGENT_SERVICE_URL}/mcp/servers/${id}/call-tool`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        toolName: body.toolName,
        arguments: body.arguments ?? {},
      }),
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (error) {
    console.error("Failed to call MCP tool:", error);
    return NextResponse.json({ error: "工具调用失败" }, { status: 502 });
  }
}
