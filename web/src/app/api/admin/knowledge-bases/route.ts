import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const knowledgeBases = await prisma.knowledgeBase.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        _count: {
          select: { documents: true },
        },
      },
    });
    return NextResponse.json(knowledgeBases);
  } catch (error) {
    console.error("Failed to fetch knowledge bases:", error);
    return NextResponse.json(
      { error: "Failed to fetch knowledge bases" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const knowledgeBase = await prisma.knowledgeBase.create({
      data: {
        name: body.name,
        code: body.code,
        description: body.description ?? null,
        type: body.type,
        config: body.config ?? {},
      },
    });
    return NextResponse.json(knowledgeBase, { status: 201 });
  } catch (error) {
    console.error("Failed to create knowledge base:", error);
    return NextResponse.json(
      { error: "Failed to create knowledge base" },
      { status: 500 }
    );
  }
}
