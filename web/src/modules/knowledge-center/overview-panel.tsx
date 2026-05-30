"use client";

/** 概览面板：展示 KB 元信息、文档/chunk 统计、向量集合状态。 */
import { useEffect, useState } from "react";
import type { KBItem, KBStats } from "./types";

interface Props {
  kb: KBItem;
}

export function OverviewPanel({ kb }: Props) {
  const [stats, setStats] = useState<KBStats | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/admin/knowledge-bases/${kb.id}/stats`);
        setStats(await res.json());
      } catch {
        setStats(null);
      } finally {
        setLoading(false);
      }
    })();
  }, [kb.id]);

  return (
    <div className="space-y-3 text-sm">
      <Row label="名称" value={kb.name} />
      <Row label="编码" value={<code className="font-mono text-xs">{kb.code}</code>} />
      <Row label="类型" value={kb.type} />
      {kb.description && <Row label="描述" value={kb.description} />}
      <div className="border-t pt-3 space-y-2">
        <Row label="文档数" value={loading ? "..." : stats?.documentCount ?? 0} />
        <Row label="Chunk 数" value={loading ? "..." : stats?.chunkCount ?? 0} />
        <Row label="向量库类型" value={stats?.vectorStoreType ?? "-"} />
        <Row
          label="向量集合"
          value={
            stats?.vectorCollection
              ? `${stats.vectorCollection.name} (${stats.vectorCollection.count} 向量, ${stats.vectorCollection.dimension} 维)`
              : "尚未创建"
          }
        />
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-foreground text-right">{value}</span>
    </div>
  );
}
