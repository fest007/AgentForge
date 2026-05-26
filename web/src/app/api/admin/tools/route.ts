import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get("category");

    const where = category ? { category } : {};
    const tools = await prisma.tool.findMany({
      where,
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(tools);
  } catch (error) {
    console.error("Failed to fetch tools:", error);
    return NextResponse.json(
      { error: "Failed to fetch tools" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const tool = await prisma.tool.create({
      data: {
        name: body.name,
        code: body.code,
        description: body.description ?? null,
        type: body.type,
        category: body.category ?? "business",
        inputSchema: body.inputSchema ?? {},
        outputSchema: body.outputSchema ?? null,
        config: body.config ?? {},
        riskLevel: body.riskLevel ?? "low",
        requireApproval: body.requireApproval ?? false,
      },
    });
    return NextResponse.json(tool, { status: 201 });
  } catch (error) {
    console.error("Failed to create tool:", error);
    return NextResponse.json(
      { error: "Failed to create tool" },
      { status: 500 }
    );
  }
}
