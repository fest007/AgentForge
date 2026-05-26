/** 工具调用节点 — 画布上代表调用外部工具/API 的步骤 */
"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";

export function ToolFlowNode({ data }: NodeProps) {
  return (
    <div className="px-4 py-3 rounded-lg border-2 border-emerald-400 bg-emerald-950/80 shadow-lg min-w-[160px]">
      <Handle type="target" position={Position.Top} className="!bg-emerald-400 !w-2.5 !h-2.5" />
      <div className="flex items-center gap-2">
        <div className="w-6 h-6 rounded bg-emerald-500/30 flex items-center justify-center">
          <svg className="w-3.5 h-3.5 text-emerald-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M11.42 15.17l-5.1-5.1a2.25 2.25 0 010-3.18l.72-.72a2.25 2.25 0 013.18 0l5.1 5.1" />
          </svg>
        </div>
        <div>
          <p className="text-xs text-emerald-300 font-medium">Tool</p>
          <p className="text-sm text-white font-semibold">{(data as { label?: string }).label || "Tool Node"}</p>
        </div>
      </div>
      <Handle type="source" position={Position.Bottom} className="!bg-emerald-400 !w-2.5 !h-2.5" />
    </div>
  );
}
