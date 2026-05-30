/**
 * 工作流管理列表页
 * 展示所有工作流，支持创建（ReAct/自定义编排）、批量删除、发布/下线操作。
 */
"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface WorkflowItem {
  id: string;
  name: string;
  code: string;
  domainCode: string;
  type: string;
  status: string;
  version: number;
  updatedAt: string;
}

interface DomainItem {
  id: string;
  code: string;
  name: string;
}

const typeLabels: Record<string, string> = { react: "ReAct 模式", workflow: "自定义编排", front: "前台", console: "中台" };
const statusLabels: Record<string, string> = { published: "已发布", draft: "草稿", disabled: "已禁用", enabled: "已启用" };
const typeStyles: Record<string, string> = { react: "bg-indigo-100 text-indigo-800", workflow: "bg-purple-100 text-purple-800", front: "bg-blue-100 text-blue-800", console: "bg-orange-100 text-orange-800" };
const statusStyles: Record<string, string> = { published: "bg-green-100 text-green-800", enabled: "bg-green-100 text-green-800", draft: "bg-yellow-100 text-yellow-800", disabled: "bg-zinc-100 text-zinc-600" };

export default function WorkflowsPage() {
  const t = useTranslations("admin");
  const router = useRouter();

  const [workflows, setWorkflows] = useState<WorkflowItem[]>([]);
  const [domains, setDomains] = useState<DomainItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);

  // 创建表单
  const [formName, setFormName] = useState("");
  const [formCode, setFormCode] = useState("");
  const [formDomain, setFormDomain] = useState("");
  const [formType, setFormType] = useState<"react" | "workflow">("react");

  const loadData = useCallback(async () => {
    try {
      const [wfRes, domRes] = await Promise.all([
        fetch("/api/admin/workflows"),
        fetch("/api/admin/domains"),
      ]);
      const wfData = await wfRes.json();
      const domData = await domRes.json();
      setWorkflows(Array.isArray(wfData) ? wfData : []);
      setDomains(Array.isArray(domData) ? domData : []);
    } catch {
      setWorkflows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void (async () => { await loadData(); })(); }, [loadData]);

  async function handleCreate() {
    if (!formName || !formCode || !formDomain) return;
    setCreating(true);
    try {
      const res = await fetch("/api/admin/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formName,
          code: formCode,
          domainCode: formDomain,
          type: formType,
          definition: formType === "react"
            ? { toolCodes: [], knowledgeBaseIds: [], maxReactIterations: 10, enableTools: true, temperature: 0.7 }
            : { nodes: [], edges: [] },
        }),
      });
      if (res.ok) {
        const created = await res.json();
        setShowCreate(false);
        resetForm();
        router.push(`/admin/workflows/${created.id}`);
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(id: string, name: string) {
    if (!confirm(`确定删除工作流「${name}」？此操作不可撤销。`)) return;
    await fetch(`/api/admin/workflows/${id}`, { method: "DELETE" });
    setSelected((s) => { const next = new Set(s); next.delete(id); return next; });
    loadData();
  }

  async function handleBatchDelete() {
    if (selected.size === 0) return;
    if (!confirm(`确定删除选中的 ${selected.size} 个工作流？此操作不可撤销。`)) return;
    setDeleting(true);
    await Promise.all(
      Array.from(selected).map((id) => fetch(`/api/admin/workflows/${id}`, { method: "DELETE" }))
    );
    setSelected(new Set());
    setDeleting(false);
    loadData();
  }

  function toggleSelect(id: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (selected.size === workflows.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(workflows.map((w) => w.id)));
    }
  }

  function resetForm() {
    setFormName("");
    setFormCode("");
    setFormDomain("");
    setFormType("react");
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-foreground">{t("workflows.title")}</h1>
        <div className="flex items-center gap-2">
          {selected.size > 0 && (
            <Button
              variant="destructive"
              size="sm"
              onClick={handleBatchDelete}
              disabled={deleting}
            >
              {deleting ? "删除中..." : `删除选中 (${selected.size})`}
            </Button>
          )}
          <Button onClick={() => setShowCreate(true)}>{t("workflows.create")}</Button>
        </div>
      </div>

      <div className="rounded-lg border bg-card">
        {loading ? (
          <div className="p-8 text-center text-muted-foreground">加载中...</div>
        ) : workflows.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground">暂无工作流，点击右上角创建</div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <input
                    type="checkbox"
                    checked={workflows.length > 0 && selected.size === workflows.length}
                    onChange={toggleSelectAll}
                    className="h-4 w-4 rounded border-gray-300"
                  />
                </TableHead>
                <TableHead>名称</TableHead>
                <TableHead>垂类</TableHead>
                <TableHead>模式</TableHead>
                <TableHead>状态</TableHead>
                <TableHead>版本</TableHead>
                <TableHead>更新时间</TableHead>
                <TableHead className="w-20">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {workflows.map((wf) => (
                <TableRow key={wf.id} className={selected.has(wf.id) ? "bg-muted/50" : ""}>
                  <TableCell>
                    <input
                      type="checkbox"
                      checked={selected.has(wf.id)}
                      onChange={() => toggleSelect(wf.id)}
                      className="h-4 w-4 rounded border-gray-300"
                    />
                  </TableCell>
                  <TableCell>
                    <button
                      onClick={() => router.push(`/admin/workflows/${wf.id}`)}
                      className="font-medium text-foreground hover:underline text-left"
                    >
                      {wf.name}
                    </button>
                    <p className="text-[10px] text-muted-foreground font-mono">{wf.code}</p>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{wf.domainCode}</TableCell>
                  <TableCell>
                    <Badge className={typeStyles[wf.type] || "bg-zinc-100 text-zinc-600"}>
                      {typeLabels[wf.type] || wf.type}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge className={statusStyles[wf.status] || ""}>
                      {statusLabels[wf.status] || wf.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">v{wf.version}</TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {new Date(wf.updatedAt).toLocaleString("zh-CN")}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-600 hover:text-red-700 hover:bg-red-50 text-xs"
                      onClick={() => handleDelete(wf.id, wf.name)}
                    >
                      删除
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      {/* 创建工作流 Dialog */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>创建工作流</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="wf-name">名称</Label>
              <Input
                id="wf-name"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="例：旅行规划主流程"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="wf-code">编码</Label>
              <Input
                id="wf-code"
                value={formCode}
                onChange={(e) => setFormCode(e.target.value)}
                placeholder="例：travel-main"
                className="font-mono"
              />
              <p className="text-xs text-muted-foreground">唯一标识，创建后不可修改</p>
            </div>
            <div className="space-y-2">
              <Label>所属垂类</Label>
              <Select value={formDomain} onValueChange={(v) => setFormDomain(v || "")}>
                <SelectTrigger data-testid="select-trigger">
                  <SelectValue placeholder="选择垂类" />
                </SelectTrigger>
                <SelectContent>
                  {domains.map((d) => (
                    <SelectItem key={d.code} value={d.code}>
                      {d.name} ({d.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>执行模式</Label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setFormType("react")}
                  className={`p-3 rounded-lg border-2 text-left transition-colors ${
                    formType === "react"
                      ? "border-indigo-500 bg-indigo-50"
                      : "border-border hover:border-muted-foreground/30"
                  }`}
                >
                  <p className="text-sm font-medium">ReAct 模式</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Agent 自主决定工具调用和知识检索
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setFormType("workflow")}
                  className={`p-3 rounded-lg border-2 text-left transition-colors ${
                    formType === "workflow"
                      ? "border-purple-500 bg-purple-50"
                      : "border-border hover:border-muted-foreground/30"
                  }`}
                >
                  <p className="text-sm font-medium">自定义编排</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    按 DAG 节点顺序严格执行
                  </p>
                </button>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setShowCreate(false); resetForm(); }}>
              取消
            </Button>
            <Button onClick={handleCreate} disabled={creating || !formName || !formCode || !formDomain}>
              {creating ? "创建中..." : "创建"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
