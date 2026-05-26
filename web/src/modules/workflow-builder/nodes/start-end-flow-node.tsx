/** 开始/结束节点 — 标记工作流的入口和出口 */
"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";

export function StartEndFlowNode({ data }: NodeProps) {
  const nodeType = (data as { nodeType?: string }).nodeType;
  const isStart = nodeType === "start";
  return (
    <div className="px-4 py-2.5 rounded-full border-2 border-zinc-500 bg-zinc-800/80 shadow-lg min-w-[100px] text-center">
      {!isStart && <Handle type="target" position={Position.Top} className="!bg-zinc-400 !w-2.5 !h-2.5" />}
      <p className="text-sm text-zinc-200 font-medium">{isStart ? "Start" : "End"}</p>
      {isStart && <Handle type="source" position={Position.Bottom} className="!bg-zinc-400 !w-2.5 !h-2.5" />}
    </div>
  );
}
