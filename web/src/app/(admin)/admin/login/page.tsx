"use client";

/**
 * 管理后台登录页 — 单密码登录。
 * 登录成功后整页跳 next（默认 /admin），让 cookie 在所有路由立刻生效。
 */
import { useState } from "react";

export default function AdminLoginPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || `登录失败（${res.status}）`);
        return;
      }
      // 防开放重定向：用 URL 解析，只允许同源 /admin/* 路径
      const nextRaw =
        new URLSearchParams(window.location.search).get("next") || "/admin";
      let target = "/admin";
      try {
        const u = new URL(nextRaw, window.location.origin);
        if (
          u.origin === window.location.origin &&
          (u.pathname === "/admin" || u.pathname.startsWith("/admin/"))
        ) {
          target = u.pathname + u.search + u.hash;
        }
      } catch {
        // 解析失败保持默认 /admin
      }
      window.location.href = target;
    } catch (err) {
      setError(err instanceof Error ? err.message : "网络错误");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-50 px-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm bg-white border border-zinc-200 rounded-lg shadow-sm p-6 space-y-4"
      >
        <div>
          <h1 className="text-lg font-semibold text-zinc-900">
            AgentForge 管理后台
          </h1>
          <p className="text-sm text-zinc-500 mt-1">请输入访问密码继续</p>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="pw" className="text-xs text-zinc-700">
            访问密码
          </label>
          <input
            id="pw"
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-zinc-300 rounded focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500 text-zinc-900"
          />
        </div>
        {error && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
            {error}
          </div>
        )}
        <button
          type="submit"
          disabled={loading || !password}
          className="w-full px-3 py-2 text-sm font-medium bg-orange-500 text-white rounded hover:bg-orange-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {loading ? "登录中…" : "登录"}
        </button>
        <p className="text-[11px] text-zinc-500 leading-relaxed">
          密码由部署方在{" "}
          <code className="bg-zinc-100 px-1 rounded">ADMIN_PASSWORD</code>{" "}
          配置；丢失后改环境变量重启即可。
        </p>
      </form>
    </div>
  );
}
