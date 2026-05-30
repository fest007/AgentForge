/**
 * API 文档页 — 面向外部接入方的静态接口说明：
 * 鉴权、限流、端点、参数、错误码、示例。
 */
"use client";

import { useEffect, useMemo, useState } from "react";

interface WorkflowSummary {
  id: string;
  code: string;
  name: string;
  domainCode: string;
  apiEnabled: boolean;
  status: string;
}

function CodeBlock({ code, lang }: { code: string; lang?: string }) {
  return (
    <div className="relative group">
      <pre className="bg-zinc-900 border border-zinc-800 rounded-md p-3 text-xs text-zinc-100 overflow-x-auto">
        <code>{code}</code>
      </pre>
      <button
        onClick={() => navigator.clipboard.writeText(code)}
        className="absolute top-2 right-2 text-[10px] px-2 py-0.5 bg-zinc-700 text-zinc-200 hover:text-white rounded opacity-0 group-hover:opacity-100 transition-opacity"
      >
        {lang || "复制"}
      </button>
    </div>
  );
}

// 外部 API 由 agent-service（FastAPI）提供，默认 8000 端口；Web 前端（3000）不直接挂这些路由。
// 优先级：NEXT_PUBLIC_AGENT_API_BASE_URL → 浏览器同源 hostname:8000 → 占位 https://your-host
function resolveAgentApiBaseUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_AGENT_API_BASE_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  if (typeof window !== "undefined" && window.location?.hostname) {
    const { protocol, hostname } = window.location;
    return `${protocol}//${hostname}:8000`;
  }
  return "https://your-host";
}

