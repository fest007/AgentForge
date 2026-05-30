/**
 * 节点面板（左侧）
 * 展示所有可用节点类型，支持两种放置方式：
 * 1. 拖拽到画布（HTML5 Drag & Drop）
 * 2. 点击选中后在画布上点击放置（click-to-place）
 */
"use client";

import { cn } from "@/lib/utils";
import { useWorkflowStore } from "@/stores/workflow-store";

const nodeCategories = [
  {
    label: "流程控制",
    nodes: [
      { type: "start", label: "开始", color: "bg-zinc-500" },
      { type: "end", label: "结束", color: "bg-zinc-500" },
    ],
  },
  {
    label: "处理节点",
    nodes: [
      { type: "agent", label: "Agent 推理", color: "bg-purple-500" },
      { type: "multi_agent", label: "多 Agent 协作", color: "bg-purple-500" },
      { type: "rag", label: "知识检索", color: "bg-blue-500" },
      { type: "tool", label: "工具调用", color: "bg-emerald-500" },
      { type: "skill", label: "技能调用", color: "bg-fuchsia-500" },
      { type: "mcp_tool", label: "MCP 工具", color: "bg-teal-500" },
      { type: "transform", label: "数据转换", color: "bg-cyan-500" },
    ],
  },
  {
    label: "控制节点",
    nodes: [
      { type: "condition", label: "条件分支", color: "bg-amber-500" },
      { type: "guardrail", label: "风控检查", color: "bg-orange-500" },
      { type: "approval", label: "人工审批", color: "bg-orange-500" },
    ],
  },
  {
    label: "输出",
    nodes: [{ type: "output", label: "输出格式化", color: "bg-indigo-500" }],
  },
];

export function NodePalette() {
  const pendingNode = useWorkflowStore((s) => s.pendingNode);
  const setPendingNode = useWorkflowStore((s) => s.setPendingNode);

  return (
    <div className="w-56 border-r border-zinc-700 bg-zinc-900 p-3 overflow-y-auto">
      <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-3">
        节点面板
      </h3>
      <p className="text-[10px] text-zinc-500 mb-3">
        点击节点后在画布上点击放置，或拖拽到画布
      </p>
      {pendingNode && (
        <div className="mb-3 px-2 py-1.5 rounded bg-indigo-900/50 border border-indigo-500 text-[10px] text-indigo-300 flex items-center justify-between">
          <span>待放置: {pendingNode.label}</span>
          <button
            onClick={() => setPendingNode(null)}
            className="text-indigo-400 hover:text-indigo-200"
          >
            取消
          </button>
        </div>
      )}
      {nodeCategories.map((category) => (
        <div key={category.label} className="mb-4">
          <p className="text-[10px] font-medium text-zinc-500 uppercase tracking-wider mb-1.5">
            {category.label}
          </p>
          <div className="space-y-1">
            {category.nodes.map((node) => {
              const isActive = pendingNode?.type === node.type;
              return (
                <div
                  key={node.type}
                  draggable
                  onClick={() => {
                    setPendingNode(isActive ? null : { type: node.type, label: node.label });
                  }}
                  onDragStart={(e) => {
                    e.dataTransfer.setData("application/reactflow-type", node.type);
                    e.dataTransfer.setData("application/reactflow-label", node.label);
                    e.dataTransfer.setData("nodeType", node.type);
                    e.dataTransfer.setData("nodeLabel", node.label);
                    e.dataTransfer.setData("text/plain", node.type);
                    e.dataTransfer.effectAllowed = "move";
                    setPendingNode(null);
                  }}
                  className={cn(
                    "flex items-center gap-2 px-2.5 py-2 rounded-md border cursor-pointer transition-colors",
                    isActive
                      ? "bg-indigo-900/50 border-indigo-500 ring-1 ring-indigo-500/50"
                      : "bg-zinc-800 border-zinc-700 hover:border-zinc-500"
                  )}
                >
                  <div className={cn("w-2.5 h-2.5 rounded-sm", node.color)} />
                  <span className="text-xs text-zinc-300">{node.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
