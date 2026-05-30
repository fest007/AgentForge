"use client";

/**
 * 检索配置面板：编辑检索模式、topK、阈值、重排序、混合权重；
 * 同时根据 KB.ragStrategy 暴露策略特有参数（context_window / lightrag 双层 topK / graphrag mode）。
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { KBItem, RagStrategy, RetrievalConfig } from "./types";

const DEFAULT: RetrievalConfig = {
  mode: "vector",
  topK: 5,
  threshold: 0.3,
  rerankEnabled: false,
  vectorWeight: 0.7,
  bm25Weight: 0.3,
};

interface ExtraCfg {
  context_window?: number;
  lightrag_low_level_top_k?: number;
  lightrag_high_level_top_k?: number;
  graphrag_mode?: "global" | "local" | "mixed";
}

interface Props {
  kb: KBItem;
  onSaved?: () => void;
}

export function RetrievalConfigPanel({ kb, onSaved }: Props) {
  // 显式列优先，回退到 config.retrievalConfig
  const initial = (kb.retrievalConfig as RetrievalConfig & ExtraCfg) ||
    ((kb.config as Record<string, unknown>)?.retrievalConfig as RetrievalConfig & ExtraCfg) ||
    DEFAULT;
  const strategy: RagStrategy =
    kb.ragStrategy ||
    (((kb.config as Record<string, unknown>)?.ragStrategy as RagStrategy)) ||
    "traditional";
  const [cfg, setCfg] = useState<RetrievalConfig & ExtraCfg>({ ...DEFAULT, ...initial });
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const r = await fetch(`/api/admin/knowledge-bases/${kb.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ retrievalConfig: cfg }),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        setError(d?.error || "保存失败");
      } else {
        setSavedAt(new Date().toLocaleTimeString());
        onSaved?.();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3 text-sm">
      <Field label="检索模式">
        <select
          className="w-full rounded-md border px-3 py-2 text-sm"
          value={cfg.mode}
          onChange={(e) =>
            setCfg((p) => ({ ...p, mode: e.target.value as RetrievalConfig["mode"] }))
          }
        >
          <option value="vector">向量检索（语义）</option>
          <option value="bm25">BM25（关键词）</option>
          <option value="hybrid">混合检索（向量 + BM25 + RRF 融合）</option>
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Top K（返回数量）">
          <Input
            type="number"
            min="1"
            max="50"
            value={cfg.topK}
            onChange={(e) => setCfg((p) => ({ ...p, topK: Number(e.target.value) || 1 }))}
          />
        </Field>
        <Field label="相似度阈值（0-1）">
          <Input
            type="number"
            step="0.05"
            min="0"
            max="1"
            value={cfg.threshold}
            onChange={(e) => setCfg((p) => ({ ...p, threshold: Number(e.target.value) }))}
          />
        </Field>
      </div>
      {cfg.mode === "hybrid" && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="向量权重">
            <Input
              type="number"
              step="0.05"
              min="0"
              max="1"
              value={cfg.vectorWeight ?? 0.7}
              onChange={(e) => setCfg((p) => ({ ...p, vectorWeight: Number(e.target.value) }))}
            />
          </Field>
          <Field label="BM25 权重">
            <Input
              type="number"
              step="0.05"
              min="0"
              max="1"
              value={cfg.bm25Weight ?? 0.3}
              onChange={(e) => setCfg((p) => ({ ...p, bm25Weight: Number(e.target.value) }))}
            />
          </Field>
        </div>
      )}
      <Field label="启用重排序（Rerank）">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={cfg.rerankEnabled}
            onChange={(e) => setCfg((p) => ({ ...p, rerankEnabled: e.target.checked }))}
          />
          <span className="text-muted-foreground">
            使用 Rerank 模型对召回结果重新排序（需后端配置 rerank 服务）
          </span>
        </label>
      </Field>

      {strategy === "topo_rag" && (
        <Field label="邻域窗口（向前后扩展的 chunk 数）">
          <Input
            type="number"
            min={0}
            max={10}
            value={cfg.context_window ?? 2}
            onChange={(e) =>
              setCfg((p) => ({ ...p, context_window: Number(e.target.value) || 0 }))
            }
          />
          <p className="text-[11px] text-muted-foreground">
            seed chunk 命中后会扩展同文档相邻的 N 个 chunk，按距离线性衰减打分。
          </p>
        </Field>
      )}

      {strategy === "light_rag" && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="低层 Top K（向量召回）">
            <Input
              type="number"
              min={1}
              max={50}
              value={cfg.lightrag_low_level_top_k ?? 10}
              onChange={(e) =>
                setCfg((p) => ({
                  ...p,
                  lightrag_low_level_top_k: Number(e.target.value) || 10,
                }))
              }
            />
          </Field>
          <Field label="高层 Top K（实体匹配）">
            <Input
              type="number"
              min={1}
              max={50}
              value={cfg.lightrag_high_level_top_k ?? 5}
              onChange={(e) =>
                setCfg((p) => ({
                  ...p,
                  lightrag_high_level_top_k: Number(e.target.value) || 5,
                }))
              }
            />
          </Field>
        </div>
      )}

      {strategy === "graph_rag" && (
        <Field label="GraphRAG 检索模式">
          <select
            className="w-full rounded-md border px-3 py-2 text-sm"
            value={cfg.graphrag_mode ?? "mixed"}
            onChange={(e) =>
              setCfg((p) => ({
                ...p,
                graphrag_mode: e.target.value as ExtraCfg["graphrag_mode"],
              }))
            }
          >
            <option value="global">全局（社区摘要召回）</option>
            <option value="local">局部（实体邻域召回）</option>
            <option value="mixed">混合（全局 + 局部去重）</option>
          </select>
          <p className="text-[11px] text-muted-foreground">
            未构建社区时会回退到向量检索；首次启用 GraphRAG 后请上传或重建文档以触发社区构建。
          </p>
        </Field>
      )}

      <div className="flex items-center gap-3 pt-2">
        <Button size="sm" onClick={save} disabled={saving}>
          {saving ? "保存中..." : "保存检索配置"}
        </Button>
        {savedAt && <span className="text-xs text-emerald-600">已保存 {savedAt}</span>}
        {error && <span className="text-xs text-rose-600">{error}</span>}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  );
}
