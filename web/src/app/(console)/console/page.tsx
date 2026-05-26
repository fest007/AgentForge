"use client";

import { useTranslations } from "@/i18n";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const recentRuns = [
  {
    id: "run-001",
    domain: "旅行助手",
    input: "帮我规划一个5天的东京双人游，预算3万以内",
    status: "success" as const,
    duration: "4.2s",
  },
  {
    id: "run-002",
    domain: "智能客服",
    input: "汇总有 SLA 违约风险的待处理工单",
    status: "success" as const,
    duration: "2.8s",
  },
  {
    id: "run-003",
    domain: "数据分析",
    input: "展示月度营收趋势并标记异常点",
    status: "failed" as const,
    duration: "6.1s",
  },
  {
    id: "run-004",
    domain: "旅行助手",
    input: "查找下个月从上海到东京最便宜的航班",
    status: "success" as const,
    duration: "3.5s",
  },
];

function statusVariant(status: string) {
  switch (status) {
    case "success":
      return "secondary" as const;
    case "failed":
      return "destructive" as const;
    case "pending":
      return "outline" as const;
    default:
      return "default" as const;
  }
}

const statusLabels: Record<string, string> = { success: "成功", failed: "失败", pending: "待处理" };

export default function ConsoleDashboardPage() {
  const t = useTranslations("console");

  const kpis = [
    { label: t("totalRuns"), value: "1,247", change: "+12%" },
    { label: t("successRate"), value: "96.8%", change: "+0.3%" },
    { label: t("avgDuration"), value: "3.8s", change: "-0.2s" },
    { label: t("pendingApprovals"), value: "3", change: "" },
  ];

  return (
    <div className="flex flex-col gap-6 p-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">
          {t("dashboard")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("subtitle")}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <Card key={kpi.label} size="sm">
            <CardHeader>
              <CardTitle className="text-xs font-medium text-muted-foreground">
                {kpi.label}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold tabular-nums">
                {kpi.value}
              </p>
              {kpi.change && (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {kpi.change}
                </p>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <section>
        <h2 className="mb-3 text-sm font-medium text-muted-foreground">
          {t("recentRuns")}
        </h2>
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>垂类</TableHead>
                  <TableHead className="min-w-[240px]">输入</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>耗时</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentRuns.map((run) => (
                  <TableRow key={run.id}>
                    <TableCell className="font-medium">{run.domain}</TableCell>
                    <TableCell className="max-w-[320px] truncate text-muted-foreground" title={run.input}>
                      {run.input}
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusVariant(run.status)}>
                        {statusLabels[run.status] || run.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="tabular-nums">{run.duration}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
