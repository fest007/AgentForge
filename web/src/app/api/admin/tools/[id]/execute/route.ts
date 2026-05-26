import { NextRequest, NextResponse } from "next/server";

const AGENT_SERVICE_URL = process.env.AGENT_SERVICE_URL || "http://localhost:8000";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await request.json();

    const { prisma } = await import("@/lib/prisma");
    const tool = await prisma.tool.findUnique({ where: { id } });
    if (!tool) {
      return NextResponse.json({ error: "Tool not found" }, { status: 404 });
    }

    const res = await fetch(`${AGENT_SERVICE_URL}/tools/execute`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ toolCode: tool.code, input: body.input || {} }),
    });

    const result = await res.json();
    return NextResponse.json(result);
  } catch (error) {
    console.error("Failed to execute tool:", error);
    return NextResponse.json(
      { error: "Failed to execute tool", detail: String(error) },
      { status: 500 }
    );
  }
}
