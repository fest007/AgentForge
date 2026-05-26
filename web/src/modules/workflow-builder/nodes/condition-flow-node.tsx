/** 条件分支节点 — 根据上游输出判断走哪条分支 */
"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";

export function ConditionFlowNode({ data }: NodeProps) {
  return (
    <div className="px-4 py-3 rounded-lg border-2 border-amber-400 bg-amber-950/80 shadow-lg min-w-[140px] rotate-0">
      <Handle type="target" position={Position.Top} className="!bg-amber-400 !w-2.5 !h-2.5" />
      <div className="flex items-center gap-2">
        <div className="w-6 h-6 rounded bg-amber-500/30 flex items-center justify-center">
          <svg className="w-3.5 h-3.5 text-amber-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9.879 7.519c1.171-1.025 3.071-1.025 4.242 0 1.172 1.025 1.172 2.687 0 3.712-.203.179-.43.326-.67.442-.745.361-1.45.999-1.45 1.827v.75M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9 5.25h.008v.008H12v-.008z" />
          </svg>
        </div>
        <div>
          <p className="text-xs text-amber-300 font-medium">Condition</p>
          <p className="text-sm text-white font-semibold">{(data as { label?: string }).label || "Branch"}</p>
        </div>
      </div>
      <Handle type="source" position={Position.Bottom} id="true" className="!bg-emerald-400 !w-2.5 !h-2.5 !left-[30%]" />
      <Handle type="source" position={Position.Bottom} id="false" className="!bg-red-400 !w-2.5 !h-2.5 !left-[70%]" />
    </div>
  );
}
