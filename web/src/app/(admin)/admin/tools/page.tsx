"use client";

import { useState, useEffect } from "react";
import { useTranslations } from "@/i18n";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";

interface ToolItem {
  id: string;
  name: string;
  code: string;
  type: string;
  category: string;
  riskLevel: string;
  requireApproval: boolean;
  description?: string;
  enabled: boolean;
}

const typeLabels: Record<string, string> = { http_api: "HTTP API", database_query: "数据库查询", function: "函数", mock: "Mock" };
const riskLabels: Record<string, string> = { low: "低", medium: "中", high: "高" };
const typeStyles: Record<string, string> = { http_api: "bg-blue-100 text-blue-800", database_query: "bg-purple-100 text-purple-800", function: "bg-cyan-100 text-cyan-800", mock: "bg-zinc-100 text-zinc-600" };
const riskStyles: Record<string, string> = { low: "bg-green-100 text-green-800", medium: "bg-yellow-100 text-yellow-800", high: "bg-red-100 text-red-800" };

export default function ToolsPage() {
  const t = useTranslations("admin");
  const [tools, setTools] = useState<ToolItem[]>([]);
  const [open, setOpen] = useState(false);
  const [editTool, setEditTool] = useState<ToolItem | null>(null);
  const [form, setForm] = useState({ name: "", code: "", type: "function", description: "", riskLevel: "low" });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch("/api/admin/tools?category=business").then(r => r.json()).then(setTools);
  }, []);

  async function handleCreate() {
    setSubmitting(true);
    const res = await fetch("/api/admin/tools", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, category: "business", inputSchema: {}, outputSchema: {}, config: {} }),
    });
    if (res.ok) {
      const newTool = await res.json();
      setTools(prev => [newTool, ...prev]);
      setOpen(false);
      setForm({ name: "", code: "", type: "function", description: "", riskLevel: "low" });
    }
    setSubmitting(false);
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- edit dialog infrastructure exists but trigger button not yet wired
  function openEdit(tool: ToolItem) {
    setEditTool(tool);
    setForm({ name: tool.name, code: tool.code, type: tool.type, description: tool.description || "", riskLevel: tool.riskLevel });
  }

  async function handleUpdate() {
    if (!editTool) return;
    setSubmitting(true);
    const res = await fetch(`/api/admin/tools/${editTool.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: form.name, description: form.description, type: form.type, riskLevel: form.riskLevel }),
    });
    if (res.ok) {
      const updated = await res.json();
      setTools(prev => prev.map(t => t.id === updated.id ? { ...t, ...updated } : t));
      setEditTool(null);
    }
    setSubmitting(false);
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-foreground">业务工具管理</h1>
        <Button onClick={() => setOpen(true)}>{t("tools.create")}</Button>
      </div>

      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>名称</TableHead>
              <TableHead>编码</TableHead>
              <TableHead>描述</TableHead>
              <TableHead>类型</TableHead>
              <TableHead>风险等级</TableHead>
              <TableHead>操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tools.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground py-8">暂无工具，点击右上角新增</TableCell>
              </TableRow>
            )}
            {tools.map((tool) => (
              <TableRow key={tool.id}>
                <TableCell className="font-medium text-foreground">{tool.name}</TableCell>
                <TableCell className="text-muted-foreground font-mono text-xs">{tool.code}</TableCell>
                <TableCell className="text-muted-foreground text-sm max-w-[200px] truncate">{tool.description || "-"}</TableCell>
                <TableCell><Badge className={typeStyles[tool.type] || ""}>{typeLabels[tool.type] || tool.type}</Badge></TableCell>
                <TableCell><Badge className={riskStyles[tool.riskLevel] || ""}>{riskLabels[tool.riskLevel] || tool.riskLevel}</Badge></TableCell>
                <TableCell>
                  <Link href={`/admin/tools/${tool.id}`}>
                    <Button variant="ghost" size="sm">查看</Button>
                  </Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>新增工具</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>名称</Label>
              <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="如：航班搜索 API" />
            </div>
            <div className="space-y-2">
              <Label>编码</Label>
              <Input value={form.code} onChange={e => setForm(f => ({ ...f, code: e.target.value }))} placeholder="如：flight-search" />
            </div>
            <div className="space-y-2">
              <Label>类型</Label>
              <select className="w-full rounded-md border px-3 py-2 text-sm" value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
                <option value="http_api">HTTP API</option>
                <option value="database_query">数据库查询</option>
                <option value="function">函数</option>
                <option value="mock">Mock</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label>风险等级</Label>
              <select className="w-full rounded-md border px-3 py-2 text-sm" value={form.riskLevel} onChange={e => setForm(f => ({ ...f, riskLevel: e.target.value }))}>
                <option value="low">低</option>
                <option value="medium">中</option>
                <option value="high">高</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label>描述</Label>
              <Textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="工具功能描述..." rows={3} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>取消</Button>
            <Button onClick={handleCreate} disabled={!form.name || !form.code || submitting}>
              {submitting ? "创建中..." : "创建"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 编辑弹窗 */}
      <Dialog open={!!editTool} onOpenChange={(v) => { if (!v) setEditTool(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>编辑工具</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>名称</Label>
              <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label>编码</Label>
              <Input value={form.code} disabled className="opacity-60" />
            </div>
            <div className="space-y-2">
              <Label>类型</Label>
              <select className="w-full rounded-md border px-3 py-2 text-sm" value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
                <option value="http_api">HTTP API</option>
                <option value="database_query">数据库查询</option>
                <option value="function">函数</option>
                <option value="mock">Mock</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label>风险等级</Label>
              <select className="w-full rounded-md border px-3 py-2 text-sm" value={form.riskLevel} onChange={e => setForm(f => ({ ...f, riskLevel: e.target.value }))}>
                <option value="low">低</option>
                <option value="medium">中</option>
                <option value="high">高</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label>描述</Label>
              <Textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="工具功能描述..." rows={3} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditTool(null)}>取消</Button>
            <Button onClick={handleUpdate} disabled={submitting}>
              {submitting ? "保存中..." : "保存"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
