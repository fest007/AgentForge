/**
 * 工作流编辑器页
 * 根据工作流类型渲染不同编辑界面：
 * - ReAct 模式：显示 ReAct 配置面板（工具选择、知识库、迭代次数等）
 * - 自定义编排：显示可视化画布（NodePalette + WorkflowCanvas + PropertiesPanel）
 */
"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useWorkflowStore } from "@/stores/workflow-store";
import { WorkflowCanvas } from "@/modules/workflow-builder/workflow-canvas";
import { NodePalette } from "@/modules/workflow-builder/node-palette";
import { NodePropertiesPanel } from "@/modules/workflow-builder/node-properties-panel";
import { ReactConfigPanel } from "./react-config";
import type { WorkflowDefinition } from "@/schemas/workflow.schema";

interface WorkflowData {
  id: string;
  name: string;
  code: string;
  domainCode: string;
  type: string;
  version: number;
  status: string;
  apiEnabled?: boolean;
  definition: WorkflowDefinition;
  createdAt: string;
  updatedAt: string;
}

const statusLabels: Record<string, string> = {
  draft: "草稿",
  published: "已发布",
  disabled: "已禁用",
};
const statusStyles: Record<string, string> = {
  draft: "bg-yellow-100 text-yellow-800",
  published: "bg-green-100 text-green-800",
  disabled: "bg-zinc-100 text-zinc-600",
};

export default function WorkflowEditorPage() {
  const params = useParams();
  const router = useRouter();
  const workflowId = params.id as string;

  const [workflow, setWorkflow] = useState<WorkflowData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const { nodes, edges, isDirty, loadDefinition, markClean } = useWorkflowStore();

  useEffect(() => {
    fetch(`/api/admin/workflows/${workflowId}`)
      .then((r) => {
        if (!r.ok) throw new Error("Not found");
        return r.json();
      })
      .then((data: WorkflowData) => {
        setWorkflow(data);
        if (data.definition && data.type !== "react") {
          loadDefinition(data.definition);
        }
      })
      .catch(() => router.push("/admin/workflows"))
      .finally(() => setLoading(false));
  }, [workflowId, loadDefinition, router]);

  const handleSave = useCallback(async () => {
    if (!workflow) return;
    setSaving(true);

    const definition = workflow.type === "react"
      ? workflow.definition
      : { nodes, edges };

    try {
      const res = await fetch(`/api/admin/workflows/${workflowId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ definition }),
      });
      if (res.ok) {
        const updated = await res.json();
        setWorkflow(updated);
        markClean();
      }
    } finally {
      setSaving(false);
    }
  }, [workflow, workflowId, nodes, edges, markClean]);

  const handlePublish = useCallback(async () => {
    if (!workflow) return;
    const newStatus = workflow.status === "published" ? "draft" : "published";
    const res = await fetch(`/api/admin/workflows/${workflowId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus }),
    });
    if (res.ok) {
      const updated = await res.json();
      setWorkflow(updated);
    }
  }, [workflow, workflowId]);

  const handleToggleApiEnabled = useCallback(async () => {
    if (!workflow) return;
    const next = !(workflow.apiEnabled || false);
    const res = await fetch(`/api/admin/workflows/${workflowId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiEnabled: next }),
    });
    if (res.ok) {
      const updated = await res.json();
      setWorkflow(updated);
    }
  }, [workflow, workflowId]);

  const handleReactConfigChange = useCallback(
    (config: Record<string, unknown>) => {
      if (!workflow) return;
      setWorkflow({ ...workflow, definition: { ...workflow.definition, ...config } });
    },
    [workflow]
  );

  const handleSaveReactConfig = useCallback(async () => {
    if (!workflow) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/workflows/${workflowId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ definition: workflow.definition }),
      });
      if (res.ok) {
        const updated = await res.json();
        setWorkflow(updated);
      }
    } finally {
      setSaving(false);
    }
  }, [workflow, workflowId]);

  if (loading) {
    return <div className="h-full flex items-center justify-center text-muted-foreground">加载中...</div>;
  }

  if (!workflow) return null;

  const isReact = workflow.type === "react";

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between border-b px-4 py-2.5 bg-card shrink-0">
        <div className="flex items-center gap-3">
          <Link href="/admin/workflows">
            <Button variant="ghost" size="sm">← 返回</Button>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold text-foreground">{workflow.name}</h1>
              <Badge className={statusStyles[workflow.status] || ""}>
                {statusLabels[workflow.status] || workflow.status}
              </Badge>
              <Badge variant="outline" className="text-[10px]">
                {isReact ? "ReAct 模式" : "自定义编排"}
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {workflow.domainCode} · v{workflow.version}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isDirty && !isReact && (
            <span className="text-xs text-amber-600">未保存</span>
          )}
          <label className="flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer px-2 py-1 rounded border border-zinc-700">
            <input
              type="checkbox"
              checked={workflow.apiEnabled || false}
              onChange={handleToggleApiEnabled}
              className="rounded border-zinc-600"
            />
            <span>开放外部 API</span>
          </label>
          <Button
            variant="outline"
            size="sm"
            onClick={handlePublish}
          >
            {workflow.status === "published" ? "下线" : "发布"}
          </Button>
          <Button
            size="sm"
            onClick={isReact ? handleSaveReactConfig : handleSave}
            disabled={saving}
          >
            {saving ? "保存中..." : "保存"}
          </Button>
        </div>
      </div>

      {/* Body */}
      {isReact ? (
        <div className="flex-1 overflow-y-auto">
          <ReactConfigPanel
            definition={workflow.definition || {}}
            domainCode={workflow.domainCode}
            onChange={handleReactConfigChange}
          />
        </div>
      ) : (
        <div className="flex-1 flex min-h-0">
          <NodePalette />
          <div className="flex-1 relative">
            <div className="absolute inset-0">
              <WorkflowCanvas onNodeSelect={setSelectedNodeId} />
            </div>
          </div>
          <NodePropertiesPanel nodeId={selectedNodeId} />
        </div>
      )}
    </div>
  );
}
