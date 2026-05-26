"use client";

import { cn } from "@/lib/utils";

export interface TimelineItem {
  nodeId: string;
  nodeType: string;
  nodeName: string;
  status: "running" | "completed" | "failed" | "pending";
  durationMs?: number;
}

interface AgentTimelineProps {
  items: TimelineItem[];
  currentNodeId?: string;
}

const nodeTypeColors: Record<string, string> = {
  agent: "bg-purple-500",
  rag: "bg-blue-500",
  tool: "bg-emerald-500",
  condition: "bg-amber-500",
  approval: "bg-orange-500",
  output: "bg-indigo-500",
  transform: "bg-cyan-500",
};

const statusIcons: Record<string, React.ReactNode> = {
  completed: (
    <svg className="w-3 h-3 text-emerald-600" fill="currentColor" viewBox="0 0 20 20">
      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
    </svg>
  ),
  failed: (
    <svg className="w-3 h-3 text-red-600" fill="currentColor" viewBox="0 0 20 20">
      <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
    </svg>
  ),
  running: (
    <div className="w-3 h-3 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
  ),
  pending: <div className="w-2 h-2 rounded-full bg-zinc-300" />,
};

export function AgentTimeline({ items, currentNodeId }: AgentTimelineProps) {
  if (items.length === 0) {
    return (
      <div className="text-center py-8">
        <p className="text-sm text-zinc-500">No execution trace yet</p>
        <p className="text-xs text-zinc-400 mt-1">
          Run an agent to see the execution timeline
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-0">
      {items.map((item, idx) => (
        <div
          key={item.nodeId + idx}
          className={cn(
            "flex gap-3 py-2 px-2 rounded-md transition-colors",
            currentNodeId === item.nodeId && "bg-indigo-50"
          )}
        >
          <div className="flex flex-col items-center pt-0.5">
            <div
              className={cn(
                "w-5 h-5 rounded-full flex items-center justify-center",
                item.status === "completed" && "bg-emerald-50",
                item.status === "failed" && "bg-red-50",
                item.status === "running" && "bg-indigo-50",
                item.status === "pending" && "bg-zinc-100"
              )}
            >
              {statusIcons[item.status]}
            </div>
            {idx < items.length - 1 && (
              <div className="w-px flex-1 bg-zinc-200 mt-1 min-h-[16px]" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <div
                className={cn(
                  "w-1.5 h-1.5 rounded-full",
                  nodeTypeColors[item.nodeType] || "bg-zinc-400"
                )}
              />
              <span className="text-sm font-medium text-zinc-900 truncate">
                {item.nodeName}
              </span>
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-xs text-zinc-500">{item.nodeType}</span>
              {item.durationMs !== undefined && (
                <span className="text-xs text-zinc-400">
                  {item.durationMs}ms
                </span>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
