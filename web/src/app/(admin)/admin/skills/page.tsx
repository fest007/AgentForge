"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from "@/components/ui/table";
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription,
} from "@/components/ui/sheet";

// 不同技能类型对应的 definition 默认骨架
// 字段命名必须与 agent-service 端 skills/executor.py 的契约保持一致：
//   prompt   → { template, model, temperature }
//   chain    → { steps: [{ id, type, config }], outputRef? }
//   workflow → { workflowId }
// 历史上这里曾是 promptCode/workflowCode/args 等错名，导致默认创建的技能无法执行。
const TYPE_TEMPLATES: Record<string, Record<string, unknown>> = {
  prompt: { template: "", model: "gpt-4o-mini", temperature: 0.7 },
  chain: {
    steps: [
      { id: "step1", type: "tool", config: { toolCode: "", input: {} } },
    ],
    outputRef: "",
  },
  workflow: { workflowId: "" },
};

const TYPE_LABELS: Record<string, string> = {
  prompt: "Prompt",
  chain: "Chain",
  workflow: "Workflow",
};

type SkillType = "prompt" | "chain" | "workflow";

interface Skill {
  id: string;
  name: string;
  code: string;
  description: string | null;
  category: string;
  type: SkillType;
  definition: Record<string, unknown>;
  inputSchema: Record<string, unknown> | null;
  outputSchema: Record<string, unknown> | null;
  config: Record<string, unknown> | null;
  enabled: boolean;
  builtIn: boolean;
  createdAt: string;
  updatedAt: string;
}

interface FormState {
  name: string;
  code: string;
  description: string;
  category: string;
  type: SkillType;
  definition: string;
  inputSchema: string;
  outputSchema: string;
  config: string;
  enabled: boolean;
}

const EMPTY_FORM: FormState = {
  name: "",
  code: "",
  description: "",
  category: "general",
  type: "prompt",
  definition: JSON.stringify(TYPE_TEMPLATES.prompt, null, 2),
  inputSchema: "",
  outputSchema: "",
  config: "",
  enabled: true,
};

// 把字符串解析成 JSON，空串视为 null
function parseJsonOrNull(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed) return null;
  return JSON.parse(trimmed);
}

function stringifyOrEmpty(value: unknown): string {
  if (value === null || value === undefined) return "";
  return JSON.stringify(value, null, 2);
}

