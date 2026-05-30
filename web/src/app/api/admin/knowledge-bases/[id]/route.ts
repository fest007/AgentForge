/**
 * 单个知识库的 BFF 路由：
 * - GET    返回 KnowledgeBase 详情（含 config）
 * - PATCH  更新基础字段或 config（合并而非替换）
 * - DELETE 先调 agent-service /knowledge/{id}/cleanup 清理向量与 chunk，再从 Prisma 删除 KB
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const AGENT_SERVICE_URL = process.env.AGENT_SERVICE_URL || "http://localhost:8000";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const kb = await prisma.knowledgeBase.findUnique({
      where: { id },
      include: { _count: { select: { documents: true } } },
    });
    if (!kb) {
      return NextResponse.json({ error: "知识库不存在" }, { status: 404 });
    }
    return NextResponse.json(kb);
  } catch (error) {
    console.error("Failed to fetch knowledge base:", error);
    return NextResponse.json({ error: "获取知识库失败" }, { status: 500 });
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
    if (typeof body.type === "string") data.type = body.type;
    if (typeof body.enabled === "boolean") data.enabled = body.enabled;

    // 显式列：ragStrategy / indexConfig / retrievalConfig / graphData
    if (typeof body.ragStrategy === "string") data.ragStrategy = body.ragStrategy;
    if (body.indexConfig && typeof body.indexConfig === "object") {
      data.indexConfig = body.indexConfig;
    }
    if (body.retrievalConfig && typeof body.retrievalConfig === "object") {
      data.retrievalConfig = body.retrievalConfig;
    }
    if (body.graphData !== undefined) data.graphData = body.graphData;

    // 兼容老路径：body.config 同时落到 config jsonb（合并而非整体替换）；
    // 如果其中携带 indexConfig / retrievalConfig 也同步到显式列，迁移期保持一致。
    if (body.config && typeof body.config === "object") {
      const existing = await prisma.knowledgeBase.findUnique({
        where: { id },
        select: { config: true },
      });
      const existingConfig = (existing?.config ?? {}) as Record<string, unknown>;
      const merged = { ...existingConfig, ...body.config };
      data.config = merged;
      const cfg = body.config as Record<string, unknown>;
      if (data.indexConfig === undefined && cfg.indexConfig && typeof cfg.indexConfig === "object") {
        data.indexConfig = cfg.indexConfig;
      }
      if (
        data.retrievalConfig === undefined &&
        cfg.retrievalConfig &&
        typeof cfg.retrievalConfig === "object"
      ) {
        data.retrievalConfig = cfg.retrievalConfig;
      }
      if (data.ragStrategy === undefined && typeof cfg.ragStrategy === "string") {
        data.ragStrategy = cfg.ragStrategy;
      }
    }

    const updated = await prisma.knowledgeBase.update({
      where: { id },
      data,
    });
    return NextResponse.json(updated);
  } catch (error) {
    console.error("Failed to update knowledge base:", error);
    return NextResponse.json({ error: "更新知识库失败" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    // 先清理向量库与 chunks（agent-service）
    try {
      await fetch(`${AGENT_SERVICE_URL}/knowledge/${id}/cleanup`, {
        method: "POST",
      });
    } catch (cleanupErr) {
      // 清理失败不阻塞 KB 删除，记录日志即可
      console.warn("Cleanup vectors before KB delete failed:", cleanupErr);
    }

    await prisma.knowledgeBase.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Failed to delete knowledge base:", error);
    return NextResponse.json({ error: "删除知识库失败" }, { status: 500 });
  }
}
