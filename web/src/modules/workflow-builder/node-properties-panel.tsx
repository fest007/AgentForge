/** 节点属性面板（右侧）— 选中节点后展示并编辑其名称和配置参数 */
"use client";

import { useState, useEffect } from "react";
import { useWorkflowStore } from "@/stores/workflow-store";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface ToolOption {
  id: string;
  name: string;
  code: string;
  description: string | null;
  category: string;
  enabled: boolean;
}

interface SkillOption {
  id: string;
  code: string;
  name: string;
  type: string;
  description: string | null;
}

interface McpToolDescriptor {
  name: string;
  description?: string | null;
}

interface McpServerOption {
  id: string;
  code: string;
  name: string;
  status: string;
  tools?: McpToolDescriptor[] | null;
}

interface NodePropertiesPanelProps {
  nodeId: string | null;
}

export function NodePropertiesPanel({ nodeId }: NodePropertiesPanelProps) {
  const { nodes, updateNode } = useWorkflowStore();
  const node = nodes.find((n) => n.id === nodeId);
  const [businessTools, setBusinessTools] = useState<ToolOption[]>([]);
  const [uiTools, setUiTools] = useState<ToolOption[]>([]);
  const [skills, setSkills] = useState<SkillOption[]>([]);
  const [mcpServers, setMcpServers] = useState<McpServerOption[]>([]);
  const [knowledgeBases, setKnowledgeBases] = useState<{ id: string; name: string; code: string }[]>([]);
  const [inputMapText, setInputMapText] = useState("{}");
  const [argumentMapText, setArgumentMapText] = useState("{}");

  useEffect(() => {
    if (!node) return;
    void (async () => {
      if (node.type === "agent" || node.type === "multi_agent") {
        void fetch("/api/admin/tools?category=business").then((r) => r.json()).then(setBusinessTools);
        void fetch("/api/admin/tools?category=ui_component").then((r) => r.json()).then(setUiTools);
      }
      if (node.type === "skill") {
        void fetch("/api/admin/skills")
          .then((r) => r.json())
          .then((data) => setSkills(Array.isArray(data) ? data : data?.items || []));
        const map = (node.config?.inputMap as Record<string, unknown>) || {};
        setInputMapText(JSON.stringify(map, null, 2));
      }
      if (node.type === "mcp_tool") {
        void fetch("/api/admin/mcp-servers")
          .then((r) => r.json())
          .then((data) => setMcpServers(Array.isArray(data) ? data : data?.items || []));
        const args = (node.config?.argumentMap as Record<string, unknown>) || {};
        setArgumentMapText(JSON.stringify(args, null, 2));
      }
      if (node.type === "rag") {
        void fetch("/api/admin/knowledge-bases")
          .then((r) => r.json())
          .then((data) => setKnowledgeBases(Array.isArray(data) ? data : data?.items || []));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- node.id/type are the intended triggers; node reference changes on every store update
  }, [node?.id, node?.type]);

  if (!node) {
    return (
      <div className="w-72 border-l border-zinc-700 bg-zinc-900 p-4">
        <p className="text-sm text-zinc-500 text-center mt-8">
          选中节点查看属性
        </p>
      </div>
    );
  }

  const config = node.config || {};
  const nodeId_ = node.id;

  function toggleBusinessTool(code: string) {
    const current: string[] = (config.toolCodes as string[]) || [];
    const next = current.includes(code)
      ? current.filter((c) => c !== code)
      : [...current, code];
    updateNode(nodeId_, { config: { ...config, toolCodes: next } });
  }

  function toggleUITool(code: string) {
    const current: string[] = (config.uiToolCodes as string[]) || [];
    const next = current.includes(code)
      ? current.filter((c) => c !== code)
      : [...current, code];
    updateNode(nodeId_, { config: { ...config, uiToolCodes: next } });
  }

  function toggleAllUITools(enable: boolean) {
    if (enable) {
      updateNode(nodeId_, {
        config: { ...config, enableUITools: true, uiToolCodes: uiTools.map((t) => t.code) },
      });
    } else {
      updateNode(nodeId_, {
        config: { ...config, enableUITools: false, uiToolCodes: [] },
      });
    }
  }

  return (
    <div className="w-72 border-l border-zinc-700 bg-zinc-900 p-4 overflow-y-auto">
      <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-4">
        节点属性
      </h3>

      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label className="text-xs text-zinc-400">名称</Label>
          <Input
            value={node.name}
            onChange={(e) => updateNode(node.id, { name: e.target.value })}
            className="bg-zinc-800 border-zinc-700 text-zinc-200 text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs text-zinc-400">类型</Label>
          <p className="text-sm text-zinc-300 bg-zinc-800 border border-zinc-700 rounded-md px-3 py-2">
            {node.type}
          </p>
        </div>

        {(node.type === "agent" || node.type === "multi_agent") && (
          <>
            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-400">系统提示词</Label>
              <Textarea
                value={(config.systemPrompt as string) || ""}
                onChange={(e) =>
                  updateNode(node.id, {
                    config: { ...config, systemPrompt: e.target.value },
                  })
                }
                rows={4}
                className="bg-zinc-800 border-zinc-700 text-zinc-200 text-xs font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-400">模型</Label>
              <Input
                value={(config.model as string) || "gpt-4o-mini"}
                onChange={(e) =>
                  updateNode(node.id, {
                    config: { ...config, model: e.target.value },
                  })
                }
                className="bg-zinc-800 border-zinc-700 text-zinc-200 text-sm"
              />
            </div>

            {/* 业务工具配置 */}
            {businessTools.length > 0 && (
              <div className="space-y-2">
                <Label className="text-xs text-zinc-400">业务工具</Label>
                <div className="space-y-1 max-h-32 overflow-y-auto">
                  {businessTools.filter((t) => t.enabled).map((tool) => (
                    <label key={tool.id} className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer hover:bg-zinc-800 rounded px-1.5 py-1">
                      <input
                        type="checkbox"
                        checked={((config.toolCodes as string[]) || []).includes(tool.code)}
                        onChange={() => toggleBusinessTool(tool.code)}
                        className="rounded border-zinc-600"
                      />
                      <span className="truncate">{tool.name}</span>
                      {tool.description && (
                        <span className="text-zinc-500 truncate ml-auto text-[10px]">{tool.description}</span>
                      )}
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* UI 工具配置 */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-zinc-400">UI 工具</Label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <span className="text-[10px] text-zinc-500">全部</span>
                  <input
                    type="checkbox"
                    checked={(config.enableUITools as boolean) !== false}
                    onChange={(e) => toggleAllUITools(e.target.checked)}
                    className="rounded border-zinc-600"
                  />
                </label>
              </div>
              {(config.enableUITools as boolean) !== false && uiTools.length > 0 && (
                <div className="space-y-1">
                  {uiTools.filter((t) => t.enabled).map((tool) => (
                    <label key={tool.id} className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer hover:bg-zinc-800 rounded px-1.5 py-1">
                      <input
                        type="checkbox"
                        checked={
                          !(config.uiToolCodes as string[])?.length
                            ? true
                            : ((config.uiToolCodes as string[]) || []).includes(tool.code)
                        }
                        onChange={() => toggleUITool(tool.code)}
                        className="rounded border-zinc-600"
                      />
                      <span className="truncate">{tool.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {node.type === "tool" && (
          <div className="space-y-1.5">
            <Label className="text-xs text-zinc-400">工具编码</Label>
            <Input
              value={(config.toolCode as string) || ""}
              onChange={(e) =>
                updateNode(node.id, {
                  config: { ...config, toolCode: e.target.value },
                })
              }
              className="bg-zinc-800 border-zinc-700 text-zinc-200 text-sm"
            />
          </div>
        )}

        {node.type === "rag" && (
          <>
            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-400">知识库（可多选）</Label>
              <div className="max-h-40 overflow-y-auto space-y-1 border border-zinc-700 rounded-md p-2 bg-zinc-800">
                {knowledgeBases.length === 0 ? (
                  <p className="text-[10px] text-zinc-500">暂无可用知识库</p>
                ) : knowledgeBases.map((kb) => {
                  const ids: string[] = (config.knowledgeBaseIds as string[]) || [];
                  const checked = ids.includes(kb.id);
                  return (
                    <label key={kb.id} className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          const next = checked ? ids.filter((x) => x !== kb.id) : [...ids, kb.id];
                          updateNode(node.id, { config: { ...config, knowledgeBaseIds: next } });
                        }}
                        className="rounded border-zinc-600"
                      />
                      <span className="truncate">{kb.name}</span>
                      <span className="text-[10px] text-zinc-500 font-mono ml-auto">{kb.code}</span>
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label className="text-xs text-zinc-400">Top K</Label>
                <Input type="number" value={(config.topK as number) || 5}
                  onChange={(e) => updateNode(node.id, { config: { ...config, topK: parseInt(e.target.value) || 5 } })}
                  className="bg-zinc-800 border-zinc-700 text-zinc-200 text-sm" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-zinc-400">阈值</Label>
                <Input type="number" step="0.05" min="0" max="1" value={(config.threshold as number) ?? 0}
                  onChange={(e) => updateNode(node.id, { config: { ...config, threshold: parseFloat(e.target.value) || 0 } })}
                  className="bg-zinc-800 border-zinc-700 text-zinc-200 text-sm" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-400">查询字段</Label>
              <Input value={(config.queryField as string) || "user_input"}
                onChange={(e) => updateNode(node.id, { config: { ...config, queryField: e.target.value } })}
                placeholder="user_input"
                className="bg-zinc-800 border-zinc-700 text-zinc-200 text-sm" />
            </div>
            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input type="checkbox" checked={(config.rerankEnabled as boolean) || false}
                onChange={(e) => updateNode(node.id, { config: { ...config, rerankEnabled: e.target.checked } })}
                className="rounded border-zinc-600" />
              启用重排序
            </label>
          </>
        )}

        {node.type === "skill" && (
          <>
            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-400">技能</Label>
              <select
                value={(config.skillCode as string) || ""}
                onChange={(e) => updateNode(node.id, { config: { ...config, skillCode: e.target.value } })}
                className="w-full bg-zinc-800 border border-zinc-700 text-zinc-200 text-sm rounded-md px-3 py-2"
              >
                <option value="">选择技能</option>
                {skills.map((s) => (
                  <option key={s.id} value={s.code}>{s.name}（{s.type}）</option>
                ))}
              </select>
              {!!config.skillCode && skills.find((s) => s.code === config.skillCode)?.description && (
                <p className="text-[10px] text-zinc-500">
                  {skills.find((s) => s.code === config.skillCode)?.description}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-400">输入映射（JSON）</Label>
              <Textarea
                value={inputMapText}
                onChange={(e) => setInputMapText(e.target.value)}
                onBlur={() => {
                  try {
                    const parsed = JSON.parse(inputMapText || "{}");
                    updateNode(node.id, { config: { ...config, inputMap: parsed } });
                  } catch {
                    // 保留用户输入，等待修正
                  }
                }}
                rows={5}
                placeholder='{"query": "{user_input}"}'
                className="bg-zinc-800 border-zinc-700 text-zinc-200 text-xs font-mono"
              />
              <p className="text-[10px] text-zinc-500">
                支持模板：{"{user_input}"}, {"{form_input.x}"}, {"{intermediate.x}"}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-400">输出 Key</Label>
              <Input
                value={(config.outputKey as string) || ""}
                onChange={(e) => updateNode(node.id, { config: { ...config, outputKey: e.target.value } })}
                placeholder="留空则使用 skillCode"
                className="bg-zinc-800 border-zinc-700 text-zinc-200 text-sm"
              />
            </div>
          </>
        )}

        {node.type === "mcp_tool" && (
          <>
            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-400">MCP 服务器</Label>
              <select
                value={(config.mcpServerId as string) || ""}
                onChange={(e) => updateNode(node.id, { config: { ...config, mcpServerId: e.target.value, toolName: "" } })}
                className="w-full bg-zinc-800 border border-zinc-700 text-zinc-200 text-sm rounded-md px-3 py-2"
              >
                <option value="">选择服务器</option>
                {mcpServers.map((srv) => (
                  <option key={srv.id} value={srv.id}>
                    {srv.name}（{srv.status}）
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-400">工具名称</Label>
              {(() => {
                const server = mcpServers.find((s) => s.id === config.mcpServerId || s.code === config.mcpServerId);
                const tools = server?.tools || [];
                if (tools.length > 0) {
                  return (
                    <select
                      value={(config.toolName as string) || ""}
                      onChange={(e) => updateNode(node.id, { config: { ...config, toolName: e.target.value } })}
                      className="w-full bg-zinc-800 border border-zinc-700 text-zinc-200 text-sm rounded-md px-3 py-2"
                    >
                      <option value="">选择工具</option>
                      {tools.map((t) => (
                        <option key={t.name} value={t.name}>{t.name}</option>
                      ))}
                    </select>
                  );
                }
                return (
                  <Input
                    value={(config.toolName as string) || ""}
                    onChange={(e) => updateNode(node.id, { config: { ...config, toolName: e.target.value } })}
                    placeholder="先在 MCP 管理页执行 discover"
                    className="bg-zinc-800 border-zinc-700 text-zinc-200 text-sm"
                  />
                );
              })()}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-400">参数映射（JSON）</Label>
              <Textarea
                value={argumentMapText}
                onChange={(e) => setArgumentMapText(e.target.value)}
                onBlur={() => {
                  try {
                    const parsed = JSON.parse(argumentMapText || "{}");
                    updateNode(node.id, { config: { ...config, argumentMap: parsed } });
                  } catch {
                    // 保留用户输入
                  }
                }}
                rows={5}
                placeholder='{"q": "{user_input}"}'
                className="bg-zinc-800 border-zinc-700 text-zinc-200 text-xs font-mono"
              />
              <p className="text-[10px] text-zinc-500">
                支持模板：{"{user_input}"}, {"{form_input.x}"}, {"{intermediate.x}"}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-400">输出 Key</Label>
              <Input
                value={(config.outputKey as string) || ""}
                onChange={(e) => updateNode(node.id, { config: { ...config, outputKey: e.target.value } })}
                placeholder="留空则使用 toolName"
                className="bg-zinc-800 border-zinc-700 text-zinc-200 text-sm"
              />
            </div>
          </>
        )}

        {node.type === "condition" && (
          <div className="space-y-1.5">
            <Label className="text-xs text-zinc-400">条件表达式</Label>
            <Input
              value={(config.expression as string) || ""}
              onChange={(e) =>
                updateNode(node.id, {
                  config: { ...config, expression: e.target.value },
                })
              }
              placeholder="e.g. result.score > 0.8"
              className="bg-zinc-800 border-zinc-700 text-zinc-200 text-sm"
            />
          </div>
        )}

        <div className="pt-3 border-t border-zinc-800">
          <p className="text-[10px] text-zinc-600">
            ID: {node.id}
          </p>
          <p className="text-[10px] text-zinc-600">
            Position: ({Math.round(node.position.x)}, {Math.round(node.position.y)})
          </p>
        </div>
      </div>
    </div>
  );
}
