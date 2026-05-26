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
    | "tool_call"
    | "approval_required"
    | "node_finished"
    | "run_finished";
  [key: string]: unknown;
}
