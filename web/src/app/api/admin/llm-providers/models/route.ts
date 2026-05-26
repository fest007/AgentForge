import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  const { baseUrl, apiKey } = await req.json();

  if (!baseUrl || !apiKey) {
    return NextResponse.json(
      { error: "baseUrl 和 apiKey 不能为空" },
      { status: 400 }
    );
  }

  try {
    const url = `${baseUrl.replace(/\/$/, "")}/models`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      const text = await res.text();
      return NextResponse.json(
        { error: `请求失败 (${res.status}): ${text.slice(0, 200)}` },
        { status: 400 }
      );
    }

    const data = await res.json();
    const models: string[] = (data.data || [])
      .map((m: { id?: string }) => m.id)
      .filter(Boolean)
      .sort();

    return NextResponse.json({ models });
  } catch (err) {
    const message = err instanceof Error ? err.message : "获取模型列表失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
