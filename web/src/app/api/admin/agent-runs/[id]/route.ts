import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { buildTraceUrl } from "@/lib/trace-link";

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
    // BFF 一次性算好 trace 跳转链接，前端无需知道 LANGSMITH_ORG_ID 等服务端配置
    return NextResponse.json({
      ...run,
      traceUrl: buildTraceUrl(run.traceProvider, run.traceRunId),
    });
  } catch (error) {
    console.error("Failed to fetch agent run:", error);
    return NextResponse.json({ error: "获取运行记录失败" }, { status: 500 });
  }
}
