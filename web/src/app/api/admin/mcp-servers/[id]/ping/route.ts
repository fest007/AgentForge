/**
 * MCP 连通性测试：转发到 agent-service /mcp/servers/{id}/ping。
 */
import { NextRequest, NextResponse } from "next/server";

const AGENT_SERVICE_URL = process.env.AGENT_SERVICE_URL || "http://localhost:8000";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const res = await fetch(`${AGENT_SERVICE_URL}/mcp/servers/${id}/ping`, {
      method: "POST",
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (error) {
    console.error("Failed to ping MCP server:", error);
    return NextResponse.json({ error: "连通性测试失败" }, { status: 502 });
  }
}
