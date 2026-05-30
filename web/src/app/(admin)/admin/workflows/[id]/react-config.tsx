"use client";

import { useState, useEffect } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";

interface Tool {
  id: string;
  code: string;
  name: string;
  description: string | null;
  type: string;
  enabled: boolean;
}

interface KnowledgeBase {
  id: string;
  code: string;
  name: string;
  type: string;
}

interface ReactConfigPanelProps {
  definition: Record<string, unknown>;
  domainCode: string;
  onChange: (config: Record<string, unknown>) => void;
}

export function ReactConfigPanel({ definition, onChange }: ReactConfigPanelProps) {
  const [tools, setTools] = useState<Tool[]>([]);
  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBase[]>([]);
  const [loadingTools, setLoadingTools] = useState(true);
  const [loadingKBs, setLoadingKBs] = useState(true);

  const selectedToolCodes = (definition.toolCodes as string[]) || [];
  const selectedKBIds = (definition.knowledgeBaseIds as string[]) || [];
  const maxIterations = (definition.maxReactIterations as number) || 10;
  const enableUITools = (definition.enableTools as boolean) ?? true;
  const temperature = (definition.temperature as number) ?? 0.7;

  useEffect(() => {
    fetch("/api/admin/tools")
      .then((r) => r.json())
      .then((data) => setTools(Array.isArray(data) ? data : []))
      .catch(() => setTools([]))
      .finally(() => setLoadingTools(false));

    fetch("/api/admin/knowledge-bases")
      .then((r) => r.json())
      .then((data) => setKnowledgeBases(Array.isArray(data) ? data : []))
      .catch(() => setKnowledgeBases([]))
      .finally(() => setLoadingKBs(false));
  }, []);

  function toggleTool(code: string) {
    const next = selectedToolCodes.includes(code)
      ? selectedToolCodes.filter((c) => c !== code)
      : [...selectedToolCodes, code];
    onChange({ ...definition, toolCodes: next });
  }

  function toggleKB(id: string) {
    const next = selectedKBIds.includes(id)
      ? selectedKBIds.filter((k) => k !== id)
      : [...selectedKBIds, id];
    onChange({ ...definition, knowledgeBaseIds: next });
  }

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-6">
      {/* 说明 */}
      <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-4">
        <p className="text-sm text-indigo-800">
          <span className="font-medium">ReAct 模式</span>：Agent 根据用户问题自主决定是否调用工具或检索知识库，循环推理直到产出最终回答。
          下方配置决定 Agent 可以使用哪些工具和知识库。
        </p>
      </div>

      {/* 可用工具 */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">可用工具</CardTitle>
        </CardHeader>
        <CardContent>
          {loadingTools ? (
            <p className="text-sm text-muted-foreground">加载中...</p>
          ) : tools.length === 0 ? (
            <p className="text-sm text-muted-foreground">暂无可用工具，请先在&quot;工具管理&quot;中创建工具。</p>
          ) : (
            <div className="space-y-2">
              {tools.filter(t => t.enabled).map((tool) => (
                <label
                  key={tool.code}
                  className="flex items-center justify-between p-3 rounded-md border hover:bg-muted/50 cursor-pointer transition-colors"
                >
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium">{tool.name || tool.code}</p>
                    {tool.description && (
                      <p className="text-xs text-muted-foreground">{tool.description}</p>
                    )}
                    <p className="text-[10px] text-muted-foreground font-mono">{tool.code}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={selectedToolCodes.includes(tool.code)}
                    onChange={() => toggleTool(tool.code)}
                    className="h-4 w-4 rounded border-gray-300"
                  />
                </label>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 可用知识库 */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">可用知识库</CardTitle>
        </CardHeader>
        <CardContent>
          {loadingKBs ? (
            <p className="text-sm text-muted-foreground">加载中...</p>
          ) : knowledgeBases.length === 0 ? (
            <p className="text-sm text-muted-foreground">暂无知识库，请先在&quot;知识库管理&quot;中创建。</p>
          ) : (
            <div className="space-y-2">
              {knowledgeBases.map((kb) => (
                <label
                  key={kb.id}
                  className="flex items-center justify-between p-3 rounded-md border hover:bg-muted/50 cursor-pointer transition-colors"
                >
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium">{kb.name}</p>
                    <p className="text-[10px] text-muted-foreground font-mono">{kb.code}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={selectedKBIds.includes(kb.id)}
                    onChange={() => toggleKB(kb.id)}
                    className="h-4 w-4 rounded border-gray-300"
                  />
                </label>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 参数配置 */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">执行参数</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label>最大推理迭代次数</Label>
              <span className="text-sm font-mono text-muted-foreground">{maxIterations}</span>
            </div>
            <Slider
              value={[maxIterations]}
              onValueChange={(v) => onChange({ ...definition, maxReactIterations: Array.isArray(v) ? v[0] : v })}
              min={1}
              max={20}
              step={1}
            />
            <p className="text-xs text-muted-foreground">
              Agent 在一次对话中最多执行的推理-行动循环次数，防止无限循环。
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label>温度 (Temperature)</Label>
              <span className="text-sm font-mono text-muted-foreground">{temperature}</span>
            </div>
            <Slider
              value={[temperature]}
              onValueChange={(v) => onChange({ ...definition, temperature: Array.isArray(v) ? v[0] : v })}
              min={0}
              max={2}
              step={0.1}
            />
          </div>

          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>启用 UI 交互工具</Label>
              <p className="text-xs text-muted-foreground">
                允许 Agent 调用追问组件等前端交互工具
              </p>
            </div>
            <Switch
              checked={enableUITools}
              onCheckedChange={(v) => onChange({ ...definition, enableTools: v })}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