export default function ApiDocsPage() {
  const [workflows, setWorkflows] = useState<WorkflowSummary[]>([]);
  const baseUrl = useMemo(() => resolveAgentApiBaseUrl(), []);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/admin/workflows");
        const data = await res.json();
        const list = Array.isArray(data) ? data : [];
        setWorkflows(list.filter((w: WorkflowSummary) => w.apiEnabled && w.status === "published"));
      } catch { /* 静默失败 */ }
    })();
  }, []);

  const curlRun = `curl -X POST ${baseUrl}/v1/workflows/<WORKFLOW_ID>/run \\
  -H "Authorization: Bearer af_xxxxxxxx..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "userInput": "你的问题",
    "formInput": { "key": "value" }
  }'`;

  const curlStream = `curl -N -X POST ${baseUrl}/v1/workflows/<WORKFLOW_ID>/run/stream \\
  -H "Authorization: Bearer af_xxxxxxxx..." \\
  -H "Content-Type: application/json" \\
  -d '{ "userInput": "你的问题" }'`;

  const jsExample = `const res = await fetch(
  "${baseUrl}/v1/workflows/<WORKFLOW_ID>/run",
  {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + process.env.AGENTFORGE_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ userInput: "你的问题" }),
  }
);
const data = await res.json();
console.log(data.structuredResult);`;

  return (
    <div className="p-6 max-w-4xl space-y-8">
      <header>
        <h1 className="text-xl font-semibold text-zinc-900">外部 API 文档</h1>
        <p className="text-sm text-zinc-600 mt-1">
          通过 API Key 在外部系统中调用已发布的 AgentForge 工作流。
        </p>
      </header>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-zinc-900">1. 鉴权</h2>
        <p className="text-sm text-zinc-700">
          所有请求必须携带 Bearer Token（即 API Key 明文）。在“API Key 管理”页面创建 Key，
          复制保存返回的明文（仅展示一次），按下方格式放入 <code className="text-emerald-700 bg-emerald-50 px-1 rounded">Authorization</code> 头。
        </p>
        <CodeBlock code={`Authorization: Bearer af_xxxxxxxxxxxx...`} />
        <p className="text-xs text-zinc-500">
          Key 只存储 SHA-256 哈希；丢失后只能轮换重发。
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-zinc-900">2. 限流</h2>
        <ul className="text-sm text-zinc-700 list-disc pl-5 space-y-1">
          <li>每个 Key 默认 100 次/分钟（创建时可调整）。</li>
          <li>全局上限 1000 次/分钟，超过返回 <code className="text-zinc-900 bg-zinc-100 px-1 rounded">429</code>。</li>
          <li>限流响应包含 <code className="text-zinc-900 bg-zinc-100 px-1 rounded">Retry-After: 60</code> 头。</li>
          <li>滑动窗口实现，相邻分钟边界不会爆发。</li>
        </ul>
      </section>
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-zinc-900">3. 端点</h2>
        <div className="text-xs text-zinc-700 bg-amber-50 border border-amber-200 rounded px-3 py-2">
          外部 API 由 <code className="text-emerald-700 bg-white px-1 rounded">agent-service</code> 提供，默认监听 8000 端口（非前端 3000）。
          当前页面解析到的 Base URL：<code className="text-zinc-900 bg-white px-1 rounded">{baseUrl}</code>
          。生产部署可通过环境变量 <code className="text-zinc-900 bg-white px-1 rounded">NEXT_PUBLIC_AGENT_API_BASE_URL</code> 覆盖，例如经反向代理统一对外。
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 font-mono font-semibold">POST</span>
            <code className="text-sm text-zinc-900 break-all">{baseUrl}/v1/workflows/{"{id}"}/run</code>
          </div>
          <p className="text-xs text-zinc-600 pl-1">同步执行已发布且 apiEnabled 的 workflow。返回结构化结果。</p>
          <CodeBlock code={curlRun} lang="bash" />
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 font-mono font-semibold">POST</span>
            <code className="text-sm text-zinc-900 break-all">{baseUrl}/v1/workflows/{"{id}"}/run/stream</code>
          </div>
          <p className="text-xs text-zinc-600 pl-1">SSE 流式执行；事件类型包括 <code className="text-zinc-900 bg-zinc-100 px-1 rounded">token</code> / <code className="text-zinc-900 bg-zinc-100 px-1 rounded">tool_start</code> / <code className="text-zinc-900 bg-zinc-100 px-1 rounded">tool_end</code> / <code className="text-zinc-900 bg-zinc-100 px-1 rounded">node_started</code> / <code className="text-zinc-900 bg-zinc-100 px-1 rounded">node_finished</code> / <code className="text-zinc-900 bg-zinc-100 px-1 rounded">done</code> / <code className="text-zinc-900 bg-zinc-100 px-1 rounded">error</code>。</p>
          <CodeBlock code={curlStream} lang="bash" />
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 font-mono font-semibold">GET</span>
            <code className="text-sm text-zinc-900 break-all">{baseUrl}/v1/workflows</code>
          </div>
          <p className="text-xs text-zinc-600 pl-1">列出当前 Key 可访问的工作流（需 <code className="text-zinc-900 bg-zinc-100 px-1 rounded">workflow:read</code> scope）。</p>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-zinc-900">4. 请求参数</h2>
        <CodeBlock code={`{
  "userInput": "string  // 必填，用户输入",
  "formInput": "object  // 可选，表单结构化输入",
  "conversationHistory": "array   // 可选，仅 stream 端点",
  "threadId": "string   // 可选，仅 stream 端点；用于短期记忆"
}`} />
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-zinc-900">5. JavaScript 示例</h2>
        <CodeBlock code={jsExample} lang="js" />
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-zinc-900">6. 错误码</h2>
        <table className="w-full text-sm border border-zinc-200 rounded overflow-hidden bg-white">
          <thead className="bg-zinc-100 text-zinc-700 text-xs">
            <tr>
              <th className="text-left px-3 py-2">状态码</th>
              <th className="text-left px-3 py-2">含义</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 text-zinc-800">
            <tr><td className="px-3 py-1.5 font-mono">401</td><td className="px-3 py-1.5">缺失或无效 Authorization 头</td></tr>
            <tr><td className="px-3 py-1.5 font-mono">403</td><td className="px-3 py-1.5">Key 已禁用 / 已过期 / 无权访问该 workflow / 缺少 scope</td></tr>
            <tr><td className="px-3 py-1.5 font-mono">404</td><td className="px-3 py-1.5">workflow 不存在或未发布</td></tr>
            <tr><td className="px-3 py-1.5 font-mono">429</td><td className="px-3 py-1.5">超出速率限制（响应含 Retry-After 头）</td></tr>
            <tr><td className="px-3 py-1.5 font-mono">500</td><td className="px-3 py-1.5">执行错误，详情见 detail 字段</td></tr>
          </tbody>
        </table>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-zinc-900">7. 已开放的工作流</h2>
        {workflows.length === 0 ? (
          <p className="text-xs text-zinc-600">尚无 apiEnabled=true 的已发布工作流。在工作流编辑页打开“启用外部 API”后，方可通过 v1 端点调用。</p>
        ) : (
          <table className="w-full text-sm border border-zinc-200 rounded overflow-hidden bg-white">
            <thead className="bg-zinc-100 text-zinc-700 text-xs">
              <tr>
                <th className="text-left px-3 py-2">名称</th>
                <th className="text-left px-3 py-2">ID</th>
                <th className="text-left px-3 py-2">域</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 text-zinc-800">
              {workflows.map((w) => (
                <tr key={w.id}>
                  <td className="px-3 py-1.5">{w.name}</td>
                  <td className="px-3 py-1.5 font-mono text-xs text-zinc-600">{w.id}</td>
                  <td className="px-3 py-1.5 text-xs text-zinc-600">{w.domainCode}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

