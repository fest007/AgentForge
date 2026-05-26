/** 输出格式化节点 — 将上游结果整理为最终输出格式 */
"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";

export function OutputFlowNode({ data }: NodeProps) {
  return (
    <div className="px-4 py-3 rounded-lg border-2 border-indigo-400 bg-indigo-950/80 shadow-lg min-w-[160px]">
      <Handle type="target" position={Position.Top} className="!bg-indigo-400 !w-2.5 !h-2.5" />
      <div className="flex items-center gap-2">
        <div className="w-6 h-6 rounded bg-indigo-500/30 flex items-center justify-center">
          <svg className="w-3.5 h-3.5 text-indigo-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 9.776c.112-.017.227-.026.344-.026h15.812c.117 0 .232.009.344.026m-16.5 0a2.25 2.25 0 00-1.883 2.542l.857 6a2.25 2.25 0 002.227 1.932H19.05a2.25 2.25 0 002.227-1.932l.857-6a2.25 2.25 0 00-1.883-2.542m-16.5 0V6A2.25 2.25 0 016 3.75h3.879a1.5 1.5 0 011.06.44l2.122 2.12a1.5 1.5 0 001.06.44H18A2.25 2.25 0 0120.25 9v.776" />
          </svg>
        </div>
        <div>
          <p className="text-xs text-indigo-300 font-medium">Output</p>
          <p className="text-sm text-white font-semibold">{(data as { label?: string }).label || "Output"}</p>
        </div>
      </div>
      <Handle type="source" position={Position.Bottom} className="!bg-indigo-400 !w-2.5 !h-2.5" />
    </div>
  );
}
