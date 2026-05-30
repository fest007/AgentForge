/** MCP 工具节点 — 画布上代表调用 MCP 服务器上的某个工具 */
"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";

export function McpToolFlowNode({ data }: NodeProps) {
  const label = (data as { label?: string }).label || "MCP Tool";
  const toolName = (data as { config?: { toolName?: string } }).config?.toolName;
  return (
    <div className="px-4 py-3 rounded-lg border-2 border-teal-400 bg-teal-950/80 shadow-lg min-w-[160px]">
      <Handle type="target" position={Position.Top} className="!bg-teal-400 !w-2.5 !h-2.5" />
      <div className="flex items-center gap-2">
        <div className="w-6 h-6 rounded bg-teal-500/30 flex items-center justify-center">
          <svg className="w-3.5 h-3.5 text-teal-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 14.25h13.5m-13.5 0a3 3 0 01-3-3m3 3a3 3 0 100 6h13.5a3 3 0 100-6m-16.5-3a3 3 0 013-3h13.5a3 3 0 013 3m-19.5 0a4.5 4.5 0 01.9-2.7L5.737 5.1a3.375 3.375 0 012.7-1.35h7.126c1.062 0 2.062.5 2.7 1.35l2.587 3.45a4.5 4.5 0 01.9 2.7" />
          </svg>
        </div>
        <div>
          <p className="text-xs text-teal-300 font-medium">MCP</p>
          <p className="text-sm text-white font-semibold">{label}</p>
          {toolName && (
            <p className="text-[10px] text-teal-400/80 font-mono">{toolName}</p>
          )}
        </div>
      </div>
      <Handle type="source" position={Position.Bottom} className="!bg-teal-400 !w-2.5 !h-2.5" />
    </div>
  );
}
