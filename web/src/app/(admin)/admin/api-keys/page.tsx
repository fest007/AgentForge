/**
 * API Key 管理页 — 列出 / 创建 / 编辑 / 轮换 / 删除 / 查看调用日志。
 * Plain key 仅在创建和轮换时返回一次，UI 弹窗展示后即不可再获取。
 */
"use client";

import { useEffect, useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";

interface ApiKey {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  workflowIds: string[];
  domainCodes: string[];
  rateLimit: number;
  enabled: boolean;
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface CallLog {
  id: string;
  endpoint: string;
  method: string;
  statusCode: number;
  durationMs: number;
  workflowId: string | null;
  errorMessage: string | null;
  ipAddress: string | null;
  createdAt: string;
}

interface FormState {
  name: string;
  scopes: string[];
  workflowIds: string[];
  domainCodesText: string;
  rateLimit: number;
  enabled: boolean;
  expiresAt: string;
}

const EMPTY_FORM: FormState = {
  name: "",
  scopes: ["workflow:execute"],
  workflowIds: [],
  domainCodesText: "",
  rateLimit: 100,
  enabled: true,
  expiresAt: "",
};

const ALL_SCOPES = ["workflow:execute", "workflow:read", "*"];

interface WorkflowOption {
  id: string;
  code: string;
  name: string;
}

export default function ApiKeysPage() {
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<ApiKey | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [plainKey, setPlainKey] = useState<{ key: string; name: string } | null>(null);
  const [logsOpen, setLogsOpen] = useState(false);
  const [logs, setLogs] = useState<CallLog[]>([]);
  const [logsKeyName, setLogsKeyName] = useState("");
  const [workflows, setWorkflows] = useState<WorkflowOption[]>([]);

  const fetchKeys = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/api-keys");
      const data = await res.json();
      setKeys(Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await fetchKeys();
      try {
        const res = await fetch("/api/admin/workflows");
        const data = await res.json();
        setWorkflows(Array.isArray(data) ? data : []);
      } catch { /* 静默失败 */ }
    })();
  }, [fetchKeys]);
  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setEditorOpen(true);
  }

  function openEdit(key: ApiKey) {
    setEditing(key);
    setForm({
      name: key.name,
      scopes: key.scopes,
      workflowIds: key.workflowIds,
      domainCodesText: (key.domainCodes || []).join(","),
      rateLimit: key.rateLimit,
      enabled: key.enabled,
      expiresAt: key.expiresAt ? key.expiresAt.slice(0, 10) : "",
    });
    setEditorOpen(true);
  }

  async function handleSubmit() {
    if (!form.name.trim()) {
      alert("请填写名称");
      return;
    }
    const payload = {
      name: form.name,
      scopes: form.scopes,
      workflowIds: form.workflowIds,
      domainCodes: form.domainCodesText.split(",").map((s) => s.trim()).filter(Boolean),
      rateLimit: form.rateLimit,
      enabled: form.enabled,
      expiresAt: form.expiresAt || null,
    };
    const url = editing ? `/api/admin/api-keys/${editing.id}` : "/api/admin/api-keys";
    const method = editing ? "PATCH" : "POST";
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(err.error || "保存失败");
      return;
    }
    const data = await res.json();
    if (!editing && data.plainKey) {
      setPlainKey({ key: data.plainKey, name: data.name });
    }
    setEditorOpen(false);
    await fetchKeys();
  }
  async function handleDelete(key: ApiKey) {
    if (!confirm(`确定删除 API Key “${key.name}”？此操作不可恢复，且会一并清空调用日志。`)) return;
    const res = await fetch(`/api/admin/api-keys/${key.id}`, { method: "DELETE" });
    if (!res.ok) {
      alert("删除失败");
      return;
    }
    await fetchKeys();
  }

  async function handleRotate(key: ApiKey) {
    if (!confirm(`轮换后旧 Key 立即失效，确定继续？`)) return;
    const res = await fetch(`/api/admin/api-keys/${key.id}/rotate`, { method: "POST" });
    if (!res.ok) {
      alert("轮换失败");
      return;
    }
    const data = await res.json();
    if (data.plainKey) {
      setPlainKey({ key: data.plainKey, name: data.name });
    }
    await fetchKeys();
  }

  async function toggleEnabled(key: ApiKey) {
    await fetch(`/api/admin/api-keys/${key.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !key.enabled }),
    });
    await fetchKeys();
  }

  async function openLogs(key: ApiKey) {
    setLogsKeyName(key.name);
    setLogsOpen(true);
    const res = await fetch(`/api/admin/api-keys/${key.id}/logs?limit=100`);
    const data = await res.json();
    setLogs(data?.items || []);
  }

  function toggleScope(scope: string) {
    setForm((f) => ({
      ...f,
      scopes: f.scopes.includes(scope)
        ? f.scopes.filter((s) => s !== scope)
        : [...f.scopes, scope],
    }));
  }

  function toggleWorkflow(id: string) {
    setForm((f) => ({
      ...f,
      workflowIds: f.workflowIds.includes(id)
        ? f.workflowIds.filter((w) => w !== id)
        : [...f.workflowIds, id],
    }));
  }
  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">API Key 管理</h1>
          <p className="text-sm text-zinc-600 mt-1">
            为外部系统签发 Key，限定可访问的工作流、域和调用频率。
          </p>
        </div>
        <Button onClick={openCreate}>新建 API Key</Button>
      </div>

      <div className="rounded-lg border border-zinc-200 overflow-hidden bg-white">
        <table className="w-full text-sm">
          <thead className="bg-zinc-100 text-zinc-700 text-xs">
            <tr>
              <th className="text-left px-3 py-2">名称 / 前缀</th>
              <th className="text-left px-3 py-2">Scopes</th>
              <th className="text-left px-3 py-2">速率（/min）</th>
              <th className="text-left px-3 py-2">状态</th>
              <th className="text-left px-3 py-2">最近使用</th>
              <th className="text-right px-3 py-2">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200">
            {loading ? (
              <tr><td colSpan={6} className="px-3 py-6 text-center text-zinc-500">加载中…</td></tr>
            ) : keys.length === 0 ? (
              <tr><td colSpan={6} className="px-3 py-6 text-center text-zinc-500">尚未创建任何 API Key</td></tr>
            ) : (
              keys.map((k) => (
                <tr key={k.id} className="text-zinc-800 hover:bg-zinc-50">
                  <td className="px-3 py-2">
                    <div className="font-medium">{k.name}</div>
                    <div className="text-[10px] text-zinc-500 font-mono">{k.prefix}…</div>
                  </td>
                  <td className="px-3 py-2 text-xs text-zinc-700">{(k.scopes || []).join(", ")}</td>
                  <td className="px-3 py-2 text-xs">{k.rateLimit}</td>
                  <td className="px-3 py-2">
                    <button
                      onClick={() => toggleEnabled(k)}
                      className={`text-[10px] px-2 py-0.5 rounded font-medium ${k.enabled ? "bg-emerald-100 text-emerald-700" : "bg-zinc-200 text-zinc-600"}`}
                    >
                      {k.enabled ? "已启用" : "已禁用"}
                    </button>
                  </td>
                  <td className="px-3 py-2 text-xs text-zinc-600">
                    {k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString() : "-"}
                  </td>
                  <td className="px-3 py-2 text-right space-x-2">
                    <button onClick={() => openLogs(k)} className="text-xs text-blue-600 hover:underline">日志</button>
                    <button onClick={() => openEdit(k)} className="text-xs text-zinc-700 hover:underline">编辑</button>
                    <button onClick={() => handleRotate(k)} className="text-xs text-amber-600 hover:underline">轮换</button>
                    <button onClick={() => handleDelete(k)} className="text-xs text-red-600 hover:underline">删除</button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {/* 编辑器 Sheet */}
      <Sheet open={editorOpen} onOpenChange={setEditorOpen}>
        <SheetContent className="bg-white border-zinc-200 text-zinc-900 w-[500px] sm:max-w-[500px] overflow-y-auto">
          <SheetHeader>
            <SheetTitle className="text-zinc-900">{editing ? "编辑 API Key" : "新建 API Key"}</SheetTitle>
            <SheetDescription className="text-zinc-600">
              {editing ? "修改元数据；如需轮换 Key，请在列表中点击“轮换”。" : "创建后会一次性显示明文 Key，请立即妥善保存。"}
            </SheetDescription>
          </SheetHeader>
          <div className="space-y-4 mt-4">
            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-700">名称</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-700">权限范围（Scopes）</Label>
              <div className="space-y-1">
                {ALL_SCOPES.map((scope) => (
                  <label key={scope} className="flex items-center gap-2 text-xs text-zinc-800 cursor-pointer">
                    <input type="checkbox" checked={form.scopes.includes(scope)} onChange={() => toggleScope(scope)} className="rounded border-zinc-300" />
                    <span className="font-mono">{scope}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-700">允许调用的工作流（不勾选 = 不限制）</Label>
              <div className="max-h-40 overflow-y-auto space-y-1 border border-zinc-200 rounded-md p-2 bg-zinc-50">
                {workflows.length === 0 ? (
                  <p className="text-[10px] text-zinc-500">暂无工作流</p>
                ) : workflows.map((w) => (
                  <label key={w.id} className="flex items-center gap-2 text-xs text-zinc-800 cursor-pointer">
                    <input type="checkbox" checked={form.workflowIds.includes(w.id)} onChange={() => toggleWorkflow(w.id)} className="rounded border-zinc-300" />
                    <span>{w.name}</span>
                    <span className="text-[10px] text-zinc-500 font-mono ml-auto">{w.code}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-700">域限制（逗号分隔，留空 = 不限制）</Label>
              <Input value={form.domainCodesText} onChange={(e) => setForm({ ...form, domainCodesText: e.target.value })} placeholder="domain_a, domain_b" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs text-zinc-700">速率（次/分钟）</Label>
                <Input type="number" min={1} value={form.rateLimit} onChange={(e) => setForm({ ...form, rateLimit: parseInt(e.target.value) || 100 })} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-zinc-700">过期日期（可选）</Label>
                <Input type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-zinc-800 cursor-pointer">
              <input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} className="rounded border-zinc-300" />
              启用
            </label>
            <div className="flex justify-end gap-2 pt-3">
              <Button variant="outline" onClick={() => setEditorOpen(false)}>取消</Button>
              <Button onClick={handleSubmit}>{editing ? "保存" : "创建"}</Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
      {/* 明文 Key 一次性展示 */}
      {plainKey && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-white border border-zinc-200 rounded-lg shadow-lg p-6 max-w-md w-full space-y-3">
            <h3 className="text-base font-semibold text-zinc-900">妥善保存以下 Key</h3>
            <p className="text-xs text-zinc-600">
              这是 “{plainKey.name}” 的明文 Key，只会显示一次。关闭后将无法再次查看，丢失后只能轮换。
            </p>
            <div className="bg-zinc-900 border border-zinc-800 rounded p-3 font-mono text-xs text-emerald-300 break-all">
              {plainKey.key}
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => navigator.clipboard.writeText(plainKey.key)}
              >
                复制
              </Button>
              <Button onClick={() => setPlainKey(null)}>我已保存</Button>
            </div>
          </div>
        </div>
      )}

      {/* 调用日志 Sheet */}
      <Sheet open={logsOpen} onOpenChange={setLogsOpen}>
        <SheetContent className="bg-white border-zinc-200 text-zinc-900 w-[640px] sm:max-w-[640px] overflow-y-auto">
          <SheetHeader>
            <SheetTitle className="text-zinc-900">调用日志 — {logsKeyName}</SheetTitle>
            <SheetDescription className="text-zinc-600">最近 100 条调用记录</SheetDescription>
          </SheetHeader>
          <div className="mt-4 space-y-1.5">
            {logs.length === 0 ? (
              <p className="text-xs text-zinc-500 text-center py-6">暂无日志</p>
            ) : (
              logs.map((log) => (
                <div key={log.id} className="text-xs border border-zinc-200 bg-zinc-50 rounded p-2 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${log.statusCode < 400 ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}`}>
                      {log.statusCode}
                    </span>
                    <span className="font-mono text-zinc-600">{log.method}</span>
                    <span className="font-mono text-zinc-800 truncate">{log.endpoint}</span>
                    <span className="ml-auto text-zinc-500">{log.durationMs}ms</span>
                  </div>
                  <div className="text-[10px] text-zinc-500 flex gap-3">
                    <span>{new Date(log.createdAt).toLocaleString()}</span>
                    {log.ipAddress && <span>IP: {log.ipAddress}</span>}
                    {log.workflowId && <span className="font-mono">wf: {log.workflowId.slice(0, 12)}…</span>}
                  </div>
                  {log.errorMessage && (
                    <div className="text-[10px] text-red-700 break-all">错误：{log.errorMessage}</div>
                  )}
                </div>
              ))
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

