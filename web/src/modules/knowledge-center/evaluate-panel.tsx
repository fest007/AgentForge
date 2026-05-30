"use client";

/**
 * 检索评估面板：维护一组测试用例（query + 预期 chunkId），
 * 一键跑批后展示 hit_rate / mrr / ndcg / relevance 聚合指标 + 每条用例详情。
 *
 * useLlmJudge 默认开启，会调用 LLM 计算相关度（开销大，慢用例时可关闭）。
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface Props {
  kbId: string;
}

interface TestCase {
  query: string;
  expectedChunks: string; // 逗号分隔的 chunk id
}

interface CaseDetail {
  query: string;
  expected_chunks: string[];
  retrieved: { id: string; score: number; preview: string }[];
  metrics: {
    hit_rate: number;
    mrr: number;
    ndcg: number;
    relevance: number;
  };
}

interface EvalReport {
  overall_score: number;
  metrics: {
    hit_rate: number;
    mrr: number;
    ndcg: number;
    relevance_score: number;
  };
  details: CaseDetail[];
  knowledgeBaseId?: string;
}

const METRIC_LABELS: Record<string, string> = {
  hit_rate: "命中率",
  mrr: "MRR",
  ndcg: "NDCG",
  relevance_score: "LLM 相关度",
};

export function EvaluatePanel({ kbId }: Props) {
  const [cases, setCases] = useState<TestCase[]>([
    { query: "", expectedChunks: "" },
  ]);
  const [topK, setTopK] = useState(5);
  const [ndcgK, setNdcgK] = useState(5);
  const [useLlmJudge, setUseLlmJudge] = useState(true);
  const [rerankEnabled, setRerankEnabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<EvalReport | null>(null);
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);

  function addCase() {
    setCases((prev) => [...prev, { query: "", expectedChunks: "" }]);
  }
  function updateCase(i: number, field: keyof TestCase, value: string) {
    setCases((prev) =>
      prev.map((c, idx) => (idx === i ? { ...c, [field]: value } : c))
    );
  }
  function removeCase(i: number) {
    setCases((prev) => prev.filter((_, idx) => idx !== i));
  }

  async function run() {
    const valid = cases
      .filter((c) => c.query.trim())
      .map((c) => ({
        query: c.query.trim(),
        expected_chunks: c.expectedChunks
          .split(/[,，\s]+/)
          .map((s) => s.trim())
          .filter(Boolean),
      }));
    if (valid.length === 0) {
      setError("请至少填写一条测试用例的查询");
      return;
    }

    setLoading(true);
    setError(null);
    setReport(null);
    const start = performance.now();
    try {
      const r = await fetch(`/api/admin/knowledge-bases/${kbId}/evaluate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          testCases: valid,
          topK,
          ndcgK,
          useLlmJudge,
          rerankEnabled,
        }),
      });
      const data = await r.json();
      if (!r.ok) {
        setError(data?.error || data?.detail || "评估失败");
      } else {
        setReport(data as EvalReport);
        setElapsedMs(Math.round(performance.now() - start));
      }
    } catch (e) {
      setError(`评估失败: ${e}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4 text-sm">
      <p className="text-xs text-muted-foreground">
        在测试集上跑批检索，输出命中率 / MRR / NDCG / LLM 相关度。预期 chunk id
        留空时仅评估 LLM 相关度。
      </p>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="space-y-1">
          <Label className="text-xs">Top K</Label>
          <Input
            type="number"
            min={1}
            max={20}
            value={topK}
            onChange={(e) => setTopK(Number(e.target.value) || 5)}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">NDCG@K</Label>
          <Input
            type="number"
            min={1}
            max={20}
            value={ndcgK}
            onChange={(e) => setNdcgK(Number(e.target.value) || 5)}
          />
        </div>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={useLlmJudge}
            onChange={(e) => setUseLlmJudge(e.target.checked)}
          />
          启用 LLM 相关度评分
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={rerankEnabled}
            onChange={(e) => setRerankEnabled(e.target.checked)}
          />
          启用 Reranker
        </label>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label className="text-xs">测试用例（{cases.length}）</Label>
          <Button size="sm" variant="outline" onClick={addCase}>
            添加用例
          </Button>
        </div>
        <ul className="space-y-2">
          {cases.map((c, i) => (
            <li key={i} className="rounded-md border p-3 space-y-2">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>用例 #{i + 1}</span>
                {cases.length > 1 && (
                  <button
                    type="button"
                    className="text-rose-600 hover:underline"
                    onClick={() => removeCase(i)}
                  >
                    移除
                  </button>
                )}
              </div>
              <div className="space-y-1">
                <Label className="text-xs">查询</Label>
                <Input
                  value={c.query}
                  onChange={(e) => updateCase(i, "query", e.target.value)}
                  placeholder="例如：如何重置密码？"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">预期 chunk id（逗号分隔，可选）</Label>
                <Textarea
                  value={c.expectedChunks}
                  onChange={(e) =>
                    updateCase(i, "expectedChunks", e.target.value)
                  }
                  rows={2}
                  placeholder="chunk_xxx, chunk_yyy"
                />
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex items-center gap-3">
        <Button size="sm" onClick={run} disabled={loading}>
          {loading ? "评估中..." : "开始评估"}
        </Button>
        {elapsedMs !== null && !loading && (
          <span className="text-xs text-muted-foreground">
            耗时 {elapsedMs} ms
          </span>
        )}
      </div>

      {error && <p className="text-xs text-rose-600">{error}</p>}

      {report && (
        <div className="space-y-3 rounded-md border p-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-medium">综合评分</h4>
            <span className="font-mono text-emerald-600">
              {report.overall_score.toFixed(4)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {Object.entries(report.metrics).map(([k, v]) => (
              <div
                key={k}
                className="rounded-md border bg-muted/30 px-3 py-2"
              >
                <div className="text-[10px] text-muted-foreground">
                  {METRIC_LABELS[k] || k}
                </div>
                <div className="font-mono text-sm">{v.toFixed(4)}</div>
              </div>
            ))}
          </div>
          <details className="text-xs">
            <summary className="cursor-pointer">用例详情（{report.details.length}）</summary>
            <ul className="mt-2 space-y-2">
              {report.details.map((d, i) => (
                <li
                  key={i}
                  className="rounded-md border bg-background p-2 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium">#{i + 1} {d.query}</span>
                    <span className="font-mono text-muted-foreground">
                      hit {d.metrics.hit_rate.toFixed(2)} · mrr{" "}
                      {d.metrics.mrr.toFixed(2)} · ndcg{" "}
                      {d.metrics.ndcg.toFixed(2)} · rel{" "}
                      {d.metrics.relevance.toFixed(2)}
                    </span>
                  </div>
                  {d.retrieved.length > 0 && (
                    <ol className="ml-4 list-decimal text-muted-foreground">
                      {d.retrieved.map((r, j) => (
                        <li key={j} className="line-clamp-2">
                          [{r.score.toFixed(3)}] {r.preview}
                        </li>
                      ))}
                    </ol>
                  )}
                </li>
              ))}
            </ul>
          </details>
        </div>
      )}
    </div>
  );
}