export default function SkillsPage() {
  const t = useTranslations("admin.skills");
  const ct = useTranslations("common");

  const [skills, setSkills] = useState<Skill[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [filterType, setFilterType] = useState<string>("");
  const [filterCategory, setFilterCategory] = useState<string>("");

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [testOpen, setTestOpen] = useState(false);
  const [testSkill, setTestSkill] = useState<Skill | null>(null);
  const [testInput, setTestInput] = useState("{}");
  const [testRunning, setTestRunning] = useState(false);
  const [testResult, setTestResult] = useState<unknown>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const loadSkills = useCallback(async () => {
    const params = new URLSearchParams();
    if (filterCategory) params.set("category", filterCategory);
    if (filterType) params.set("type", filterType);
    const qs = params.toString();
    const res = await fetch(`/api/admin/skills${qs ? `?${qs}` : ""}`);
    if (res.ok) setSkills(await res.json());
    setLoaded(true);
  }, [filterCategory, filterType]);

  useEffect(() => {
    void (async () => { await loadSkills(); })();
  }, [loadSkills]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    skills.forEach((s) => s.category && set.add(s.category));
    return Array.from(set).sort();
  }, [skills]);

  function openCreate() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setEditorOpen(true);
  }

  function openEdit(skill: Skill) {
    setEditingId(skill.id);
    setForm({
      name: skill.name,
      code: skill.code,
      description: skill.description ?? "",
      category: skill.category,
      type: skill.type,
      definition: stringifyOrEmpty(skill.definition) || "{}",
      inputSchema: stringifyOrEmpty(skill.inputSchema),
      outputSchema: stringifyOrEmpty(skill.outputSchema),
      config: stringifyOrEmpty(skill.config),
      enabled: skill.enabled,
    });
    setFormError(null);
    setEditorOpen(true);
  }

  function changeType(next: SkillType) {
    // 切换类型时，如果当前 definition 还是模板默认值，则自动替换为新模板
    const currentTemplateJson = JSON.stringify(TYPE_TEMPLATES[form.type] ?? {}, null, 2);
    const isStillDefault = form.definition.trim() === currentTemplateJson.trim();
    setForm((prev) => ({
      ...prev,
      type: next,
      definition: isStillDefault ? JSON.stringify(TYPE_TEMPLATES[next] ?? {}, null, 2) : prev.definition,
    }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    let definition: unknown;
    let inputSchema: unknown;
    let outputSchema: unknown;
    let config: unknown;
    try {
      definition = parseJsonOrNull(form.definition) ?? {};
      inputSchema = parseJsonOrNull(form.inputSchema);
      outputSchema = parseJsonOrNull(form.outputSchema);
      config = parseJsonOrNull(form.config);
    } catch (err) {
      setFormError("JSON 解析失败：" + (err instanceof Error ? err.message : String(err)));
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name,
        code: form.code,
        description: form.description || null,
        category: form.category || "general",
        type: form.type,
        definition,
        inputSchema,
        outputSchema,
        config,
        enabled: form.enabled,
      };
      const res = editingId
        ? await fetch(`/api/admin/skills/${editingId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await fetch("/api/admin/skills", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data?.error || "保存失败");
        return;
      }
      setEditorOpen(false);
      setEditingId(null);
      await loadSkills();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(skill: Skill) {
    if (skill.builtIn) {
      alert("内置技能禁止删除，请改为禁用");
      return;
    }
    if (!confirm(`确认删除技能「${skill.name}」？`)) return;
    const res = await fetch(`/api/admin/skills/${skill.id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data?.error || "删除失败");
      return;
    }
    await loadSkills();
  }

  async function toggleEnabled(skill: Skill) {
    await fetch(`/api/admin/skills/${skill.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !skill.enabled }),
    });
    await loadSkills();
  }

  function openTest(skill: Skill) {
    setTestSkill(skill);
    setTestInput("{}");
    setTestResult(null);
    setTestError(null);
    setTestOpen(true);
  }

  async function runTest() {
    if (!testSkill) return;
    setTestRunning(true);
    setTestError(null);
    setTestResult(null);
    try {
      let input: unknown = {};
      try {
        input = parseJsonOrNull(testInput) ?? {};
      } catch (err) {
        setTestError("输入 JSON 解析失败：" + (err instanceof Error ? err.message : String(err)));
        return;
      }
      const res = await fetch(`/api/admin/skills/${testSkill.id}/execute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skillCode: testSkill.code, input }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTestError(data?.error || "执行失败");
        return;
      }
      setTestResult(data);
    } finally {
      setTestRunning(false);
    }
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground mt-1">{t("subtitle")}</p>
        </div>
        <Button onClick={openCreate}>{t("create")}</Button>
      </div>

      <div className="flex items-center gap-3">
        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="px-3 py-2 border rounded-md text-sm bg-white"
        >
          <option value="">全部类型</option>
          <option value="prompt">Prompt</option>
          <option value="chain">Chain</option>
          <option value="workflow">Workflow</option>
        </select>
        <select
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
          className="px-3 py-2 border rounded-md text-sm bg-white"
        >
          <option value="">全部分类</option>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{ct("name")}</TableHead>
              <TableHead>编码</TableHead>
              <TableHead>{t("type")}</TableHead>
              <TableHead>{t("category")}</TableHead>
              <TableHead>{ct("status")}</TableHead>
              <TableHead>{ct("updatedAt")}</TableHead>
              <TableHead className="text-right">{ct("actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loaded && skills.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                  {ct("noData")}
                </TableCell>
              </TableRow>
            )}
            {skills.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="font-medium">
                  <div className="flex items-center gap-2">
                    <span>{s.name}</span>
                    {s.builtIn && <Badge variant="secondary">内置</Badge>}
                  </div>
                  {s.description && (
                    <div className="text-xs text-muted-foreground mt-0.5 truncate max-w-md">{s.description}</div>
                  )}
                </TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">{s.code}</TableCell>
                <TableCell>
                  <Badge variant="outline">{TYPE_LABELS[s.type] || s.type}</Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">{s.category}</TableCell>
                <TableCell>
                  <Badge className={s.enabled ? "bg-green-100 text-green-800" : "bg-zinc-100 text-zinc-600"}>
                    {s.enabled ? ct("enabled") : ct("disabled")}
                  </Badge>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {new Date(s.updatedAt).toLocaleString("zh-CN")}
                </TableCell>
                <TableCell className="text-right space-x-1">
                  <Button size="sm" variant="outline" onClick={() => openTest(s)}>
                    {t("test")}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => openEdit(s)}>
                    {ct("edit")}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => toggleEnabled(s)}>
                    {s.enabled ? ct("disabled") : ct("enabled")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-red-600 border-red-200 hover:bg-red-50"
                    onClick={() => handleDelete(s)}
                    disabled={s.builtIn}
                  >
                    {ct("delete")}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Sheet open={editorOpen} onOpenChange={(open) => { if (!open) setEditorOpen(false); }}>
        <SheetContent className="sm:max-w-2xl overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{editingId ? ct("edit") : ct("create")} · {t("title")}</SheetTitle>
            <SheetDescription>{t("subtitle")}</SheetDescription>
          </SheetHeader>
          <form onSubmit={handleSubmit} className="p-4 space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">{ct("name")}</label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">编码</label>
                <Input
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  required
                  disabled={!!editingId}
                  placeholder="travel_plan_basic"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium">{ct("description")}</label>
              <Textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                rows={2}
              />
            </div>

            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">{t("type")}</label>
                <select
                  value={form.type}
                  onChange={(e) => changeType(e.target.value as SkillType)}
                  className="w-full px-3 py-2 border rounded-md text-sm bg-white"
                >
                  <option value="prompt">Prompt</option>
                  <option value="chain">Chain</option>
                  <option value="workflow">Workflow</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">{t("category")}</label>
                <Input
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  placeholder="general"
                />
              </div>
              <div className="flex items-end">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={form.enabled}
                    onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                    className="rounded"
                  />
                  {ct("enabled")}
                </label>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium">{t("definition")} (JSON)</label>
              <Textarea
                value={form.definition}
                onChange={(e) => setForm({ ...form, definition: e.target.value })}
                rows={10}
                className="font-mono text-xs"
              />
              <p className="text-xs text-muted-foreground">
                Prompt：{`{ template, model, temperature }`} · Chain：{`{ steps: [{ id, type, config }], outputRef? }`} · Workflow：{`{ workflowId }`}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Chain step.type 取值：<code>tool</code>（config: {`{ toolCode, input }`}）、<code>prompt</code>（config: {`{ template, model?, temperature? }`}）、<code>knowledge_retrieval</code>（config: {`{ knowledgeBaseIds, query, topK?, threshold?, rerankEnabled? }`}）。
              </p>
            </div>

            <details className="space-y-1.5">
              <summary className="text-sm font-medium cursor-pointer select-none">高级（可选）</summary>
              <div className="grid grid-cols-2 gap-4 pt-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">inputSchema (JSON)</label>
                  <Textarea
                    value={form.inputSchema}
                    onChange={(e) => setForm({ ...form, inputSchema: e.target.value })}
                    rows={6}
                    className="font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">outputSchema (JSON)</label>
                  <Textarea
                    value={form.outputSchema}
                    onChange={(e) => setForm({ ...form, outputSchema: e.target.value })}
                    rows={6}
                    className="font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5 col-span-2">
                  <label className="text-xs font-medium">config (JSON)</label>
                  <Textarea
                    value={form.config}
                    onChange={(e) => setForm({ ...form, config: e.target.value })}
                    rows={4}
                    className="font-mono text-xs"
                  />
                </div>
              </div>
            </details>

            {formError && (
              <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md p-2">
                {formError}
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <Button type="submit" disabled={saving}>
                {saving ? ct("loading") : ct("save")}
              </Button>
              <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>
                {ct("cancel")}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>

      <Sheet open={testOpen} onOpenChange={(open) => { if (!open) setTestOpen(false); }}>
        <SheetContent className="sm:max-w-xl overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{t("test")} · {testSkill?.name}</SheetTitle>
            <SheetDescription className="font-mono text-xs">{testSkill?.code}</SheetDescription>
          </SheetHeader>
          <div className="p-4 space-y-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">输入 (JSON)</label>
              <Textarea
                value={testInput}
                onChange={(e) => setTestInput(e.target.value)}
                rows={8}
                className="font-mono text-xs"
              />
            </div>
            <div className="flex gap-2">
              <Button onClick={runTest} disabled={testRunning}>
                {testRunning ? "执行中..." : "运行"}
              </Button>
              <Button variant="outline" onClick={() => setTestOpen(false)}>
                {ct("cancel")}
              </Button>
            </div>
            {testError && (
              <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md p-2">
                {testError}
              </div>
            )}
            {testResult !== null && (
              <div className="space-y-1.5">
                <label className="text-sm font-medium">结果</label>
                <pre className="text-xs bg-muted p-3 rounded-md overflow-x-auto whitespace-pre-wrap break-words">
                  {JSON.stringify(testResult, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
