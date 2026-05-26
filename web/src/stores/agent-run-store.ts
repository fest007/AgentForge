/**
 * Agent 执行状态管理
 * 跟踪一次 Agent 运行的完整生命周期：启动 → 节点执行 → 工具调用 → 流式 token → 完成/失败。
 * 被 useAgentStream hook 驱动，供对话界面和执行轨迹组件消费。
 */
import { create } from "zustand";

interface TimelineItem {
  nodeId: string;
  nodeType: string;
  nodeName: string;
  status: string;
  durationMs?: number;
}

interface ToolCall {
  toolCode: string;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  status: string;
  durationMs?: number;
}

interface Block {
  component: string;
  data: Record<string, unknown>;
}

interface AgentRunState {
  isRunning: boolean;
  runId: string | null;
  currentNodeId: string | null;
  timeline: TimelineItem[];
  toolCalls: ToolCall[];
  blocks: Block[];
  result: Record<string, unknown> | null;
  error: string | null;
  tokens: string;

  startRun: (runId: string) => void;
  addTimelineItem: (item: TimelineItem) => void;
  updateCurrentNode: (nodeId: string) => void;
  addToolCall: (call: ToolCall) => void;
  updateLastToolCall: (update: Partial<ToolCall>) => void;
  appendToken: (token: string) => void;
  appendBlock: (block: Block) => void;
  finishRun: (result: Record<string, unknown> | null) => void;
  failRun: (error: string) => void;
  reset: () => void;
}

export const useAgentRunStore = create<AgentRunState>((set) => ({
  isRunning: false,
  runId: null,
  currentNodeId: null,
  timeline: [],
  toolCalls: [],
  blocks: [],
  result: null,
  error: null,
  tokens: "",

  startRun: (runId) =>
    set({
      isRunning: true,
      runId,
      currentNodeId: null,
      timeline: [],
      toolCalls: [],
      blocks: [],
      result: null,
      error: null,
      tokens: "",
    }),

  addTimelineItem: (item) =>
    set((state) => ({ timeline: [...state.timeline, item] })),

  updateCurrentNode: (nodeId) => set({ currentNodeId: nodeId }),

  addToolCall: (call) =>
    set((state) => ({ toolCalls: [...state.toolCalls, call] })),

  updateLastToolCall: (update) =>
    set((state) => {
      const calls = [...state.toolCalls];
      if (calls.length > 0) {
        calls[calls.length - 1] = { ...calls[calls.length - 1], ...update };
      }
      return { toolCalls: calls };
    }),

  appendToken: (token) =>
    set((state) => ({ tokens: state.tokens + token })),

  appendBlock: (block) =>
    set((state) => ({ blocks: [...state.blocks, block] })),

  finishRun: (result) => set({ isRunning: false, result }),

  failRun: (error) => set({ isRunning: false, error }),

  reset: () =>
    set({
      isRunning: false,
      runId: null,
      currentNodeId: null,
      timeline: [],
      toolCalls: [],
      blocks: [],
      result: null,
      error: null,
      tokens: "",
    }),
}));
