"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useState } from "react";

export interface ToolCall {
  toolCode: string;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  status: "success" | "failed" | "running" | "pending_approval";
  durationMs?: number;
  error?: string;
}

interface ToolCallPanelProps {
  toolCalls: ToolCall[];
}

export function ToolCallPanel({ toolCalls }: ToolCallPanelProps) {
  const [expanded, setExpanded] = useState<string | null>(null);

  if (toolCalls.length === 0) {
    return (
      <div className="text-center py-4">
        <p className="text-xs text-zinc-500">No tool calls</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {toolCalls.map((call, idx) => {
        const key = `${call.toolCode}-${idx}`;
        const isExpanded = expanded === key;
        return (
          <Card
            key={key}
            className={cn("cursor-pointer transition-shadow", isExpanded && "shadow-sm")}
            onClick={() => setExpanded(isExpanded ? null : key)}
          >
            <CardContent className="py-2.5 px-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <svg
                    className="w-3.5 h-3.5 text-zinc-500"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={1.5}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M11.42 15.17l-5.1-5.1a2.25 2.25 0 010-3.18l.72-.72a2.25 2.25 0 013.18 0l5.1 5.1"
                    />
                  </svg>
                  <span className="text-sm font-medium text-zinc-800">
                    {call.toolCode}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {call.durationMs !== undefined && (
                    <span className="text-xs text-zinc-400">
                      {call.durationMs}ms
                    </span>
                  )}
                  <Badge
                    variant={call.status === "success" ? "default" : "destructive"}
                    className="text-[10px] px-1.5 py-0"
                  >
                    {call.status}
                  </Badge>
                </div>
              </div>
              {isExpanded && (
                <div className="mt-3 space-y-2">
                  <div>
                    <p className="text-xs font-medium text-zinc-600 mb-1">
                      Input
                    </p>
                    <pre className="text-xs bg-zinc-50 border border-zinc-200 rounded p-2 overflow-auto max-h-32 font-mono">
                      {JSON.stringify(call.input, null, 2)}
                    </pre>
                  </div>
                  {call.output && (
                    <div>
                      <p className="text-xs font-medium text-zinc-600 mb-1">
                        Output
                      </p>
                      <pre className="text-xs bg-zinc-50 border border-zinc-200 rounded p-2 overflow-auto max-h-32 font-mono">
                        {JSON.stringify(call.output, null, 2)}
                      </pre>
                    </div>
                  )}
                  {call.error && (
                    <p className="text-xs text-red-600">{call.error}</p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
