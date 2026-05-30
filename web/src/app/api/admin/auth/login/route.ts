/**
 * 管理后台登录：POST { password } → Set-Cookie 签名 session
 * - 401 密码错误
 * - 500 服务端 ADMIN_PASSWORD/ADMIN_SESSION_SECRET 未配置
 */
import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  signSession,
  verifyPassword,
} from "@/lib/admin-auth";

export async function POST(request: Request) {
  let body: { password?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }
  const password = (body?.password ?? "").trim();
  if (!password) {
    return NextResponse.json({ error: "请输入密码" }, { status: 400 });
  }

  let ok: boolean;
  let session: { value: string; maxAge: number };
  try {
    ok = await verifyPassword(password);
    if (!ok) {
      return NextResponse.json({ error: "密码错误" }, { status: 401 });
    }
    session = await signSession();
  } catch (err) {
    console.error("admin login config error:", err);
    return NextResponse.json(
      {
        error:
          "服务端鉴权配置缺失：请检查 ADMIN_PASSWORD 与 ADMIN_SESSION_SECRET",
      },
      { status: 500 }
    );
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set({
    name: ADMIN_COOKIE_NAME,
    value: session.value,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: session.maxAge,
  });
  return res;
}
