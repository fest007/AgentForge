import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ domainCode: string }> }
) {
  const { domainCode } = await params;
  const domain = await prisma.domain.findUnique({ where: { code: domainCode } });
  if (!domain) {
    return NextResponse.json({ error: "未找到" }, { status: 404 });
  }
  return NextResponse.json(domain);
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ domainCode: string }> }
) {
  const { domainCode } = await params;
  const body = await req.json();
  const { name, description, config, status } = body;

  const domain = await prisma.domain.update({
    where: { code: domainCode },
    data: {
      ...(name !== undefined && { name }),
      ...(description !== undefined && { description }),
      ...(config !== undefined && { config }),
      ...(status !== undefined && { status }),
    },
  });

  return NextResponse.json(domain);
}
