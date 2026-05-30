import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { buildTraceUrl } from "@/lib/trace-link";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const domainId = searchParams.get("domainId");
    const status = searchParams.get("status");
    const limit = parseInt(searchParams.get("limit") ?? "20", 10);
    const offset = parseInt(searchParams.get("offset") ?? "0", 10);

    const where: Record<string, unknown> = {};
    if (domainId) where.domainId = domainId;
    if (status) where.status = status;

    const [rows, total] = await Promise.all([
      prisma.agentRun.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: offset,
        include: { domain: { select: { name: true, code: true } } },
      }),
      prisma.agentRun.count({ where }),
    ]);

    // 把 LangSmith trace URL 直接组装在 BFF 返回里，前端无需 N+1 查询
    const data = rows.map((r) => ({
      ...r,
      traceUrl: buildTraceUrl(r.traceProvider, r.traceRunId),
    }));

    return NextResponse.json({ data, total, limit, offset });
  } catch (error) {
    console.error("Failed to fetch agent runs:", error);
    return NextResponse.json(
      { error: "Failed to fetch agent runs" },
      { status: 500 }
    );
  }
}
