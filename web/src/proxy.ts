/**
 * Next.js 16 Proxy（原 middleware）：管理后台/管理 API 的鉴权入口。
 *
 * - /admin/*       浏览器访问：未登录 302 跳 /admin/login?next=...
 * - /api/admin/*   接口调用：未登录 401 JSON
 *
 * 例外（不需要登录就能访问）：
 *   - /admin/login            登录页本身
 *   - /api/admin/auth/*       登录/登出端点
 *
 * 注意（来自 Next.js 16 文档）：Proxy 是"乐观检查"，不要把它当作唯一的授权层。
 * Server Actions 不会作为独立路由命中 matcher，本仓库目前没有用 "use server"
 * 暴露写入操作，因此 matcher 即可覆盖。后续若引入 Server Actions，请在每个
 * action 内再调用 verifySession 做兜底。
 */
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { ADMIN_COOKIE_NAME, verifySession } from "@/lib/admin-auth";

const PUBLIC_PAGES = new Set<string>(["/admin/login"]);
const PUBLIC_API_PREFIXES = ["/api/admin/auth/"];

function isPublic(pathname: string): boolean {
  if (PUBLIC_PAGES.has(pathname)) return true;
  return PUBLIC_API_PREFIXES.some((p) => pathname.startsWith(p));
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (isPublic(pathname)) return NextResponse.next();

  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  try {
    await verifySession(token);
    return NextResponse.next();
  } catch {
    // API：返回 401 JSON，方便 fetch 调用方捕获
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "unauthorized", detail: "管理 API 需要先登录" },
        { status: 401 }
      );
    }
    // 页面：跳登录，并把目标地址塞进 next 参数以便登录后回跳
    const loginUrl = new URL("/admin/login", request.url);
    if (pathname !== "/admin") {
      loginUrl.searchParams.set("next", pathname + (search || ""));
    }
    return NextResponse.redirect(loginUrl);
  }
}

export const config = {
  // 注意同时列出 "/admin" 和 "/admin/:path*"，path-to-regexp 的 :path* 在某些
  // 版本里不会匹配 bare "/admin"，分开写最稳。
  matcher: ["/admin", "/admin/:path*", "/api/admin/:path*"],
};
