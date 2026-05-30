"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";

interface ToolCall {
  id: string;
  toolCode: string;
  input: unknown;
  output: unknown;
  status: string;
  durationMs: number | null;
  error: string | null;
}

interface RunDetail {
  id: string;
  domainId: string;
  agentCode: string;
  source: string;
  userInput: string;
  formInput: unknown;
  promptSnapshot: string | null;
  knowledgeHits: Record<string, unknown>[] | null;
  output: Record<string, unknown> | string | null;
  status: string;
  error: string | null;
  durationMs: number | null;
  createdAt: string;
  domain?: { name: string; code: string };
  toolCalls: ToolCall[];
  traceProvider?: string | null;
  traceRunId?: string | null;
  traceUrl?: string | null;
}

const statusLabels: Record<string, string> = {
  success: "成功",
  failed: "失败",
  running: "运行中",
};
const statusStyles: Record<string, string> = {
  success: "bg-green-100 text-green-800",
  failed: "bg-red-100 text-red-800",
  running: "bg-blue-100 text-blue-800",
};

export default function AgentRunDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const [run, setRun] = useState<RunDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/admin/agent-runs/${id}`)
      .then(r => r.json())
      .then(setRun)
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="p-6 text-muted-foreground">加载中...</div>;
  if (!run) return <div className="p-6 text-muted-foreground">未找到运行记录</div>;

  return (
    <div className="p-6 space-y-6">
      {/* 顶部 */}
      <div className="flex items-center gap-3">
        <Link href="/admin/agent-runs">
          <Button variant="ghost" size="sm">← 返回</Button>
        </Link>
        <div className="flex-1">
          <h1 className="text-lg font-semibold text-foreground">运行详情</h1>
          <p className="text-xs text-muted-foreground font-mono mt-0.5">Run ID: {run.id}</p>
        </div>
        {run.traceUrl && (
          <a
            href={run.traceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-blue-600 hover:underline whitespace-nowrap"
            title={`在 ${run.traceProvider} 查看完整 trace 树`}
          >
            在 {run.traceProvider} 查看 trace ↗
          </a>
        )}
        <Badge className={statusStyles[run.status] || "bg-zinc-100 text-zinc-600"}>
          {statusLabels[run.status] || run.status}
        </Badge>
      </div>

      {/* 概览信息 */}
      <Card>
        <CardHeader><CardTitle className="text-sm">基本信息</CardTitle></CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
            <div>
              <dt className="text-muted-foreground">垂类</dt>
              <dd className="text-foreground font-medium">{run.domain?.name || run.agentCode}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">来源</dt>
              <dd className="text-foreground">{run.source}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">耗时</dt>
              <dd className="text-foreground">{run.durationMs ? `${(run.durationMs / 1000).toFixed(2)}s` : "-"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">时间</dt>
              <dd className="text-foreground">{new Date(run.createdAt).toLocaleString("zh-CN")}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      {/* 用户原始输入 */}
      <DetailSection title="用户原始输入">
        <pre className="whitespace-pre-wrap text-sm text-foreground">{run.userInput}</pre>
      </DetailSection>

      {/* 系统 Prompt */}
      {run.promptSnapshot && (
        <DetailSection title="系统 Prompt">
          <pre className="whitespace-pre-wrap text-xs text-foreground font-mono leading-relaxed max-h-[400px] overflow-y-auto">
            {run.promptSnapshot}
          </pre>
        </DetailSection>
      )}

      {/* 检索到的文档 */}
      {run.knowledgeHits && Array.isArray(run.knowledgeHits) && (run.knowledgeHits as Array<Record<string, unknown>>).length > 0 && (
        <DetailSection title="检索到的文档">
          <div className="space-y-3">
            {(run.knowledgeHits as Array<Record<string, unknown>>).map((hit, i) => (
              <div key={i} className="rounded-md border border-border/60 p-3">
                <p className="text-xs text-muted-foreground mb-1">#{i + 1} · 相似度: {typeof hit.score === "number" ? hit.score.toFixed(4) : "-"}</p>
                <pre className="whitespace-pre-wrap text-sm text-foreground">{String(hit.content || hit.text || JSON.stringify(hit, null, 2))}</pre>
              </div>
            ))}
          </div>
        </DetailSection>
      )}

      {/* 工具调用 */}
      {run.toolCalls.length > 0 && (
        <DetailSection title="工具调用">
          <div className="space-y-4">
            {run.toolCalls.map((tc) => (
              <div key={tc.id} className="rounded-md border border-border/60 p-3 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-foreground">{tc.toolCode}</span>
                  <Badge className={statusStyles[tc.status] || "bg-zinc-100 text-zinc-600"}>
                    {statusLabels[tc.status] || tc.status}
                  </Badge>
                  {tc.durationMs != null && <span className="text-xs text-muted-foreground">{tc.durationMs}ms</span>}
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">调用参数</p>
                  <pre className="whitespace-pre-wrap text-xs font-mono bg-muted/40 rounded p-2 overflow-x-auto">
                    {JSON.stringify(tc.input, null, 2)}
                  </pre>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">返回结果</p>
                  <pre className="whitespace-pre-wrap text-xs font-mono bg-muted/40 rounded p-2 overflow-x-auto">
                    {tc.error ? tc.error : JSON.stringify(tc.output, null, 2)}
                  </pre>
                </div>
              </div>
            ))}
          </div>
        </DetailSection>
      )}

      {/* 模型最终输出 */}
      {run.output && (
        <DetailSection title="模型最终输出">
          {typeof run.output === "object" && (run.output as Record<string, unknown>).blocks ? (
            <div className="space-y-4">
              {Boolean((run.output as Record<string, unknown>).text) && (
                <pre className="whitespace-pre-wrap text-sm text-foreground">
                  {String((run.output as Record<string, unknown>).text)}
                </pre>
              )}
              <div className="space-y-3">
                <p className="text-xs font-medium text-muted-foreground">UI 组件输出</p>
                {((run.output as Record<string, unknown>).blocks as Array<Record<string, unknown>>).map((block, i) => (
                  <div key={i} className="rounded-md border border-border/60 p-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <Badge className="bg-violet-100 text-violet-800">{String(block.component)}</Badge>
                      {Boolean(block.toolCode) && <span className="text-xs text-muted-foreground font-mono">{String(block.toolCode)}</span>}
                    </div>
                    <pre className="whitespace-pre-wrap text-xs font-mono bg-muted/40 rounded p-2 overflow-x-auto">
                      {JSON.stringify(block.data, null, 2)}
                    </pre>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <pre className="whitespace-pre-wrap text-sm text-foreground">
              {typeof run.output === "string" ? run.output : JSON.stringify(run.output, null, 2)}
            </pre>
          )}
        </DetailSection>
      )}

      {/* 校验失败原因 */}
      {run.error && (
        <DetailSection title="校验失败 / 错误原因">
          <pre className="whitespace-pre-wrap text-sm text-red-600">{run.error}</pre>
        </DetailSection>
      )}
    </div>
  );
}

function DetailSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader><CardTitle className="text-sm">{title}</CardTitle></CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
