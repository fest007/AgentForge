import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ domainCode: string }> }
) {
  try {
    const { domainCode } = await params;

    const domain = await prisma.domain.findUnique({
      where: { code: domainCode },
    });

    if (!domain) {
      return NextResponse.json(
        { error: "Domain not found" },
        { status: 404 }
      );
    }

    return NextResponse.json(domain.config);
  } catch (error) {
    console.error("Failed to fetch domain config:", error);
    return NextResponse.json(
      { error: "Failed to fetch domain config" },
      { status: 500 }
    );
  }
}
