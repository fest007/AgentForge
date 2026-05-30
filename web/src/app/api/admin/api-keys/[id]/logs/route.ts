/**
 * 单个 API Key 的调用日志查询。
 * GET ?limit=&offset=  返回近期 ApiCallLog（默认 50 条）
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const limit = Math.min(parseInt(searchParams.get("limit") || "50", 10) || 50, 500);
    const offset = parseInt(searchParams.get("offset") || "0", 10) || 0;

    const [logs, total] = await Promise.all([
      prisma.apiCallLog.findMany({
        where: { apiKeyId: id },
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: offset,
      }),
      prisma.apiCallLog.count({ where: { apiKeyId: id } }),
    ]);

    return NextResponse.json({ items: logs, total, limit, offset });
  } catch (error) {
    console.error("Failed to fetch api call logs:", error);
    return NextResponse.json({ error: "获取日志失败" }, { status: 500 });
  }
}
