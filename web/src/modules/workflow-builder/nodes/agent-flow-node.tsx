/** Agent 推理节点 — 画布上代表一个 LLM 推理步骤的可视化节点 */
"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";

export function AgentFlowNode({ data }: NodeProps) {
  return (
    <div className="px-4 py-3 rounded-lg border-2 border-purple-400 bg-purple-950/80 shadow-lg min-w-[160px]">
      <Handle type="target" position={Position.Top} className="!bg-purple-400 !w-2.5 !h-2.5" />
      <div className="flex items-center gap-2">
        <div className="w-6 h-6 rounded bg-purple-500/30 flex items-center justify-center">
          <svg className="w-3.5 h-3.5 text-purple-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
          </svg>
        </div>
        <div>
          <p className="text-xs text-purple-300 font-medium">{(data as { nodeType?: string }).nodeType || "Agent"}</p>
          <p className="text-sm text-white font-semibold">{(data as { label?: string }).label || "Agent Node"}</p>
        </div>
      </div>
      <Handle type="source" position={Position.Bottom} className="!bg-purple-400 !w-2.5 !h-2.5" />
    </div>
  );
}
