/**
 * Skill 列表 / 创建 BFF 路由。
 * - GET  ?category=&type=  列出所有技能（可按分类、类型过滤）
 * - POST                    创建新技能
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get("category");
    const type = searchParams.get("type");

    const where: Record<string, unknown> = {};
    if (category) where.category = category;
    if (type) where.type = type;

    const skills = await prisma.skill.findMany({
      where,
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(skills);
  } catch (error) {
    console.error("Failed to fetch skills:", error);
    return NextResponse.json(
      { error: "获取技能列表失败" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    if (!body.name || !body.code || !body.type) {
      return NextResponse.json(
        { error: "name / code / type 必填" },
        { status: 400 }
      );
    }
    if (!["prompt", "chain", "workflow"].includes(body.type)) {
      return NextResponse.json(
        { error: "type 仅支持 prompt | chain | workflow" },
        { status: 400 }
      );
    }
    const skill = await prisma.skill.create({
      data: {
        name: body.name,
        code: body.code,
        description: body.description ?? null,
        category: body.category ?? "general",
        type: body.type,
        definition: body.definition ?? {},
        inputSchema: body.inputSchema ?? null,
        outputSchema: body.outputSchema ?? null,
        config: body.config ?? null,
        enabled: body.enabled ?? true,
      },
    });
    return NextResponse.json(skill, { status: 201 });
  } catch (error) {
    console.error("Failed to create skill:", error);
    const message = error instanceof Error ? error.message : "创建技能失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
