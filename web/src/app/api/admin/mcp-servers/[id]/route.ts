/**
 * 单个 MCP 服务：GET / PATCH / DELETE。
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const VALID_TRANSPORTS = ["stdio", "sse", "streamable-http"];

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const server = await prisma.mcpServer.findUnique({ where: { id } });
    if (!server) {
      return NextResponse.json({ error: "MCP 服务不存在" }, { status: 404 });
    }
    return NextResponse.json(server);
  } catch (error) {
    console.error("Failed to fetch MCP server:", error);
    return NextResponse.json({ error: "获取 MCP 服务失败" }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await request.json();

    const data: Record<string, unknown> = {};
    if (typeof body.name === "string") data.name = body.name;
    if (typeof body.description === "string") data.description = body.description;
    if (typeof body.transport === "string") {
      if (!VALID_TRANSPORTS.includes(body.transport)) {
        return NextResponse.json(
          { error: `transport 仅支持 ${VALID_TRANSPORTS.join(" | ")}` },
          { status: 400 }
        );
      }
      data.transport = body.transport;
    }
    if (body.config !== undefined) data.config = body.config;
    if (typeof body.enabled === "boolean") data.enabled = body.enabled;

    const server = await prisma.mcpServer.update({ where: { id }, data });
    return NextResponse.json(server);
  } catch (error) {
    console.error("Failed to update MCP server:", error);
    return NextResponse.json({ error: "更新 MCP 服务失败" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    await prisma.mcpServer.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Failed to delete MCP server:", error);
    return NextResponse.json({ error: "删除 MCP 服务失败" }, { status: 500 });
  }
}
