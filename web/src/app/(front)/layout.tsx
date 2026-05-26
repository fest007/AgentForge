"use client";

import Link from "next/link";
import { useTranslations } from "@/i18n";
import { LocaleSwitcher } from "@/components/locale-switcher";

export default function FrontLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const t = useTranslations();

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <header className="h-14 border-b border-zinc-200 bg-white px-6 flex items-center justify-between">
        <Link href="/app" className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center">
            <svg
              className="w-4 h-4 text-white"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M13 10V3L4 14h7v7l9-11h-7z"
              />
            </svg>
          </div>
          <span className="text-sm font-semibold text-zinc-900">
            {t("common.appName")}
          </span>
        </Link>
        <div className="flex items-center gap-4">
          <LocaleSwitcher />
        </div>
      </header>
      <main className="flex-1">{children}</main>
    </div>
  );
}
