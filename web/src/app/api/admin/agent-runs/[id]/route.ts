import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const run = await prisma.agentRun.findUnique({
      where: { id },
      include: {
        domain: { select: { name: true, code: true } },
        toolCalls: { orderBy: { createdAt: "asc" } },
      },
    });
    if (!run) {
      return NextResponse.json({ error: "未找到该运行记录" }, { status: 404 });
    }
    return NextResponse.json(run);
  } catch (error) {
    console.error("Failed to fetch agent run:", error);
    return NextResponse.json({ error: "获取运行记录失败" }, { status: 500 });
  }
}
