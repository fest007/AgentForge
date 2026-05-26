"use client";

import { useState, useRef, useEffect } from "react";
import { useTranslations } from "@/i18n";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface LlmProvider {
  id: string;
  name: string;
  code: string;
  baseUrl: string;
  model: string;
  enabled: boolean;
  isDefault: boolean;
}

export default function LlmProvidersPage() {
  const t = useTranslations("admin.llmProviders");
  const ct = useTranslations("common");

  const [providers, setProviders] = useState<LlmProvider[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    code: "",
    apiKey: "",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o",
    isDefault: false,
  });
  const [testing, setTesting] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<Record<string, "success" | "failed">>({});
  const [loaded, setLoaded] = useState(false);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState("");
  const modelInputRef = useRef<HTMLInputElement>(null);
  const modelDropdownRef = useRef<HTMLDivElement>(null);

  async function loadProviders() {
    const res = await fetch("/api/admin/llm-providers");
    if (res.ok) setProviders(await res.json());
    setLoaded(true);
  }

  if (!loaded) {
    loadProviders();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const method = editingId ? "PUT" : "POST";
    const body = editingId ? { id: editingId, ...form } : form;

    const res = await fetch("/api/admin/llm-providers", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (res.ok) {
      setShowForm(false);
      setEditingId(null);
      setForm({ name: "", code: "", apiKey: "", baseUrl: "https://api.openai.com/v1", model: "gpt-4o", isDefault: false });
      loadProviders();
    }
  }

  async function handleDelete(id: string) {
    if (!confirm(ct("confirm") + "?")) return;
    await fetch(`/api/admin/llm-providers?id=${id}`, { method: "DELETE" });
    loadProviders();
  }

  async function handleTest(provider: LlmProvider) {
    setTesting(provider.id);
    try {
      const res = await fetch("/api/admin/llm-providers/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: provider.id }),
      });
      setTestResult((prev) => ({ ...prev, [provider.id]: res.ok ? "success" : "failed" }));
    } catch {
      setTestResult((prev) => ({ ...prev, [provider.id]: "failed" }));
    }
    setTesting(null);
  }

  function startEdit(provider: LlmProvider) {
    setEditingId(provider.id);
    setForm({
      name: provider.name,
      code: provider.code,
      apiKey: "",
      baseUrl: provider.baseUrl,
      model: provider.model,
      isDefault: provider.isDefault,
    });
    setAvailableModels([]);
    setModelDropdownOpen(false);
    setShowForm(true);
  }

  async function fetchModels() {
    if (!form.baseUrl || !form.apiKey) {
      alert("请先填写 Base URL 和 API Key");
      return;
    }
    setFetchingModels(true);
    try {
      const res = await fetch("/api/admin/llm-providers/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseUrl: form.baseUrl, apiKey: form.apiKey }),
      });
      const data = await res.json();
      if (res.ok && data.models) {
        setAvailableModels(data.models);
        setModelSearch("");
        setModelDropdownOpen(true);
      } else {
        alert(data.error || "获取模型列表失败");
      }
    } catch {
      alert("网络错误，获取模型列表失败");
    }
    setFetchingModels(false);
  }

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        modelDropdownRef.current &&
        !modelDropdownRef.current.contains(e.target as Node) &&
        modelInputRef.current &&
        !modelInputRef.current.contains(e.target as Node)
      ) {
        setModelDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground mt-1">{t("subtitle")}</p>
        </div>
        <button
          onClick={() => { setShowForm(true); setEditingId(null); setForm({ name: "", code: "", apiKey: "", baseUrl: "https://api.openai.com/v1", model: "gpt-4o", isDefault: false }); }}
          className="px-4 py-2 bg-zinc-900 text-white text-sm rounded-md hover:bg-zinc-800"
        >
          {ct("create")}
        </button>
      </div>

      {showForm && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {editingId ? ct("edit") : ct("create")} {t("provider")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">{ct("name")}</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="OpenAI / DeepSeek / ..."
                  className="w-full px-3 py-2 border rounded-md text-sm"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">编码</label>
                <input
                  type="text"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  placeholder="openai"
                  className="w-full px-3 py-2 border rounded-md text-sm"
                  required
                  disabled={!!editingId}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">{t("apiKey")}</label>
                <input
                  type="password"
                  value={form.apiKey}
                  onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
                  placeholder={editingId ? "••••••••（留空则不修改）" : "sk-..."}
                  className="w-full px-3 py-2 border rounded-md text-sm"
                  required={!editingId}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">{t("baseUrl")}</label>
                <input
                  type="url"
                  value={form.baseUrl}
                  onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
                  placeholder="https://api.openai.com/v1"
                  className="w-full px-3 py-2 border rounded-md text-sm"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">{t("model")}</label>
                <div className="relative flex gap-2">
                  <div className="relative flex-1">
                    <input
                      ref={modelInputRef}
                      type="text"
                      value={form.model}
                      onChange={(e) => {
                        setForm({ ...form, model: e.target.value });
                        setModelSearch(e.target.value);
                        if (availableModels.length > 0) setModelDropdownOpen(true);
                      }}
                      onFocus={() => { if (availableModels.length > 0) { setModelSearch(""); setModelDropdownOpen(true); } }}
                      placeholder="gpt-4o"
                      className="w-full px-3 py-2 border rounded-md text-sm"
                    />
                    {modelDropdownOpen && availableModels.length > 0 && (
                      <div
                        ref={modelDropdownRef}
                        className="absolute z-50 top-full left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-md border bg-popover shadow-md"
                      >
                        {availableModels
                          .filter((m) => !modelSearch || m.toLowerCase().includes(modelSearch.toLowerCase()))
                          .map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => {
                                setForm({ ...form, model: m });
                                setModelDropdownOpen(false);
                              }}
                              className={`w-full text-left px-3 py-1.5 text-sm hover:bg-muted transition-colors ${m === form.model ? "bg-muted font-medium" : ""}`}
                            >
                              {m}
                            </button>
                          ))}
                        {availableModels.filter((m) => !modelSearch || m.toLowerCase().includes(modelSearch.toLowerCase())).length === 0 && (
                          <div className="px-3 py-2 text-xs text-muted-foreground">无匹配模型</div>
                        )}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={fetchModels}
                    disabled={fetchingModels}
                    className="shrink-0 px-3 py-2 text-xs border rounded-md hover:bg-zinc-50 disabled:opacity-50 whitespace-nowrap"
                  >
                    {fetchingModels ? "获取中..." : "获取模型"}
                  </button>
                </div>
              </div>
              <div className="flex items-end gap-2">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={form.isDefault}
                    onChange={(e) => setForm({ ...form, isDefault: e.target.checked })}
                    className="rounded"
                  />
                  设为默认
                </label>
              </div>
              <div className="col-span-2 flex gap-2 pt-2">
                <button type="submit" className="px-4 py-2 bg-zinc-900 text-white text-sm rounded-md hover:bg-zinc-800">
                  {ct("save")}
                </button>
                <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 border text-sm rounded-md hover:bg-zinc-50">
                  {ct("cancel")}
                </button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <div className="space-y-3">
        {providers.map((p) => (
          <Card key={p.id}>
            <CardContent className="flex items-center justify-between py-4">
              <div className="flex items-center gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm">{p.name}</span>
                    <Badge variant="outline">{p.code}</Badge>
                    {p.isDefault && <Badge variant="secondary">默认</Badge>}
                    {!p.enabled && <Badge variant="destructive">{ct("disabled")}</Badge>}
                  </div>
                  <div className="text-xs text-muted-foreground mt-1">
                    {p.baseUrl} · {p.model}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {testResult[p.id] && (
                  <span className={`text-xs ${testResult[p.id] === "success" ? "text-green-600" : "text-red-600"}`}>
                    {testResult[p.id] === "success" ? t("connectionSuccess") : t("connectionFailed")}
                  </span>
                )}
                <button
                  onClick={() => handleTest(p)}
                  disabled={testing === p.id}
                  className="px-3 py-1.5 text-xs border rounded-md hover:bg-zinc-50 disabled:opacity-50"
                >
                  {testing === p.id ? "..." : t("testConnection")}
                </button>
                <button
                  onClick={() => startEdit(p)}
                  className="px-3 py-1.5 text-xs border rounded-md hover:bg-zinc-50"
                >
                  {ct("edit")}
                </button>
                <button
                  onClick={() => handleDelete(p.id)}
                  className="px-3 py-1.5 text-xs border border-red-200 text-red-600 rounded-md hover:bg-red-50"
                >
                  {ct("delete")}
                </button>
              </div>
            </CardContent>
          </Card>
        ))}
        {loaded && providers.length === 0 && (
          <div className="text-center py-12 text-sm text-muted-foreground">
            {ct("noData")}
          </div>
        )}
      </div>
    </div>
  );
}
