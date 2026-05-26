import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const domains = await prisma.domain.findMany({
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(domains);
  } catch (error) {
    console.error("Failed to fetch domains:", error);
    return NextResponse.json(
      { error: "Failed to fetch domains" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const domain = await prisma.domain.create({
      data: {
        name: body.name,
        code: body.code,
        description: body.description ?? null,
        icon: body.icon ?? null,
        status: body.status ?? "draft",
        config: body.config ?? {},
        version: 1,
      },
    });
    return NextResponse.json(domain, { status: 201 });
  } catch (error) {
    console.error("Failed to create domain:", error);
    return NextResponse.json(
      { error: "Failed to create domain" },
      { status: 500 }
    );
  }
}
