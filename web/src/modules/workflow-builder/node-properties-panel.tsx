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

interface NodePropertiesPanelProps {
  nodeId: string | null;
}

export function NodePropertiesPanel({ nodeId }: NodePropertiesPanelProps) {
  const { nodes, updateNode } = useWorkflowStore();
  const node = nodes.find((n) => n.id === nodeId);
  const [businessTools, setBusinessTools] = useState<ToolOption[]>([]);
  const [uiTools, setUiTools] = useState<ToolOption[]>([]);

  useEffect(() => {
    if (node && (node.type === "agent" || node.type === "multi_agent")) {
      fetch("/api/admin/tools?category=business")
        .then((r) => r.json())
        .then(setBusinessTools);
      fetch("/api/admin/tools?category=ui_component")
        .then((r) => r.json())
        .then(setUiTools);
    }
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
              <Label className="text-xs text-zinc-400">知识库 ID</Label>
              <Input
                value={(config.knowledgeBaseId as string) || ""}
                onChange={(e) =>
                  updateNode(node.id, {
                    config: { ...config, knowledgeBaseId: e.target.value },
                  })
                }
                className="bg-zinc-800 border-zinc-700 text-zinc-200 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-400">Top K</Label>
              <Input
                type="number"
                value={(config.topK as number) || 5}
                onChange={(e) =>
                  updateNode(node.id, {
                    config: { ...config, topK: parseInt(e.target.value) },
                  })
                }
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
