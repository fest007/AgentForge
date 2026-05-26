"use client";

import Link from "next/link";
import { useTranslations } from "@/i18n";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";

export default function AdminDashboardPage() {
  const t = useTranslations("admin");

  const stats = [
    { label: t("nav.domains"), count: 3, href: "/admin/domains" },
    { label: t("nav.prompts"), count: 8, href: "/admin/prompts" },
    { label: t("nav.tools"), count: 12, href: "/admin/tools" },
    { label: t("nav.workflows"), count: 5, href: "/admin/workflows" },
  ];

  const sections = [
    { label: t("nav.domains"), href: "/admin/domains", description: t("domains.title") },
    { label: t("nav.prompts"), href: "/admin/prompts", description: t("prompts.title") },
    { label: t("nav.tools"), href: "/admin/tools", description: t("tools.title") },
    { label: t("nav.knowledgeBases"), href: "/admin/knowledge-bases", description: t("knowledgeBases.title") },
    { label: t("nav.workflows"), href: "/admin/workflows", description: t("workflows.title") },
    { label: t("nav.llmProviders"), href: "/admin/llm-providers", description: t("llmProviders.title") },
    { label: t("nav.approvals"), href: "/admin/approvals", description: t("approvals.title") },
    { label: t("nav.agentRuns"), href: "/admin/agent-runs", description: t("agentRuns.title") },
  ];

  return (
    <div className="p-6 space-y-6">
      <h1 className="text-xl font-semibold text-foreground">{t("title")}</h1>

      <div className="grid grid-cols-4 gap-4">
        {stats.map((stat) => (
          <Link key={stat.href} href={stat.href}>
            <Card className="hover:ring-2 hover:ring-primary/20 transition-all cursor-pointer">
              <CardHeader>
                <CardTitle className="text-sm text-muted-foreground font-medium">
                  {stat.label}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold text-foreground">{stat.count}</p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-4">
        {sections.map((section) => (
          <Link key={section.href} href={section.href}>
            <Card className="hover:ring-2 hover:ring-primary/20 transition-all cursor-pointer">
              <CardHeader>
                <CardTitle>{section.label}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-muted-foreground">{section.description}</p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
