/**
 * Agent 流式对话 Hook
 * 封装与后端 Agent 服务的通信，支持流式(SSE)和同步两种模式。
 * 解析 SSE 事件（token、tool_start、block、done 等）并驱动 agent-run-store 状态更新。
 */
import { useAgentRunStore } from "@/stores/agent-run-store";

interface StreamRunOptions {
  domainCode: string;
  agentCode?: string;
  workflowCode?: string;
  userInput: string;
  formInput?: Record<string, unknown>;
  source?: string;
  threadId?: string;
}

export function useAgentStream() {
  const store = useAgentRunStore();

  const runStream = async (options: StreamRunOptions) => {
    store.reset();

    const response = await fetch("/api/agent/run/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        domainCode: options.domainCode,
        agentCode: options.agentCode,
        workflowCode: options.workflowCode,
        userInput: options.userInput,
        formInput: options.formInput,
        source: options.source || "front_app",
        ...(options.threadId && { threadId: options.threadId }),
      }),
    });

    if (!response.ok) {
      store.failRun(`Request failed: ${response.status}`);
      return;
    }

    const reader = response.body?.getReader();
    if (!reader) {
      store.failRun("No response stream");
      return;
    }

    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        if (line.startsWith("data: ")) {
          try {
            const event = JSON.parse(line.slice(6));
            handleEvent(event, store);
          } catch {
            // skip malformed events
          }
        }
      }
    }
  };

  const runSync = async (options: StreamRunOptions) => {
    store.reset();
    store.startRun("pending");

    try {
      const response = await fetch("/api/agent/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          domainCode: options.domainCode,
          agentCode: options.agentCode,
          workflowCode: options.workflowCode,
          userInput: options.userInput,
          formInput: options.formInput,
          source: options.source || "front_app",
        }),
      });

      if (!response.ok) {
        store.failRun(`Request failed: ${response.status}`);
        return;
      }

      const data = await response.json();
      if (data.timeline) {
        for (const item of data.timeline) {
          store.addTimelineItem(item);
        }
      }
      if (data.toolCalls) {
        for (const call of data.toolCalls) {
          store.addToolCall(call);
        }
      }
      store.finishRun(data.structuredResult);
    } catch (err) {
      store.failRun(err instanceof Error ? err.message : "Unknown error");
    }
  };

  return { runStream, runSync, ...store };
}

function handleEvent(event: Record<string, unknown>, store: ReturnType<typeof useAgentRunStore.getState>) {
  switch (event.type) {
    case "run_started":
      store.startRun(
        event.runId as string,
        (event.traceProvider as string) ?? null,
        (event.traceRunId as string) ?? null,
      );
      break;
    case "node_started":
      store.updateCurrentNode(event.nodeId as string);
      store.addTimelineItem({
        nodeId: event.nodeId as string,
        nodeType: event.nodeType as string,
        nodeName: event.nodeName as string || event.nodeId as string,
        status: "running",
      });
      break;
    case "token":
      store.appendToken(event.content as string);
      break;
    case "block":
      store.appendBlock({
        component: event.component as string,
        data: (event.data as Record<string, unknown>) || {},
      });
      break;
    case "tool_start":
      store.addToolCall({
        toolCode: event.tool as string,
        input: (event.input as Record<string, unknown>) || {},
        output: null,
        status: "running",
      });
      break;
    case "tool_end":
      store.updateLastToolCall({
        output: (event.output as Record<string, unknown>) || null,
        status: event.status as string || "success",
        durationMs: event.durationMs as number | undefined,
      });
      break;
    case "react_iteration":
      store.addTimelineItem({
        nodeId: `react_iter_${event.iteration}`,
        nodeType: "react",
        nodeName: `推理迭代 #${event.iteration}`,
        status: "running",
      });
      break;
    case "tool_call":
      store.addToolCall({
        toolCode: event.toolCode as string,
        input: (event.payload as Record<string, unknown>) || {},
        output: null,
        status: "running",
      });
      break;
    case "node_finished":
      store.addTimelineItem({
        nodeId: event.nodeId as string,
        nodeType: (event.nodeType as string) || "agent",
        nodeName: (event.nodeName as string) || event.nodeId as string,
        status: event.status as string || "completed",
        durationMs: event.durationMs as number | undefined,
      });
      break;
    case "done":
      store.finishRun(
        { runId: event.runId, status: event.status, durationMs: event.durationMs } as Record<string, unknown>,
        (event.traceProvider as string) ?? null,
        (event.traceRunId as string) ?? null,
      );
      break;
    case "run_finished":
      store.finishRun((event.result as Record<string, unknown>) || null);
      break;
  }
}
