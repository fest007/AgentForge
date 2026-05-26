"use client";

import { useState, useEffect } from "react";
import { useTranslations } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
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
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

interface KBItem {
  id: string;
  name: string;
  code: string;
  description?: string;
  type: string;
  _count?: { documents: number };
  createdAt: string;
}

const typeStyles: Record<string, string> = {
  FAQ: "bg-blue-100 text-blue-800",
  rules: "bg-purple-100 text-purple-800",
  document: "bg-green-100 text-green-800",
};
const typeLabels: Record<string, string> = { FAQ: "FAQ", rules: "规则", document: "文档" };

export default function KnowledgeBasesPage() {
  const t = useTranslations("admin");
  const [items, setItems] = useState<KBItem[]>([]);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<KBItem | null>(null);
  const [form, setForm] = useState({ name: "", code: "", type: "FAQ", description: "" });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch("/api/admin/knowledge-bases").then(r => r.json()).then(setItems);
  }, []);

  async function handleCreate() {
    setSubmitting(true);
    const res = await fetch("/api/admin/knowledge-bases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, config: {} }),
    });
    if (res.ok) {
      const newItem = await res.json();
      setItems(prev => [newItem, ...prev]);
      setOpen(false);
      setForm({ name: "", code: "", type: "FAQ", description: "" });
    }
    setSubmitting(false);
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-foreground">{t("knowledgeBases.title")}</h1>
        <Button onClick={() => setOpen(true)}>{t("knowledgeBases.create")}</Button>
      </div>

      {items.length === 0 && (
        <p className="text-center text-muted-foreground py-12">暂无知识库，点击右上角新建</p>
      )}

      <div className="grid grid-cols-3 gap-4">
        {items.map((kb) => (
          <Card key={kb.id} className="hover:ring-2 hover:ring-primary/20 transition-all cursor-pointer" onClick={() => setSelected(kb)}>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span>{kb.name}</span>
                <Badge className={typeStyles[kb.type] || "bg-zinc-100 text-zinc-600"}>{typeLabels[kb.type] || kb.type}</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="space-y-2 text-sm">
                {kb.description && (
                  <div>
                    <dt className="text-muted-foreground">描述</dt>
                    <dd className="text-foreground">{kb.description}</dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">文档数</dt>
                  <dd className="font-medium text-foreground">{kb._count?.documents ?? 0}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">编码</dt>
                  <dd className="font-mono text-xs text-muted-foreground">{kb.code}</dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>新建知识库</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>名称</Label>
              <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="如：产品FAQ" />
            </div>
            <div className="space-y-2">
              <Label>编码</Label>
              <Input value={form.code} onChange={e => setForm(f => ({ ...f, code: e.target.value }))} placeholder="如：product-faq" />
            </div>
            <div className="space-y-2">
              <Label>类型</Label>
              <select className="w-full rounded-md border px-3 py-2 text-sm" value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
                <option value="FAQ">FAQ</option>
                <option value="rules">规则</option>
                <option value="document">文档</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label>描述</Label>
              <Textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="知识库用途描述..." rows={3} />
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

      <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{selected?.name}</SheetTitle>
          </SheetHeader>
          <div className="p-4 space-y-4">
            <div className="text-sm space-y-2">
              <div><span className="text-muted-foreground">编码：</span>{selected?.code}</div>
              <div><span className="text-muted-foreground">类型：</span>{typeLabels[selected?.type || ""] || selected?.type}</div>
              {selected?.description && <div><span className="text-muted-foreground">描述：</span>{selected.description}</div>}
              <div><span className="text-muted-foreground">文档数：</span>{selected?._count?.documents ?? 0}</div>
            </div>
            <div className="border-t pt-4">
              <p className="text-sm text-muted-foreground">文档上传和管理功能开发中。</p>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
