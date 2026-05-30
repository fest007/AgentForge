/**
 * API Key 管理 BFF — GET 列出 / POST 创建
 * - POST 创建时生成 plain key（仅返回一次），SHA-256 后存 hashedKey
 * - prefix 取 plain key 前 12 位用于 UI 展示
 */
import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";

const VALID_SCOPES = ["workflow:execute", "workflow:read", "*"];

function generateApiKey(): string {
  // 32 字节 -> 64 十六进制字符；前缀 af_
  return `af_${randomBytes(24).toString("hex")}`;
}

function hashKey(plain: string): string {
  return createHash("sha256").update(plain).digest("hex");
}

export async function GET() {
  try {
    const keys = await prisma.apiKey.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        prefix: true,
        scopes: true,
        workflowIds: true,
        domainCodes: true,
        rateLimit: true,
        enabled: true,
        expiresAt: true,
        lastUsedAt: true,
        createdBy: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    return NextResponse.json(keys);
  } catch (error) {
    console.error("Failed to fetch api keys:", error);
    return NextResponse.json({ error: "获取 API Key 列表失败" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    if (!body.name) {
      return NextResponse.json({ error: "name 必填" }, { status: 400 });
    }

    const scopes: string[] = Array.isArray(body.scopes) ? body.scopes : ["workflow:execute"];
    const invalid = scopes.filter((s) => !VALID_SCOPES.includes(s));
    if (invalid.length > 0) {
      return NextResponse.json(
        { error: `非法 scope: ${invalid.join(", ")}（合法：${VALID_SCOPES.join(", ")}）` },
        { status: 400 }
      );
    }

    const plain = generateApiKey();
    const hashed = hashKey(plain);
    const prefix = plain.slice(0, 12);

    const created = await prisma.apiKey.create({
      data: {
        name: body.name,
        prefix,
        hashedKey: hashed,
        scopes,
        workflowIds: Array.isArray(body.workflowIds) ? body.workflowIds : [],
        domainCodes: Array.isArray(body.domainCodes) ? body.domainCodes : [],
        rateLimit: typeof body.rateLimit === "number" ? body.rateLimit : 100,
        enabled: body.enabled ?? true,
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
        createdBy: body.createdBy ?? null,
      },
    });

    // 仅在创建响应中返回明文 key
    return NextResponse.json(
      {
        ...created,
        hashedKey: undefined,
        plainKey: plain,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Failed to create api key:", error);
    const message = error instanceof Error ? error.message : "创建 API Key 失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
