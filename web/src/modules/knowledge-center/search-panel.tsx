"use client";

/** 检索测试面板：输入查询，调用 search API，显示命中片段与得分。 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SearchHit } from "./types";

interface Props {
  kbId: string;
}

export function SearchPanel({ kbId }: Props) {
  const [query, setQuery] = useState("");
  const [topK, setTopK] = useState(5);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);

  async function run() {
    if (!query.trim()) return;
    setLoading(true);
    setError(null);
    setHits([]);
    const start = performance.now();
    try {
      const r = await fetch(`/api/admin/knowledge-bases/${kbId}/search`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: query.trim(), topK }),
      });
      const data = await r.json();
      if (!r.ok) {
        setError(data?.error || data?.detail || "检索失败");
      } else {
        setHits(Array.isArray(data?.hits) ? data.hits : Array.isArray(data) ? data : []);
        setElapsedMs(Math.round(performance.now() - start));
      }
    } catch (e) {
      setError(`检索失败: ${e}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3 text-sm">
      <p className="text-xs text-muted-foreground">
        使用当前知识库已保存的检索配置进行测试。修改检索配置后请先保存再测试。
      </p>
      <div className="space-y-1">
        <Label className="text-xs">查询文本</Label>
        <div className="flex gap-2">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && run()}
            placeholder="例如：如何重置密码？"
          />
          <Input
            type="number"
            min="1"
            max="20"
            value={topK}
            onChange={(e) => setTopK(Number(e.target.value) || 5)}
            className="w-20"
            title="Top K"
          />
          <Button size="sm" onClick={run} disabled={loading || !query.trim()}>
            {loading ? "检索中..." : "检索"}
          </Button>
        </div>
      </div>
      {error && <p className="text-xs text-rose-600">{error}</p>}
      {elapsedMs !== null && !loading && (
        <p className="text-xs text-muted-foreground">
          命中 {hits.length} 条，耗时 {elapsedMs} ms
        </p>
      )}
      <ul className="space-y-2">
        {hits.map((h, i) => (
          <li key={h.id || i} className="rounded-md border p-3 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>#{i + 1} · 文档 {h.documentId.slice(0, 8)} · 块 {h.chunkIndex}</span>
              <span className="font-mono text-emerald-600">score: {h.score.toFixed(4)}</span>
            </div>
            <p className="text-sm text-foreground whitespace-pre-wrap line-clamp-6">
              {h.content}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
