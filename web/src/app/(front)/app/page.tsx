"use client";

import Link from "next/link";
import { useTranslations } from "@/i18n";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

function statusVariant(status: string) {
  switch (status) {
    case "active":
      return "secondary" as const;
    case "beta":
      return "outline" as const;
    default:
      return "default" as const;
  }
}

export default function AppCenterPage() {
  const t = useTranslations();

  const applications = [
    {
      code: "travel",
      icon: "✈️",
      name: t("domains.travel.name"),
      description: t("domains.travel.description"),
      status: "active" as const,
      examplePrompt: t("domains.travel.examplePrompt"),
    },
    {
      code: "customer-service",
      icon: "🎧",
      name: t("domains.customerService.name"),
      description: t("domains.customerService.description"),
      status: "active" as const,
      examplePrompt: t("domains.customerService.examplePrompt"),
    },
    {
      code: "data-analysis",
      icon: "📊",
      name: t("domains.dataAnalysis.name"),
      description: t("domains.dataAnalysis.description"),
      status: "beta" as const,
      examplePrompt: t("domains.dataAnalysis.examplePrompt"),
    },
  ];

  const recentApps = applications.slice(0, 2);

  return (
    <div className="flex flex-col gap-8 p-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">
          {t("front.title")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("front.subtitle")}
        </p>
      </div>

      <section>
        <h2 className="mb-3 text-sm font-medium text-muted-foreground">
          {t("front.recent")}
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {recentApps.map((app) => (
            <Link key={app.code} href={`/app/${app.code}`}>
              <Card className="cursor-pointer transition-colors hover:bg-muted/30">
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <span className="text-lg">{app.icon}</span>
                    <CardTitle>{app.name}</CardTitle>
                    <Badge variant={statusVariant(app.status)}>
                      {t(`common.${app.status}`)}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="text-xs text-muted-foreground italic">
                    &ldquo;{app.examplePrompt}&rdquo;
                  </p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-medium text-muted-foreground">
          {t("front.allApps")}
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {applications.map((app) => (
            <Link key={app.code} href={`/app/${app.code}`}>
              <Card className="cursor-pointer transition-colors hover:bg-muted/30">
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <span className="text-lg">{app.icon}</span>
                    <CardTitle>{app.name}</CardTitle>
                    <Badge variant={statusVariant(app.status)}>
                      {t(`common.${app.status}`)}
                    </Badge>
                  </div>
                  <CardDescription>{app.description}</CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-xs text-muted-foreground italic">
                    &ldquo;{app.examplePrompt}&rdquo;
                  </p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
