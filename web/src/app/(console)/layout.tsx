"use client";

import { Sidebar } from "@/components/layout/sidebar";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { useTranslations } from "@/i18n";

const dashboardIcon = (
  <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z" />
  </svg>
);

export default function ConsoleLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const t = useTranslations("console");

  const consoleNav = [
    { label: t("dashboard"), href: "/console", icon: dashboardIcon },
  ];

  return (
    <div className="h-screen flex">
      <Sidebar
        items={consoleNav}
        title={t("title")}
        subtitle={t("subtitle")}
        accentColor="bg-emerald-500"
        footer={<LocaleSwitcher />}
      />
      <main className="flex-1 overflow-auto bg-zinc-50">{children}</main>
    </div>
  );
}
