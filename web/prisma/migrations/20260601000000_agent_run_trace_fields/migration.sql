-- ============================================================
-- AgentRun 加 LangSmith / Langfuse 等观测平台的 trace 引用
-- - traceProvider：'langsmith' / 'langfuse' / NULL（未启用 trace 时）
-- - traceRunId：第三方平台的 run id；前端用 trace-link.ts 组装跳转链接
-- 不绑死 vendor 名（避免再走 isPublished 那种漂移），切自托管或加 Langfuse
-- 时改 env / lib 一处即可，不动数据
-- ============================================================
ALTER TABLE "AgentRun" ADD COLUMN IF NOT EXISTS "traceProvider" TEXT;
ALTER TABLE "AgentRun" ADD COLUMN IF NOT EXISTS "traceRunId" TEXT;
CREATE INDEX IF NOT EXISTS "AgentRun_traceProvider_traceRunId_idx" ON "AgentRun" ("traceProvider", "traceRunId");
