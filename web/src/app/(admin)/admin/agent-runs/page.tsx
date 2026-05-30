"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "@/i18n";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";

interface RunItem {
  id: string;
  domainId: string;
  agentCode: string;
  userInput: string;
  status: string;
  durationMs: number | null;
  createdAt: string;
  domain?: { name: string; code: string };
  traceProvider?: string | null;
  traceUrl?: string | null;
}

const statusLabels: Record<string, string> = {
  success: "成功",
  failed: "失败",
  pending_approval: "待审核",
  running: "运行中",
};

const statusStyles: Record<string, string> = {
  success: "bg-green-100 text-green-800",
  failed: "bg-red-100 text-red-800",
  pending_approval: "bg-orange-100 text-orange-800",
  running: "bg-blue-100 text-blue-800",
};

export default function AgentRunsPage() {
  const t = useTranslations("admin");
  const router = useRouter();
  const [runs, setRuns] = useState<RunItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/admin/agent-runs?limit=50")
      .then(r => r.json())
      .then(data => {
        setRuns(data.data || []);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="p-6 space-y-6">
      <h1 className="text-xl font-semibold text-foreground">{t("agentRuns.title")}</h1>

      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>运行 ID</TableHead>
              <TableHead>垂类</TableHead>
              <TableHead>输入</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>耗时</TableHead>
              <TableHead>时间</TableHead>
              <TableHead>Trace</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground py-8">加载中...</TableCell>
              </TableRow>
            )}
            {!loading && runs.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground py-8">暂无运行记录。在前台运行 Agent 后，记录将显示在这里。</TableCell>
              </TableRow>
            )}
            {runs.map((run) => (
              <TableRow key={run.id} className="cursor-pointer hover:bg-muted/50" onClick={() => router.push(`/admin/agent-runs/${run.id}`)}>
                <TableCell className="font-mono text-xs text-foreground">{run.id.slice(0, 8)}...</TableCell>
                <TableCell className="text-muted-foreground">{run.domain?.name || run.agentCode}</TableCell>
                <TableCell className="text-muted-foreground max-w-[240px] truncate">{run.userInput}</TableCell>
                <TableCell>
                  <Badge className={statusStyles[run.status] || "bg-zinc-100 text-zinc-600"}>
                    {statusLabels[run.status] || run.status}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {run.durationMs ? `${(run.durationMs / 1000).toFixed(1)}s` : "-"}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {new Date(run.createdAt).toLocaleString("zh-CN")}
                </TableCell>
                <TableCell>
                  {run.traceUrl ? (
                    <a
                      href={run.traceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="text-xs text-blue-600 hover:underline whitespace-nowrap"
                      title={`在 ${run.traceProvider} 查看 trace`}
                    >
                      查看 ↗
                    </a>
                  ) : (
                    <span className="text-xs text-muted-foreground">-</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
