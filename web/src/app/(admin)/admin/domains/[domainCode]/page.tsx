"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

interface DomainConfig {
  promptConfig?: { content?: string };
  agentConfig?: { model?: string; temperature?: number; streamOutput?: boolean };
  [key: string]: unknown;
}

interface DomainData {
  id: string;
  name: string;
  code: string;
  description: string | null;
  status: string;
  config: DomainConfig;
  createdAt: string;
  updatedAt: string;
}

const tabItems = [
  { key: "overview", label: "概览" },
  { key: "prompt", label: "提示词" },
  { key: "agent", label: "Agent 配置" },
  { key: "tools", label: "工具" },
  { key: "guardrails", label: "风控规则" },
];

const statusLabels: Record<string, string> = { enabled: "已启用", draft: "草稿", disabled: "已禁用" };
const statusStyles: Record<string, string> = { enabled: "bg-green-100 text-green-800", draft: "bg-yellow-100 text-yellow-800", disabled: "bg-zinc-100 text-zinc-600" };

export default function DomainDetailPage() {
  const params = useParams();
  const domainCode = params.domainCode as string;

  const [domain, setDomain] = useState<DomainData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editPrompt, setEditPrompt] = useState("");
  const [editModel, setEditModel] = useState("");
  const [editTemp, setEditTemp] = useState(0.7);
  const [editStreamOutput, setEditStreamOutput] = useState(true);

  useEffect(() => {
    fetch("/api/admin/domains")
      .then(r => r.json())
      .then((domains: DomainData[]) => {
        const d = domains.find(d => d.code === domainCode);
        if (d) {
          setDomain(d);
          setEditName(d.name);
          setEditDesc(d.description || "");
          setEditPrompt(d.config?.promptConfig?.content || "");
          setEditModel(d.config?.agentConfig?.model || "");
          setEditTemp(d.config?.agentConfig?.temperature ?? 0.7);
          setEditStreamOutput(d.config?.agentConfig?.streamOutput ?? true);
        }
      })
      .finally(() => setLoading(false));
  }, [domainCode]);

  async function handleSave() {
    if (!domain) return;
    setSaving(true);
    const newConfig = {
      ...domain.config,
      promptConfig: { ...domain.config.promptConfig, content: editPrompt },
      agentConfig: { ...domain.config.agentConfig, model: editModel, temperature: editTemp, streamOutput: editStreamOutput },
    };
    await fetch(`/api/admin/domains/${domainCode}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: editName, description: editDesc, config: newConfig }),
    });
    setSaving(false);
  }

  if (loading) {
    return <div className="p-6 text-muted-foreground">加载中...</div>;
  }

  if (!domain) {
    return <div className="p-6 text-muted-foreground">未找到垂类 {domainCode}</div>;
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/admin/domains">
            <Button variant="ghost" size="sm">← 返回</Button>
          </Link>
          <div className="space-y-1">
            <h1 className="text-xl font-semibold text-foreground">{domain.name}</h1>
            <p className="text-sm text-muted-foreground font-mono">{domainCode}</p>
          </div>
        </div>
        <Button onClick={handleSave} disabled={saving}>
          {saving ? "保存中..." : "保存"}
        </Button>
      </div>

      <Tabs defaultValue="overview">
        <TabsList>
          {tabItems.map((tab) => (
            <TabsTrigger key={tab.key} value={tab.key}>
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="overview">
          <Card className="mt-4">
            <CardHeader>
              <CardTitle>垂类概览</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>名称</Label>
                  <Input value={editName} onChange={e => setEditName(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>编码</Label>
                  <Input value={domainCode} disabled />
                </div>
              </div>
              <div className="space-y-2">
                <Label>描述</Label>
                <Textarea value={editDesc} onChange={e => setEditDesc(e.target.value)} rows={3} />
              </div>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="text-muted-foreground">状态：</span>
                  <Badge className={statusStyles[domain.status] || ""}>{statusLabels[domain.status] || domain.status}</Badge>
                </div>
                <div>
                  <span className="text-muted-foreground">更新时间：</span>
                  <span>{new Date(domain.updatedAt).toLocaleString("zh-CN")}</span>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="prompt">
          <Card className="mt-4">
            <CardHeader>
              <CardTitle>系统提示词</CardTitle>
            </CardHeader>
            <CardContent>
              <Textarea
                value={editPrompt}
                onChange={e => setEditPrompt(e.target.value)}
                rows={12}
                className="font-mono text-sm"
                placeholder="输入系统提示词..."
              />
              <p className="mt-2 text-xs text-muted-foreground">
                此提示词将作为 Agent 的系统指令，指导其行为和输出风格。
              </p>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="agent">
          <Card className="mt-4">
            <CardHeader>
              <CardTitle>Agent 配置</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>模型</Label>
                <Input value={editModel} onChange={e => setEditModel(e.target.value)} placeholder="留空则使用默认模型" />
                <p className="text-xs text-muted-foreground">留空将使用后台 LLM 提供商配置的默认模型</p>
              </div>
              <div className="space-y-2">
                <Label>温度: {editTemp}</Label>
                <input
                  type="range"
                  min="0"
                  max="2"
                  step="0.1"
                  value={editTemp}
                  onChange={e => setEditTemp(parseFloat(e.target.value))}
                  className="w-full"
                />
                <p className="text-xs text-muted-foreground">值越高输出越随机，值越低越确定</p>
              </div>
              <div className="flex items-center justify-between pt-2 border-t">
                <div className="space-y-1">
                  <Label>流式输出</Label>
                  <p className="text-xs text-muted-foreground">开启后 Agent 回复逐字流式返回，关闭则生成完毕后一次性返回</p>
                </div>
                <input
                  type="checkbox"
                  checked={editStreamOutput}
                  onChange={e => setEditStreamOutput(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-300"
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="tools">
          <Card className="mt-4">
            <CardHeader><CardTitle>工具配置</CardTitle></CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">此垂类关联的工具列表。可在&quot;工具管理&quot;中配置工具后在此处启用。</p>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="guardrails">
          <Card className="mt-4">
            <CardHeader><CardTitle>风控规则</CardTitle></CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">风控规则配置，用于限制 Agent 的行为边界。功能开发中。</p>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
