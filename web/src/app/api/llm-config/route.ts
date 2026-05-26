import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const provider = await prisma.llmProvider.findFirst({
    where: { enabled: true, isDefault: true },
  });

  if (!provider) {
    const fallback = await prisma.llmProvider.findFirst({
      where: { enabled: true },
      orderBy: { createdAt: "asc" },
    });

    if (!fallback) {
      return NextResponse.json(
        { apiKey: process.env.OPENAI_API_KEY || "", baseUrl: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1", model: "gpt-4o" }
      );
    }

    return NextResponse.json({ apiKey: fallback.apiKey, baseUrl: fallback.baseUrl, model: fallback.model });
  }

  return NextResponse.json({ apiKey: provider.apiKey, baseUrl: provider.baseUrl, model: provider.model });
}
