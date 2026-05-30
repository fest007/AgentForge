"use client";

import { useCallback, useEffect, useState } from "react";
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
import { useTranslations } from "@/i18n";

// 三种传输方式：stdio 走子进程 / sse 双通道 / streamable-http 单端点
const TRANSPORT_OPTIONS = [
  { value: "stdio", label: "stdio（子进程）" },
  { value: "sse", label: "SSE" },
  { value: "streamable-http", label: "Streamable HTTP" },
];

const STATUS_STYLES: Record<string, string> = {
  connected: "bg-green-100 text-green-800",
  disconnected: "bg-zinc-100 text-zinc-600",
  error: "bg-red-100 text-red-700",
};

const STATUS_LABELS: Record<string, string> = {
  connected: "已连接",
  disconnected: "未连接",
  error: "错误",
};

interface McpTool { name: string; description?: string; inputSchema?: unknown; }
interface McpResource { uri: string; name?: string; description?: string; mimeType?: string; }
interface McpPrompt { name: string; description?: string; arguments?: unknown[]; }

interface McpServer {
  id: string; name: string; code: string; description: string | null;
  transport: string; config: Record<string, unknown>;
  tools: McpTool[] | null; resources: McpResource[] | null; prompts: McpPrompt[] | null;
  enabled: boolean; status: string; lastError: string | null; lastPingAt: string | null;
  createdAt: string; updatedAt: string;
}

interface FormState {
  name: string;
  code: string;
  description: string;
  transport: string;
  // stdio
  command: string;
  args: string;
  envJson: string;
  cwd: string;
  // sse / streamable-http
  url: string;
  headersJson: string;
  enabled: boolean;
}

const EMPTY_FORM: FormState = {
  name: "",
  code: "",
  description: "",
  transport: "stdio",
  command: "",
  args: "",
  envJson: "",
  cwd: "",
  url: "",
  headersJson: "",
  enabled: true,
};

function configToForm(server: McpServer): FormState {
  const cfg = server.config || {};
  return {
    name: server.name,
    code: server.code,
    description: server.description ?? "",
    transport: server.transport,
    command: typeof cfg.command === "string" ? cfg.command : "",
    args: Array.isArray(cfg.args) ? (cfg.args as string[]).join(" ") : "",
    envJson: cfg.env ? JSON.stringify(cfg.env, null, 2) : "",
    cwd: typeof cfg.cwd === "string" ? cfg.cwd : "",
    url: typeof cfg.url === "string" ? cfg.url : "",
    headersJson: cfg.headers ? JSON.stringify(cfg.headers, null, 2) : "",
    enabled: server.enabled,
  };
}

function parseJsonOrEmpty(text: string): Record<string, unknown> | undefined {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  return JSON.parse(trimmed) as Record<string, unknown>;
}

