"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";

interface ToolDetail {
  id: string;
  name: string;
  code: string;
  type: string;
  category: string;
  description: string | null;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown> | null;
  config: Record<string, unknown> | null;
  riskLevel: string;
  requireApproval: boolean;
  enabled: boolean;
  builtIn: boolean;
  createdAt: string;
  updatedAt: string;
}

const typeLabels: Record<string, string> = { http_api: "HTTP API", database_query: "数据库查询", function: "函数", mock: "Mock", ui_component: "UI 组件" };
const riskLabels: Record<string, string> = { low: "低", medium: "中", high: "高" };

export default function ToolDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const [tool, setTool] = useState<ToolDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState("");

  // 基本信息编辑
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState("");
  const [riskLevel, setRiskLevel] = useState("");
  const [enabled, setEnabled] = useState(true);

  // Schema 编辑
  const [inputSchemaStr, setInputSchemaStr] = useState("");
  const [outputSchemaStr, setOutputSchemaStr] = useState("");
  const [configStr, setConfigStr] = useState("");

  // API Key 编辑
  const [apiKey, setApiKey] = useState("");
  const [apiKeyUrl, setApiKeyUrl] = useState("");

  // 测试执行
  const [testInput, setTestInput] = useState("{}");
  const [executing, setExecuting] = useState(false);
  const [execResult, setExecResult] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    fetch(`/api/admin/tools/${id}`)
      .then((r) => r.json())
      .then((data: ToolDetail) => {
        setTool(data);
        setName(data.name);
        setDescription(data.description || "");
        setType(data.type);
        setRiskLevel(data.riskLevel);
        setEnabled(data.enabled);
        setInputSchemaStr(JSON.stringify(data.inputSchema, null, 2));
        setOutputSchemaStr(JSON.stringify(data.outputSchema, null, 2));
        setConfigStr(JSON.stringify(data.config, null, 2));
        const cfg = data.config || {};
        setApiKey((cfg as Record<string, string>).apiKey || "");
        setApiKeyUrl((cfg as Record<string, string>).apiKeyUrl || "");
      })
      .finally(() => setLoading(false));
  }, [id]);

  async function handleSaveBasic() {
    setSaving(true);
    setSaveMsg("");
    const res = await fetch(`/api/admin/tools/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description, type, riskLevel, enabled }),
    });
    setSaving(false);
    setSaveMsg(res.ok ? "已保存" : "保存失败");
    setTimeout(() => setSaveMsg(""), 2000);
  }

  async function handleSaveSchema() {
    setSaving(true);
    setSaveMsg("");
    try {
      const data: Record<string, unknown> = {};
      data.inputSchema = JSON.parse(inputSchemaStr);
      if (outputSchemaStr && outputSchemaStr !== "null") data.outputSchema = JSON.parse(outputSchemaStr);
      if (configStr && configStr !== "null") data.config = JSON.parse(configStr);
      const res = await fetch(`/api/admin/tools/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      setSaveMsg(res.ok ? "已保存" : "保存失败");
    } catch {
      setSaveMsg("JSON 格式错误");
    }
    setSaving(false);
    setTimeout(() => setSaveMsg(""), 2000);
  }

  async function handleSaveApiKey() {
    setSaving(true);
    setSaveMsg("");
    try {
      const currentConfig = configStr && configStr !== "null" ? JSON.parse(configStr) : {};
      const updatedConfig = { ...currentConfig, apiKey };
      const res = await fetch(`/api/admin/tools/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: updatedConfig }),
      });
      if (res.ok) {
        setConfigStr(JSON.stringify(updatedConfig, null, 2));
        setSaveMsg("已保存");
      } else {
        setSaveMsg("保存失败");
      }
    } catch {
      setSaveMsg("保存失败");
    }
    setSaving(false);
    setTimeout(() => setSaveMsg(""), 2000);
  }

  async function handleExecute() {
    setExecuting(true);
    setExecResult(null);
    try {
      const input = JSON.parse(testInput);
      const res = await fetch(`/api/admin/tools/${id}/execute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input }),
      });
      const result = await res.json();
      setExecResult(result);
    } catch (e) {
      setExecResult({ error: String(e), status: "failed" });
    }
    setExecuting(false);
  }

  if (loading) return <div className="p-6 text-muted-foreground">加载中...</div>;
  if (!tool) return <div className="p-6 text-muted-foreground">工具不存在</div>;

  return (
    <div className="p-6 space-y-6 max-w-4xl">
      {/* 顶部导航 */}
      <div className="flex items-center gap-3">
        <Link href={tool.category === "ui_component" ? "/admin/tools/ui" : "/admin/tools"}>
          <Button variant="ghost" size="sm">← 返回</Button>
        </Link>
        <div className="flex-1">
          <h1 className="text-lg font-semibold text-foreground">{tool.name}</h1>
          <p className="text-xs text-muted-foreground font-mono">{tool.code}</p>
        </div>
        <Badge className="bg-blue-100 text-blue-800">{typeLabels[tool.type] || tool.type}</Badge>
        {tool.builtIn && <Badge className="bg-zinc-100 text-zinc-600">系统内置</Badge>}
        {saveMsg && <span className="text-sm text-green-600">{saveMsg}</span>}
      </div>

      {/* 基本信息 */}
      <Card>
        <CardHeader><CardTitle className="text-sm">基本信息</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">名称</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">编码（不可修改）</Label>
              <Input value={tool.code} disabled className="opacity-60" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">类型</Label>
              <select className="w-full rounded-md border px-3 py-2 text-sm" value={type} onChange={(e) => setType(e.target.value)}>
                <option value="http_api">HTTP API</option>
                <option value="database_query">数据库查询</option>
                <option value="function">函数</option>
                <option value="mock">Mock</option>
                <option value="ui_component">UI 组件</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">风险等级</Label>
              <select className="w-full rounded-md border px-3 py-2 text-sm" value={riskLevel} onChange={(e) => setRiskLevel(e.target.value)}>
                <option value="low">低</option>
                <option value="medium">中</option>
                <option value="high">高</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">状态</Label>
              <select className="w-full rounded-md border px-3 py-2 text-sm" value={enabled ? "true" : "false"} onChange={(e) => setEnabled(e.target.value === "true")}>
                <option value="true">启用</option>
                <option value="false">禁用</option>
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">描述</Label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} placeholder="工具功能的中文描述..." />
          </div>
          <Button onClick={handleSaveBasic} disabled={saving} size="sm">
            {saving ? "保存中..." : "保存基本信息"}
          </Button>
        </CardContent>
      </Card>

      {/* API Key 配置 */}
      {apiKeyUrl && (
        <Card>
          <CardHeader><CardTitle className="text-sm">API Key 配置</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">API Key</Label>
              <div className="flex gap-2">
                <Input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="填写该工具所需的 API Key..."
                  className="font-mono text-xs flex-1"
                />
                <a href={apiKeyUrl} target="_blank" rel="noopener noreferrer">
                  <Button type="button" variant="outline" size="sm">
                    申请 Key
                  </Button>
                </a>
              </div>
              <p className="text-[11px] text-muted-foreground">
                前往 <a href={apiKeyUrl} target="_blank" rel="noopener noreferrer" className="underline text-blue-600">{apiKeyUrl}</a> 注册并获取 API Key
              </p>
            </div>
            <Button onClick={handleSaveApiKey} disabled={saving} size="sm">
              {saving ? "保存中..." : "保存 Key"}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Schema 配置 */}
      <Card>
        <CardHeader><CardTitle className="text-sm">Schema 与配置</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">输入参数 Schema (inputSchema)</Label>
            <Textarea value={inputSchemaStr} onChange={(e) => setInputSchemaStr(e.target.value)} rows={8} className="font-mono text-xs" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">输出 Schema (outputSchema)</Label>
            <Textarea value={outputSchemaStr} onChange={(e) => setOutputSchemaStr(e.target.value)} rows={4} className="font-mono text-xs" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">工具配置 (config)</Label>
            <Textarea value={configStr} onChange={(e) => setConfigStr(e.target.value)} rows={4} className="font-mono text-xs" placeholder='{"url": "https://...", "method": "GET"}' />
          </div>
          <Button onClick={handleSaveSchema} disabled={saving} size="sm">
            {saving ? "保存中..." : "保存 Schema"}
          </Button>
        </CardContent>
      </Card>

      {/* 测试执行 */}
      <Card>
        <CardHeader><CardTitle className="text-sm">在线测试</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">输入参数 (JSON)</Label>
            <Textarea value={testInput} onChange={(e) => setTestInput(e.target.value)} rows={5} className="font-mono text-xs" placeholder='{"query": "示例参数"}' />
          </div>
          <Button onClick={handleExecute} disabled={executing} size="sm">
            {executing ? "执行中..." : "执行测试"}
          </Button>
          {execResult && (
            <div className="rounded-md border p-3 space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">状态:</span>
                <Badge className={execResult.status === "success" ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}>
                  {String(execResult.status || "unknown")}
                </Badge>
                {execResult.durationMs != null && (
                  <span className="text-xs text-muted-foreground">{String(execResult.durationMs)}ms</span>
                )}
              </div>
              {Boolean(execResult.error) && (
                <pre className="text-xs text-red-600 whitespace-pre-wrap">{String(execResult.error)}</pre>
              )}
              {execResult.output != null && (
                <div>
                  <p className="text-xs text-muted-foreground mb-1">输出结果:</p>
                  <pre className="whitespace-pre-wrap text-xs font-mono bg-muted/40 rounded p-2 overflow-x-auto max-h-[300px] overflow-y-auto">
                    {JSON.stringify(execResult.output, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 元信息 */}
      <div className="text-[10px] text-muted-foreground space-y-0.5">
        <p>ID: {tool.id}</p>
        <p>创建时间: {new Date(tool.createdAt).toLocaleString("zh-CN")}</p>
        <p>更新时间: {new Date(tool.updatedAt).toLocaleString("zh-CN")}</p>
      </div>
    </div>
  );
}
