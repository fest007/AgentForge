"use client";

/** 索引配置面板：编辑 RAG 策略 + chunk 策略/大小/重叠、embedding 模型与维度。 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { IndexConfig, KBItem, RagStrategy } from "./types";

const DEFAULT: IndexConfig = {
  chunkStrategy: "recursive",
  chunkSize: 512,
  chunkOverlap: 50,
  embeddingModel: "text-embedding-3-small",
  embeddingDimension: 1536,
  semanticThreshold: 0.75,
};

const STRATEGY_DESC: Record<RagStrategy, string> = {
  traditional: "传统检索：向量 / BM25 / 混合三种模式，适合大多数场景。",
  graph_rag:
    "GraphRAG：抽实体关系并构建社区摘要，适合实体密集的领域知识库（速度慢、成本高）。",
  light_rag:
    "LightRAG：在 chunk 上挂三元组，双层（向量 + 实体匹配）召回，比 GraphRAG 轻。",
  topo_rag:
    "TopoRAG：向量召回后扩展同文档相邻 chunk，适合长文档需要前后文衔接的场景。",
};

interface Props {
  kb: KBItem;
  onSaved?: () => void;
}

export function IndexConfigPanel({ kb, onSaved }: Props) {
  // 优先读显式列，回退到 config.indexConfig（兼容老数据）
  const initial =
    (kb.indexConfig as IndexConfig) ||
    ((kb.config as Record<string, unknown>)?.indexConfig as IndexConfig) ||
    DEFAULT;
  const initialStrategy: RagStrategy =
    kb.ragStrategy ||
    (((kb.config as Record<string, unknown>)?.ragStrategy as RagStrategy)) ||
    "traditional";
  const [cfg, setCfg] = useState<IndexConfig>({ ...DEFAULT, ...initial });
  const [strategy, setStrategy] = useState<RagStrategy>(initialStrategy);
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
        body: JSON.stringify({
          ragStrategy: strategy,
          indexConfig: cfg,
        }),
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
      <p className="text-xs text-muted-foreground">
        索引配置变更后，已有文档需要点击「重建」按钮重新摄取才能生效。
      </p>

      <Field label="RAG 策略">
        <select
          className="w-full rounded-md border px-3 py-2 text-sm"
          value={strategy}
          onChange={(e) => setStrategy(e.target.value as RagStrategy)}
        >
          <option value="traditional">Traditional（向量 / BM25 / 混合）</option>
          <option value="graph_rag">GraphRAG（实体 + 社区摘要）</option>
          <option value="light_rag">LightRAG（双层召回）</option>
          <option value="topo_rag">TopoRAG（拓扑邻域扩展）</option>
        </select>
        <p className="text-[11px] text-muted-foreground">
          {STRATEGY_DESC[strategy]}
        </p>
      </Field>

      <Field label="切分策略">
        <select
          className="w-full rounded-md border px-3 py-2 text-sm"
          value={cfg.chunkStrategy}
          onChange={(e) =>
            setCfg((p) => ({ ...p, chunkStrategy: e.target.value as IndexConfig["chunkStrategy"] }))
          }
        >
          <option value="recursive">递归（默认）</option>
          <option value="sentence">按句子</option>
          <option value="paragraph">按段落</option>
          <option value="semantic">语义边界（需 embedder）</option>
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Chunk 大小（字符）">
          <Input
            type="number"
            value={cfg.chunkSize}
            onChange={(e) => setCfg((p) => ({ ...p, chunkSize: Number(e.target.value) || 0 }))}
          />
        </Field>
        <Field label="Overlap（字符）">
          <Input
            type="number"
            value={cfg.chunkOverlap}
            onChange={(e) => setCfg((p) => ({ ...p, chunkOverlap: Number(e.target.value) || 0 }))}
          />
        </Field>
      </div>
      {cfg.chunkStrategy === "semantic" && (
        <Field label="语义切分阈值（0-1，越低越易切）">
          <Input
            type="number"
            step="0.05"
            min="0"
            max="1"
            value={cfg.semanticThreshold ?? 0.75}
            onChange={(e) => setCfg((p) => ({ ...p, semanticThreshold: Number(e.target.value) }))}
          />
        </Field>
      )}
      <Field label="Embedding 模型">
        <Input
          value={cfg.embeddingModel}
          onChange={(e) => setCfg((p) => ({ ...p, embeddingModel: e.target.value }))}
          placeholder="text-embedding-3-small"
        />
      </Field>
      <Field label="向量维度（必须与模型匹配）">
        <Input
          type="number"
          value={cfg.embeddingDimension}
          onChange={(e) => setCfg((p) => ({ ...p, embeddingDimension: Number(e.target.value) || 0 }))}
        />
      </Field>
      <div className="flex items-center gap-3 pt-2">
        <Button size="sm" onClick={save} disabled={saving}>
          {saving ? "保存中..." : "保存索引配置"}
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