function buildConfig(form: FormState): Record<string, unknown> {
  if (form.transport === "stdio") {
    const argv = form.args
      .split(/\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const cfg: Record<string, unknown> = { command: form.command };
    if (argv.length) cfg.args = argv;
    const env = parseJsonOrEmpty(form.envJson);
    if (env) cfg.env = env;
    if (form.cwd) cfg.cwd = form.cwd;
    return cfg;
  }
  // sse / streamable-http
  const cfg: Record<string, unknown> = { url: form.url };
  const headers = parseJsonOrEmpty(form.headersJson);
  if (headers) cfg.headers = headers;
  return cfg;
}

export default function McpServersPage() {
  const t = useTranslations("admin.mcpServers");
  const ct = useTranslations("common");

  const [servers, setServers] = useState<McpServer[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailServer, setDetailServer] = useState<McpServer | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ id: string; text: string; ok: boolean } | null>(null);

  const loadServers = useCallback(async () => {
    const res = await fetch("/api/admin/mcp-servers");
    if (res.ok) setServers(await res.json());
    setLoaded(true);
  }, []);

  useEffect(() => { void (async () => { await loadServers(); })(); }, [loadServers]);

  function openCreate() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setEditorOpen(true);
  }

  function openEdit(server: McpServer) {
    setEditingId(server.id);
    setForm(configToForm(server));
    setFormError(null);
    setEditorOpen(true);
  }

  function openDetail(server: McpServer) {
    setDetailServer(server);
    setDetailOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    let config: Record<string, unknown>;
    try {
      config = buildConfig(form);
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
        transport: form.transport,
        config,
        enabled: form.enabled,
      };
      const res = editingId
        ? await fetch(`/api/admin/mcp-servers/${editingId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await fetch("/api/admin/mcp-servers", {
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
      await loadServers();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(server: McpServer) {
    if (!confirm(`确认删除 MCP 服务「${server.name}」？`)) return;
    const res = await fetch(`/api/admin/mcp-servers/${server.id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data?.error || "删除失败");
      return;
    }
    await loadServers();
  }

  async function handleDiscover(server: McpServer) {
    setBusyId(server.id);
    setActionMessage(null);
    try {
      const res = await fetch(`/api/admin/mcp-servers/${server.id}/discover`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setActionMessage({ id: server.id, text: data?.detail || data?.error || "发现失败", ok: false });
        return;
      }
      const toolCount = Array.isArray(data?.tools) ? data.tools.length : 0;
      setActionMessage({ id: server.id, text: `已发现 ${toolCount} 个工具`, ok: true });
      await loadServers();
    } finally {
      setBusyId(null);
    }
  }

  async function handlePing(server: McpServer) {
    setBusyId(server.id);
    setActionMessage(null);
    try {
      const res = await fetch(`/api/admin/mcp-servers/${server.id}/ping`, { method: "POST" });
      const data = await res.json();
      const ok = res.ok && data?.ok !== false;
      setActionMessage({
        id: server.id,
        text: ok ? "连通正常" : data?.error || data?.detail || "连通失败",
        ok,
      });
      await loadServers();
    } finally {
      setBusyId(null);
    }
  }

  async function toggleEnabled(server: McpServer) {
    await fetch(`/api/admin/mcp-servers/${server.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !server.enabled }),
    });
    await loadServers();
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

      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{ct("name")}</TableHead>
              <TableHead>编码</TableHead>
              <TableHead>{t("transport")}</TableHead>
              <TableHead>{t("status")}</TableHead>
              <TableHead>工具/资源/Prompt</TableHead>
              <TableHead>最近 Ping</TableHead>
              <TableHead className="text-right">{ct("actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loaded && servers.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                  {ct("noData")}
                </TableCell>
              </TableRow>
            )}
            {servers.map((s) => {
              const tools = s.tools?.length ?? 0;
              const resources = s.resources?.length ?? 0;
              const prompts = s.prompts?.length ?? 0;
              const msg = actionMessage?.id === s.id ? actionMessage : null;
              return (
                <TableRow key={s.id}>
                  <TableCell className="font-medium">
                    <button onClick={() => openDetail(s)} className="hover:underline">{s.name}</button>
                    {s.description && (
                      <div className="text-xs text-muted-foreground mt-0.5 truncate max-w-md">{s.description}</div>
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{s.code}</TableCell>
                  <TableCell><Badge variant="outline">{s.transport}</Badge></TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1">
                      <Badge className={STATUS_STYLES[s.status] || ""}>
                        {STATUS_LABELS[s.status] || s.status}
                      </Badge>
                      {!s.enabled && <Badge variant="destructive">{ct("disabled")}</Badge>}
                      {s.lastError && (
                        <span className="text-xs text-red-600 truncate max-w-[200px]" title={s.lastError}>
                          {s.lastError}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {tools} / {resources} / {prompts}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {s.lastPingAt ? new Date(s.lastPingAt).toLocaleString("zh-CN") : "—"}
                  </TableCell>
                  <TableCell className="text-right space-x-1">
                    {msg && (
                      <span className={`text-xs mr-2 ${msg.ok ? "text-green-600" : "text-red-600"}`}>
                        {msg.text}
                      </span>
                    )}
                    <Button size="sm" variant="outline" onClick={() => handleDiscover(s)} disabled={busyId === s.id}>
                      {busyId === s.id ? "..." : t("discover")}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => handlePing(s)} disabled={busyId === s.id}>
                      {t("test")}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => openEdit(s)}>{ct("edit")}</Button>
                    <Button size="sm" variant="outline" onClick={() => toggleEnabled(s)}>
                      {s.enabled ? ct("disabled") : ct("enabled")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-red-600 border-red-200 hover:bg-red-50"
                      onClick={() => handleDelete(s)}
                    >
                      {ct("delete")}
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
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
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">编码</label>
                <Input
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  required
                  disabled={!!editingId}
                  placeholder="filesystem"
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

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">{t("transport")}</label>
                <select
                  value={form.transport}
                  onChange={(e) => setForm({ ...form, transport: e.target.value })}
                  className="w-full px-3 py-2 border rounded-md text-sm bg-white"
                  disabled={!!editingId}
                >
                  {TRANSPORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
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

            {form.transport === "stdio" ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">command</label>
                    <Input
                      value={form.command}
                      onChange={(e) => setForm({ ...form, command: e.target.value })}
                      placeholder="npx"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">args（空格分隔）</label>
                    <Input
                      value={form.args}
                      onChange={(e) => setForm({ ...form, args: e.target.value })}
                      placeholder="-y @modelcontextprotocol/server-filesystem /tmp"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">cwd（可选）</label>
                  <Input
                    value={form.cwd}
                    onChange={(e) => setForm({ ...form, cwd: e.target.value })}
                    placeholder="/Users/me/project"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">env（JSON，可选）</label>
                  <Textarea
                    value={form.envJson}
                    onChange={(e) => setForm({ ...form, envJson: e.target.value })}
                    rows={4}
                    className="font-mono text-xs"
                    placeholder={`{\n  "API_KEY": "..."\n}`}
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">URL</label>
                  <Input
                    type="url"
                    value={form.url}
                    onChange={(e) => setForm({ ...form, url: e.target.value })}
                    placeholder={
                      form.transport === "sse"
                        ? "https://example.com/mcp/sse"
                        : "https://example.com/mcp"
                    }
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">headers（JSON，可选）</label>
                  <Textarea
                    value={form.headersJson}
                    onChange={(e) => setForm({ ...form, headersJson: e.target.value })}
                    rows={4}
                    className="font-mono text-xs"
                    placeholder={`{\n  "Authorization": "Bearer ..."\n}`}
                  />
                </div>
              </div>
            )}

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

      <Sheet open={detailOpen} onOpenChange={(open) => { if (!open) setDetailOpen(false); }}>
        <SheetContent className="sm:max-w-xl overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{detailServer?.name}</SheetTitle>
            <SheetDescription className="font-mono text-xs">
              {detailServer?.code} · {detailServer?.transport}
            </SheetDescription>
          </SheetHeader>
          {detailServer && (
            <div className="p-4 space-y-4 text-sm">
              <div>
                <div className="text-xs text-muted-foreground mb-1">{t("status")}</div>
                <Badge className={STATUS_STYLES[detailServer.status] || ""}>
                  {STATUS_LABELS[detailServer.status] || detailServer.status}
                </Badge>
                {detailServer.lastError && (
                  <div className="text-xs text-red-600 mt-1">{detailServer.lastError}</div>
                )}
              </div>
              <div>
                <div className="text-xs text-muted-foreground mb-1">配置</div>
                <pre className="text-xs bg-muted p-3 rounded-md overflow-x-auto whitespace-pre-wrap break-words">
                  {JSON.stringify(detailServer.config, null, 2)}
                </pre>
              </div>
              <div>
                <div className="text-xs text-muted-foreground mb-1">
                  工具（{detailServer.tools?.length ?? 0}）
                </div>
                {detailServer.tools && detailServer.tools.length > 0 ? (
                  <div className="space-y-2">
                    {detailServer.tools.map((tool) => (
                      <div key={tool.name} className="border rounded-md p-2">
                        <div className="font-mono text-xs font-medium">{tool.name}</div>
                        {tool.description && (
                          <div className="text-xs text-muted-foreground mt-0.5">{tool.description}</div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-muted-foreground">尚未发现工具，点列表中的「{t("discover")}」</div>
                )}
              </div>
              {detailServer.resources && detailServer.resources.length > 0 && (
                <div>
                  <div className="text-xs text-muted-foreground mb-1">资源（{detailServer.resources.length}）</div>
                  <div className="space-y-1">
                    {detailServer.resources.map((r) => (
                      <div key={r.uri} className="font-mono text-xs">
                        {r.name || r.uri}
                        {r.mimeType && <span className="text-muted-foreground"> · {r.mimeType}</span>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {detailServer.prompts && detailServer.prompts.length > 0 && (
                <div>
                  <div className="text-xs text-muted-foreground mb-1">Prompts（{detailServer.prompts.length}）</div>
                  <div className="space-y-1">
                    {detailServer.prompts.map((p) => (
                      <div key={p.name} className="text-xs">
                        <span className="font-mono font-medium">{p.name}</span>
                        {p.description && <span className="text-muted-foreground"> · {p.description}</span>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
