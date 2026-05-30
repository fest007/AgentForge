"use client";

/** 侧边栏底部退出按钮；调登出接口后整页跳登录页。 */
export function LogoutButton() {
  async function handleLogout() {
    try {
      await fetch("/api/admin/auth/logout", { method: "POST" });
    } finally {
      window.location.href = "/admin/login";
    }
  }
  return (
    <button
      onClick={handleLogout}
      className="w-full px-3 py-1.5 text-xs text-zinc-300 hover:text-white hover:bg-zinc-800 rounded transition-colors text-left"
    >
      退出登录
    </button>
  );
}
