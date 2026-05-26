"use client";

import { useState, useEffect } from "react";
import { useTranslations } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";

interface PromptItem {
  id: string;
  name: string;
  code: string;
  content: string;
  status: string;
  domainId?: string;
  updatedAt: string;
}

const statusLabels: Record<string, string> = { published: "已发布", draft: "草稿", disabled: "已禁用" };
const statusStyles: Record<string, string> = { published: "bg-green-100 text-green-800", draft: "bg-yellow-100 text-yellow-800", disabled: "bg-zinc-100 text-zinc-600" };

export default function PromptsPage() {
  const t = useTranslations("admin");
  const [prompts, setPrompts] = useState<PromptItem[]>([]);
  const [selected, setSelected] = useState<PromptItem | null>(null);
  const [editContent, setEditContent] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/admin/prompts").then(r => r.json()).then(setPrompts);
  }, []);

  function handleSelect(p: PromptItem) {
    setSelected(p);
    setEditContent(p.content);
    setEditing(false);
  }

  async function handleSave() {
    if (!selected) return;
    setSaving(true);
    const res = await fetch(`/api/admin/prompts/${selected.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: editContent }),
    });
    if (res.ok) {
      const updated = await res.json();
      setPrompts(prev => prev.map(p => p.id === updated.id ? updated : p));
      setSelected(updated);
      setEditing(false);
    }
    setSaving(false);
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-foreground">{t("prompts.title")}</h1>
      </div>

      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>名称</TableHead>
              <TableHead>编码</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>更新时间</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {prompts.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="text-center text-muted-foreground py-8">暂无提示词</TableCell>
              </TableRow>
            )}
            {prompts.map((prompt) => (
              <TableRow key={prompt.id} className="cursor-pointer" onClick={() => handleSelect(prompt)}>
                <TableCell className="font-medium text-foreground">{prompt.name}</TableCell>
                <TableCell className="text-muted-foreground font-mono text-xs">{prompt.code}</TableCell>
                <TableCell><Badge className={statusStyles[prompt.status] || ""}>{statusLabels[prompt.status] || prompt.status}</Badge></TableCell>
                <TableCell className="text-muted-foreground">{new Date(prompt.updatedAt).toLocaleString("zh-CN")}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Sheet open={!!selected} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <SheetContent className="sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>{selected?.name}</SheetTitle>
            <SheetDescription>{selected?.code}</SheetDescription>
          </SheetHeader>
          <div className="p-4 space-y-4">
            {editing ? (
              <>
                <Textarea
                  value={editContent}
                  onChange={e => setEditContent(e.target.value)}
                  rows={16}
                  className="font-mono text-sm"
                />
                <div className="flex gap-2">
                  <Button onClick={handleSave} disabled={saving} size="sm">
                    {saving ? "保存中..." : "保存"}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => { setEditing(false); setEditContent(selected?.content || ""); }}>
                    取消
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="rounded-md bg-muted p-4">
                  <pre className="text-sm text-foreground whitespace-pre-wrap font-mono">{selected?.content}</pre>
                </div>
                <Button variant="outline" size="sm" onClick={() => setEditing(true)}>编辑</Button>
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
