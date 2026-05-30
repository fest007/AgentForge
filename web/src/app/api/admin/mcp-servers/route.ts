/**
 * MCP 服务列表 / 创建 BFF 路由。
 * - GET           列出所有 MCP 服务
 * - POST          创建新 MCP 服务
 *
 * 注：发现工具与连通性测试通过 [id]/discover、[id]/ping 单独转发到 agent-service。
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const VALID_TRANSPORTS = ["stdio", "sse", "streamable-http"];

export async function GET() {
  try {
    const servers = await prisma.mcpServer.findMany({
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(servers);
  } catch (error) {
    console.error("Failed to fetch MCP servers:", error);
    return NextResponse.json(
      { error: "获取 MCP 服务列表失败" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    if (!body.name || !body.code || !body.transport) {
      return NextResponse.json(
        { error: "name / code / transport 必填" },
        { status: 400 }
      );
    }
    if (!VALID_TRANSPORTS.includes(body.transport)) {
      return NextResponse.json(
        { error: `transport 仅支持 ${VALID_TRANSPORTS.join(" | ")}` },
        { status: 400 }
      );
    }
    const server = await prisma.mcpServer.create({
      data: {
        name: body.name,
        code: body.code,
        description: body.description ?? null,
        transport: body.transport,
        config: body.config ?? {},
        enabled: body.enabled ?? true,
        status: "disconnected",
      },
    });
    return NextResponse.json(server, { status: 201 });
  } catch (error) {
    console.error("Failed to create MCP server:", error);
    const message = error instanceof Error ? error.message : "创建 MCP 服务失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
