import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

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

    const [runs, total] = await Promise.all([
      prisma.agentRun.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: offset,
        include: { domain: { select: { name: true, code: true } } },
      }),
      prisma.agentRun.count({ where }),
    ]);

    return NextResponse.json({ data: runs, total, limit, offset });
  } catch (error) {
    console.error("Failed to fetch agent runs:", error);
    return NextResponse.json(
      { error: "Failed to fetch agent runs" },
      { status: 500 }
    );
  }
}
