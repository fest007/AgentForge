/**
 * 轮换 API Key — 生成新的 plain key，覆盖 hashedKey/prefix。
 * 旧 key 立即失效。响应中仅返回一次 plainKey。
 */
import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";

function generateApiKey(): string {
  return `af_${randomBytes(24).toString("hex")}`;
}

function hashKey(plain: string): string {
  return createHash("sha256").update(plain).digest("hex");
}

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const existing = await prisma.apiKey.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "API Key 不存在" }, { status: 404 });
    }

    const plain = generateApiKey();
    const updated = await prisma.apiKey.update({
      where: { id },
      data: {
        hashedKey: hashKey(plain),
        prefix: plain.slice(0, 12),
      },
      select: {
        id: true, name: true, prefix: true, scopes: true,
        workflowIds: true, domainCodes: true, rateLimit: true,
        enabled: true, expiresAt: true, createdAt: true, updatedAt: true,
      },
    });

    return NextResponse.json({ ...updated, plainKey: plain });
  } catch (error) {
    console.error("Failed to rotate api key:", error);
    return NextResponse.json({ error: "轮换失败" }, { status: 500 });
  }
}
