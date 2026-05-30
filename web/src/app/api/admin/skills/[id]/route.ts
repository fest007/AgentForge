/**
 * 单个技能：GET / PATCH / DELETE。
 * 内置技能（builtIn=true）禁止删除，仅可禁用。
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const skill = await prisma.skill.findUnique({ where: { id } });
    if (!skill) {
      return NextResponse.json({ error: "技能不存在" }, { status: 404 });
    }
    return NextResponse.json(skill);
  } catch (error) {
    console.error("Failed to fetch skill:", error);
    return NextResponse.json({ error: "获取技能失败" }, { status: 500 });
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
    if (typeof body.category === "string") data.category = body.category;
    if (typeof body.type === "string") {
      if (!["prompt", "chain", "workflow"].includes(body.type)) {
        return NextResponse.json(
          { error: "type 仅支持 prompt | chain | workflow" },
          { status: 400 }
        );
      }
      data.type = body.type;
    }
    if (body.definition !== undefined) data.definition = body.definition;
    if (body.inputSchema !== undefined) data.inputSchema = body.inputSchema;
    if (body.outputSchema !== undefined) data.outputSchema = body.outputSchema;
    if (body.config !== undefined) data.config = body.config;
    if (typeof body.enabled === "boolean") data.enabled = body.enabled;

    const skill = await prisma.skill.update({
      where: { id },
      data,
    });
    return NextResponse.json(skill);
  } catch (error) {
    console.error("Failed to update skill:", error);
    return NextResponse.json({ error: "更新技能失败" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const skill = await prisma.skill.findUnique({ where: { id } });
    if (!skill) {
      return NextResponse.json({ error: "技能不存在" }, { status: 404 });
    }
    if (skill.builtIn) {
      return NextResponse.json(
        { error: "内置技能禁止删除，请改为禁用" },
        { status: 400 }
      );
    }
    await prisma.skill.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Failed to delete skill:", error);
    return NextResponse.json({ error: "删除技能失败" }, { status: 500 });
  }
}
