"use client";

import { useState, useEffect } from "react";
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

interface UIToolItem {
  id: string;
  name: string;
  code: string;
  type: string;
  category: string;
  description: string | null;
  enabled: boolean;
  builtIn: boolean;
  config: Record<string, unknown> | null;
  inputSchema: Record<string, unknown>;
}

export default function UIToolsPage() {
  const [tools, setTools] = useState<UIToolItem[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", code: "", description: "", componentName: "" });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/admin/tools?category=ui_component");
        setTools(await res.json());
      } catch { /* 静默失败 */ }
    })();
  }, []);

  async function handleCreate() {
    setSubmitting(true);
    const res = await fetch("/api/admin/tools", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: form.name,
        code: form.code,
        type: "ui_component",
        category: "ui_component",
        description: form.description,
        inputSchema: {},
        config: { componentName: form.componentName || form.code },
      }),
    });
    if (res.ok) {
      const newTool = await res.json();
      setTools((prev) => [newTool, ...prev]);
      setOpen(false);
      setForm({ name: "", code: "", description: "", componentName: "" });
    }
    setSubmitting(false);
  }

  async function handleToggleEnabled(tool: UIToolItem) {
    const res = await fetch(`/api/admin/tools/${tool.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !tool.enabled }),
    });
    if (res.ok) {
      setTools((prev) =>
        prev.map((t) => (t.id === tool.id ? { ...t, enabled: !t.enabled } : t))
      );
    }
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-foreground">UI 工具管理</h1>
          <p className="text-sm text-muted-foreground mt-1">管理前端交互组件工具，如追问澄清、确认弹窗等</p>
        </div>
        <Button onClick={() => setOpen(true)}>新增 UI 工具</Button>
      </div>

      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>名称</TableHead>
              <TableHead>编码</TableHead>
              <TableHead>描述</TableHead>
              <TableHead>组件名</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tools.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                  暂无 UI 工具
                </TableCell>
              </TableRow>
            )}
            {tools.map((tool) => (
              <TableRow key={tool.id}>
                <TableCell className="font-medium text-foreground">
                  {tool.name}
                  {tool.builtIn && (
                    <Badge className="ml-2 bg-zinc-100 text-zinc-600">系统内置</Badge>
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground font-mono text-xs">{tool.code}</TableCell>
                <TableCell className="text-muted-foreground text-sm max-w-[200px] truncate">
                  {tool.description || "-"}
                </TableCell>
                <TableCell className="text-muted-foreground font-mono text-xs">
                  {(tool.config as Record<string, unknown>)?.componentName as string || "-"}
                </TableCell>
                <TableCell>
                  <Badge className={tool.enabled ? "bg-green-100 text-green-800" : "bg-zinc-100 text-zinc-600"}>
                    {tool.enabled ? "已启用" : "已禁用"}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Link href={`/admin/tools/${tool.id}`}>
                    <Button variant="ghost" size="sm">查看</Button>
                  </Link>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleToggleEnabled(tool)}
                  >
                    {tool.enabled ? "禁用" : "启用"}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>新增 UI 工具</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>名称</Label>
              <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="如：确认弹窗" />
            </div>
            <div className="space-y-2">
              <Label>编码</Label>
              <Input value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} placeholder="如：request_confirmation" />
            </div>
            <div className="space-y-2">
              <Label>前端组件名</Label>
              <Input value={form.componentName} onChange={(e) => setForm((f) => ({ ...f, componentName: e.target.value }))} placeholder="如：confirmation（留空则使用编码）" />
            </div>
            <div className="space-y-2">
              <Label>描述</Label>
              <Textarea value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="工具功能描述..." rows={3} />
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
    </div>
  );
}
