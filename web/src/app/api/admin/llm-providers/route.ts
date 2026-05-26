import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const providers = await prisma.llmProvider.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      code: true,
      baseUrl: true,
      model: true,
      enabled: true,
      isDefault: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  return NextResponse.json(providers);
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { name, code, apiKey, baseUrl, model, isDefault } = body;

  if (isDefault) {
    await prisma.llmProvider.updateMany({
      where: { isDefault: true },
      data: { isDefault: false },
    });
  }

  const provider = await prisma.llmProvider.create({
    data: { name, code, apiKey, baseUrl, model: model || "gpt-4o", isDefault: isDefault || false },
  });

  return NextResponse.json(provider, { status: 201 });
}

export async function PUT(req: NextRequest) {
  const body = await req.json();
  const { id, name, apiKey, baseUrl, model, enabled, isDefault } = body;

  if (isDefault) {
    await prisma.llmProvider.updateMany({
      where: { isDefault: true, id: { not: id } },
      data: { isDefault: false },
    });
  }

  const provider = await prisma.llmProvider.update({
    where: { id },
    data: {
      ...(name !== undefined && { name }),
      ...(apiKey && { apiKey }),
      ...(baseUrl !== undefined && { baseUrl }),
      ...(model !== undefined && { model }),
      ...(enabled !== undefined && { enabled }),
      ...(isDefault !== undefined && { isDefault }),
    },
  });

  return NextResponse.json(provider);
}

export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  await prisma.llmProvider.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
