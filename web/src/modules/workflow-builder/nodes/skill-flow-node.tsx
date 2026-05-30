/** Skill 节点 — 画布上代表调用一个已定义 Skill（prompt/chain/workflow） */
"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";

export function SkillFlowNode({ data }: NodeProps) {
  const label = (data as { label?: string }).label || "Skill";
  const skillCode = (data as { config?: { skillCode?: string } }).config?.skillCode;
  return (
    <div className="px-4 py-3 rounded-lg border-2 border-fuchsia-400 bg-fuchsia-950/80 shadow-lg min-w-[160px]">
      <Handle type="target" position={Position.Top} className="!bg-fuchsia-400 !w-2.5 !h-2.5" />
      <div className="flex items-center gap-2">
        <div className="w-6 h-6 rounded bg-fuchsia-500/30 flex items-center justify-center">
          <svg className="w-3.5 h-3.5 text-fuchsia-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
          </svg>
        </div>
        <div>
          <p className="text-xs text-fuchsia-300 font-medium">Skill</p>
          <p className="text-sm text-white font-semibold">{label}</p>
          {skillCode && (
            <p className="text-[10px] text-fuchsia-400/80 font-mono">{skillCode}</p>
          )}
        </div>
      </div>
      <Handle type="source" position={Position.Bottom} className="!bg-fuchsia-400 !w-2.5 !h-2.5" />
    </div>
  );
}
