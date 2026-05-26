/** 工作流列表与创建接口 — GET 获取所有工作流，POST 创建新工作流 */
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const workflows = await prisma.workflowDefinition.findMany({
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(workflows);
  } catch (error) {
    console.error("Failed to fetch workflows:", error);
    return NextResponse.json(
      { error: "Failed to fetch workflows" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const workflow = await prisma.workflowDefinition.create({
      data: {
        name: body.name,
        code: body.code,
        domainCode: body.domainCode,
        type: body.type,
        version: body.version ?? 1,
        definition: body.definition ?? {},
        status: body.status ?? "draft",
        createdBy: body.createdBy ?? null,
      },
    });
    return NextResponse.json(workflow, { status: 201 });
  } catch (error) {
    console.error("Failed to create workflow:", error);
    return NextResponse.json(
      { error: "Failed to create workflow" },
      { status: 500 }
    );
  }
}
