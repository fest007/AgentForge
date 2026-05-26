"use client"

import { useParams } from "next/navigation"
import { useTranslations } from "@/i18n"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

const domainMeta: Record<
  string,
  { nameKey: string; icon: string; metrics: { label: string; value: string }[] }
> = {
  travel: {
    nameKey: "domains.travel.name",
    icon: "✈️",
    metrics: [
      { label: "总预订量", value: "342" },
      { label: "平均响应时间", value: "3.8s" },
      { label: "用户满意度", value: "4.6/5" },
    ],
  },
  "customer-service": {
    nameKey: "domains.customerService.name",
    icon: "🎧",
    metrics: [
      { label: "已解决工单", value: "891" },
      { label: "平均解决时间", value: "2.1s" },
      { label: "升级率", value: "4.2%" },
    ],
  },
  "data-analysis": {
    nameKey: "domains.dataAnalysis.name",
    icon: "📊",
    metrics: [
      { label: "已生成报告", value: "156" },
      { label: "平均查询时间", value: "5.4s" },
      { label: "数据源数量", value: "12" },
    ],
  },
}

const mockRuns = [
  { id: "r-1", input: "查找下周旧金山到东京的航班", status: "success" as const, duration: "3.2s", steps: 4, time: "5 分钟前" },
  { id: "r-2", input: "预订涩谷附近的酒店 3 晚", status: "success" as const, duration: "4.1s", steps: 5, time: "12 分钟前" },
  { id: "r-3", input: "比较成田机场的租车选项", status: "failed" as const, duration: "6.8s", steps: 3, time: "18 分钟前" },
  { id: "r-4", input: "创建 5 天东京行程完整计划", status: "success" as const, duration: "8.2s", steps: 9, time: "25 分钟前" },
  { id: "r-5", input: "查找酒店附近的素食餐厅", status: "success" as const, duration: "2.9s", steps: 3, time: "32 分钟前" },
]

const statusLabels: Record<string, string> = { success: "成功", failed: "失败", pending: "等待中" }

function statusVariant(status: string) {
  switch (status) {
    case "success":
      return "secondary" as const
    case "failed":
      return "destructive" as const
    default:
      return "outline" as const
  }
}

export default function DomainWorkspacePage() {
  const params = useParams<{ domainCode: string }>()
  const domainCode = params.domainCode
  const t = useTranslations()
  const metaConfig = domainMeta[domainCode]

  const name = metaConfig ? t(metaConfig.nameKey) : domainCode
  const icon = metaConfig?.icon ?? "🤖"
  const metrics = metaConfig?.metrics ?? [
    { label: "总运行次数", value: "—" },
    { label: "平均耗时", value: "—" },
    { label: "成功率", value: "—" },
  ]

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex items-center gap-3">
        <span className="text-2xl">{icon}</span>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{name}</h1>
          <p className="text-sm text-muted-foreground">
            {t("console.domainWorkspace")}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {metrics.map((metric) => (
          <Card key={metric.label} size="sm">
            <CardHeader>
              <CardTitle className="text-xs font-medium text-muted-foreground">
                {metric.label}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold tabular-nums">{metric.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <section>
        <h2 className="mb-3 text-sm font-medium text-muted-foreground">执行历史</h2>
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-[240px]">输入</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>步骤</TableHead>
                  <TableHead>耗时</TableHead>
                  <TableHead>时间</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {mockRuns.map((run) => (
                  <TableRow key={run.id}>
                    <TableCell className="max-w-[360px] truncate font-medium" title={run.input}>
                      {run.input}
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusVariant(run.status)}>
                        {statusLabels[run.status] ?? run.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="tabular-nums">{run.steps}</TableCell>
                    <TableCell className="tabular-nums">{run.duration}</TableCell>
                    <TableCell className="text-muted-foreground">{run.time}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </section>
    </div>
  )
}
