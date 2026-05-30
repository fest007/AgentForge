/**
 * 单个 API Key：GET / PATCH / DELETE。
 * - PATCH 只允许修改元数据（name/scopes/workflowIds/domainCodes/rateLimit/enabled/expiresAt）
 * - 不允许通过 PATCH 修改 hashedKey；轮换走 /rotate
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const VALID_SCOPES = ["workflow:execute", "workflow:read", "*"];

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const key = await prisma.apiKey.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        prefix: true,
        scopes: true,
        workflowIds: true,
        domainCodes: true,
        rateLimit: true,
        enabled: true,
        expiresAt: true,
        lastUsedAt: true,
        createdBy: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    if (!key) {
      return NextResponse.json({ error: "API Key 不存在" }, { status: 404 });
    }
    return NextResponse.json(key);
  } catch (error) {
    console.error("Failed to fetch api key:", error);
    return NextResponse.json({ error: "获取失败" }, { status: 500 });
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
    if (Array.isArray(body.scopes)) {
      const invalid = body.scopes.filter((s: string) => !VALID_SCOPES.includes(s));
      if (invalid.length > 0) {
        return NextResponse.json(
          { error: `非法 scope: ${invalid.join(", ")}` },
          { status: 400 }
        );
      }
      data.scopes = body.scopes;
    }
    if (Array.isArray(body.workflowIds)) data.workflowIds = body.workflowIds;
    if (Array.isArray(body.domainCodes)) data.domainCodes = body.domainCodes;
    if (typeof body.rateLimit === "number") data.rateLimit = body.rateLimit;
    if (typeof body.enabled === "boolean") data.enabled = body.enabled;
    if (body.expiresAt !== undefined) {
      data.expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
    }

    const updated = await prisma.apiKey.update({
      where: { id },
      data,
      select: {
        id: true, name: true, prefix: true, scopes: true,
        workflowIds: true, domainCodes: true, rateLimit: true,
        enabled: true, expiresAt: true, lastUsedAt: true,
        createdBy: true, createdAt: true, updatedAt: true,
      },
    });
    return NextResponse.json(updated);
  } catch (error) {
    console.error("Failed to update api key:", error);
    return NextResponse.json({ error: "更新失败" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    // 先删调用日志（外键约束）
    await prisma.apiCallLog.deleteMany({ where: { apiKeyId: id } });
    await prisma.apiKey.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Failed to delete api key:", error);
    return NextResponse.json({ error: "删除失败" }, { status: 500 });
  }
}
