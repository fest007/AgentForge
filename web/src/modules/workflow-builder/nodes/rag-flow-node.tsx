/** 知识检索(RAG)节点 — 画布上代表从知识库检索相关文档的步骤 */
"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";

export function RagFlowNode({ data }: NodeProps) {
  return (
    <div className="px-4 py-3 rounded-lg border-2 border-blue-400 bg-blue-950/80 shadow-lg min-w-[160px]">
      <Handle type="target" position={Position.Top} className="!bg-blue-400 !w-2.5 !h-2.5" />
      <div className="flex items-center gap-2">
        <div className="w-6 h-6 rounded bg-blue-500/30 flex items-center justify-center">
          <svg className="w-3.5 h-3.5 text-blue-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
          </svg>
        </div>
        <div>
          <p className="text-xs text-blue-300 font-medium">RAG</p>
          <p className="text-sm text-white font-semibold">{(data as { label?: string }).label || "Knowledge Retrieval"}</p>
        </div>
      </div>
      <Handle type="source" position={Position.Bottom} className="!bg-blue-400 !w-2.5 !h-2.5" />
    </div>
  );
}
