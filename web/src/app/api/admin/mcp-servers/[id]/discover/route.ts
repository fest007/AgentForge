/**
 * MCP 工具发现：转发到 agent-service /mcp/servers/{id}/discover。
 * 服务端会真正连一次 MCP 服务，把 tools/resources/prompts 写回 DB 并返回。
 */
import { NextRequest, NextResponse } from "next/server";

const AGENT_SERVICE_URL = process.env.AGENT_SERVICE_URL || "http://localhost:8000";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const res = await fetch(`${AGENT_SERVICE_URL}/mcp/servers/${id}/discover`, {
      method: "POST",
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (error) {
    console.error("Failed to discover MCP server:", error);
    return NextResponse.json({ error: "发现失败" }, { status: 502 });
  }
}
