export interface AgentRunInput {
  domainCode: string;
  agentCode?: string;
  workflowCode?: string;
  userInput: string;
  formInput?: Record<string, unknown>;
  source: "front_app" | "console" | "admin_test";
}

export interface AgentRunOutput {
  runId: string;
  status: "success" | "failed" | "pending_approval";
  structuredResult: Record<string, unknown> | null;
  timeline: TimelineItem[];
  toolCalls: ToolCallRecord[];
  // 端到端透传 LangSmith trace 引用；为空表示 trace 未启用 / 采样未命中
  traceProvider?: string | null;
  traceRunId?: string | null;
}

export interface TimelineItem {
  nodeId: string;
  nodeType: string;
  nodeName: string;
  status: string;
  durationMs?: number;
}

export interface ToolCallRecord {
  toolCode: string;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  status: string;
  durationMs?: number;
}

export interface AgentStreamEvent {
  type:
    | "run_started"
    | "node_started"
    | "token"
    | "block"
    | "tool_start"
    | "tool_end"
    | "tool_call"
    | "react_iteration"
    | "approval_required"
    | "node_finished"
    | "done"
    | "run_finished";
  /** run_started 携带的 trace 引用 */
  traceProvider?: string | null;
  /** run_started / done 携带的 trace 运行 ID，可用于跳转到 LangSmith 等平台 */
  traceRunId?: string | null;
  [key: string]: unknown;
}
