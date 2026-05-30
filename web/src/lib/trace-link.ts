/**
 * 把 AgentRun 表里的 traceProvider + traceRunId 组装成可跳转的 URL。
 *
 * 设计要点：
 * - 缺任何配置（base/org/project）→ 返回 null，前端不显示按钮（trace 仍照常采集）
 * - SaaS / 自托管 LangSmith 切换：改 LANGSMITH_WEB_URL env 即可
 * - 加新 provider（如 Langfuse）只在这里加 case 分支，前端无感
 *
 * 这个函数只在服务器端使用（BFF route）。客户端只接收已组装好的 URL，
 * 避免把 ORG_ID / PROJECT_ID 这种半敏感配置塞进 NEXT_PUBLIC_*。
 */
export function buildTraceUrl(
  provider: string | null | undefined,
  runId: string | null | undefined,
): string | null {
  if (!provider || !runId) return null;

  if (provider === "langsmith") {
    const base = (process.env.LANGSMITH_WEB_URL || "https://smith.langchain.com").replace(/\/$/, "");
    const orgId = process.env.LANGSMITH_ORG_ID;
    const projectId = process.env.LANGSMITH_PROJECT_ID;
    if (!orgId || !projectId) return null;
    return `${base}/o/${orgId}/projects/p/${projectId}/r/${runId}`;
  }

  if (provider === "langfuse") {
    const base = (process.env.LANGFUSE_WEB_URL || "").replace(/\/$/, "");
    const projectId = process.env.LANGFUSE_PROJECT_ID;
    if (!base || !projectId) return null;
    return `${base}/project/${projectId}/traces/${runId}`;
  }

  return null;
}
