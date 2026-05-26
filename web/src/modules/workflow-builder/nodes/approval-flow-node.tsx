/** 人工审批/风控节点 — 暂停流程等待人工确认后继续 */
"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";

export function ApprovalFlowNode({ data }: NodeProps) {
  return (
    <div className="px-4 py-3 rounded-lg border-2 border-orange-400 bg-orange-950/80 shadow-lg min-w-[160px]">
      <Handle type="target" position={Position.Top} className="!bg-orange-400 !w-2.5 !h-2.5" />
      <div className="flex items-center gap-2">
        <div className="w-6 h-6 rounded bg-orange-500/30 flex items-center justify-center">
          <svg className="w-3.5 h-3.5 text-orange-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
          </svg>
        </div>
        <div>
          <p className="text-xs text-orange-300 font-medium">Approval</p>
          <p className="text-sm text-white font-semibold">{(data as { label?: string }).label || "Human Review"}</p>
        </div>
      </div>
      <Handle type="source" position={Position.Bottom} className="!bg-orange-400 !w-2.5 !h-2.5" />
    </div>
  );
}
