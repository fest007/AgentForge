-- ============================================================
-- 补丁迁移：将 schema.prisma 自上次 init 以来累积的字段/表落库
--   1. Tool 新增 category / builtIn
--   2. KnowledgeBase 新增 ragStrategy / indexConfig / retrievalConfig / bm25Index / graphData
--   3. KnowledgeChunk 新增 vectorId / bm25Terms / entities / relations
--   4. WorkflowDefinition 新增 isPublished / apiEnabled / inputSchema / outputSchema
--   5. 新表 Skill / McpServer / ApiKey / ApiCallLog
--
-- 兼容说明：本机此前可能通过 `prisma db push` 或手工 SQL 已经把这些列建好，
-- 因此整个文件使用 IF NOT EXISTS / 条件块，可幂等执行；fresh 环境也一次到位。
-- ============================================================

-- 1. Tool ------------------------------------------------------
ALTER TABLE "Tool" ADD COLUMN IF NOT EXISTS "category" TEXT NOT NULL DEFAULT 'business';
ALTER TABLE "Tool" ADD COLUMN IF NOT EXISTS "builtIn" BOOLEAN NOT NULL DEFAULT false;

-- 2. KnowledgeBase --------------------------------------------
ALTER TABLE "KnowledgeBase" ADD COLUMN IF NOT EXISTS "ragStrategy" TEXT NOT NULL DEFAULT 'traditional';
ALTER TABLE "KnowledgeBase" ADD COLUMN IF NOT EXISTS "indexConfig" JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE "KnowledgeBase" ADD COLUMN IF NOT EXISTS "retrievalConfig" JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE "KnowledgeBase" ADD COLUMN IF NOT EXISTS "bm25Index" JSONB;
ALTER TABLE "KnowledgeBase" ADD COLUMN IF NOT EXISTS "graphData" JSONB;

-- 3. KnowledgeChunk -------------------------------------------
ALTER TABLE "KnowledgeChunk" ADD COLUMN IF NOT EXISTS "vectorId" TEXT;
ALTER TABLE "KnowledgeChunk" ADD COLUMN IF NOT EXISTS "bm25Terms" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "KnowledgeChunk" ADD COLUMN IF NOT EXISTS "entities" JSONB;
ALTER TABLE "KnowledgeChunk" ADD COLUMN IF NOT EXISTS "relations" JSONB;

-- 4. WorkflowDefinition ---------------------------------------
ALTER TABLE "WorkflowDefinition" ADD COLUMN IF NOT EXISTS "isPublished" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "WorkflowDefinition" ADD COLUMN IF NOT EXISTS "apiEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "WorkflowDefinition" ADD COLUMN IF NOT EXISTS "inputSchema" JSONB;
ALTER TABLE "WorkflowDefinition" ADD COLUMN IF NOT EXISTS "outputSchema" JSONB;

-- 5. Skill -----------------------------------------------------
CREATE TABLE IF NOT EXISTS "Skill" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT NOT NULL DEFAULT 'general',
    "type" TEXT NOT NULL,
    "definition" JSONB NOT NULL,
    "inputSchema" JSONB,
    "outputSchema" JSONB,
    "config" JSONB,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "builtIn" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Skill_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "Skill_code_key" ON "Skill"("code");

-- 6. McpServer -------------------------------------------------
CREATE TABLE IF NOT EXISTS "McpServer" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "transport" TEXT NOT NULL,
    "config" JSONB NOT NULL,
    "tools" JSONB,
    "resources" JSONB,
    "prompts" JSONB,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'disconnected',
    "lastError" TEXT,
    "lastPingAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "McpServer_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "McpServer_code_key" ON "McpServer"("code");

-- 7. ApiKey ----------------------------------------------------
CREATE TABLE IF NOT EXISTS "ApiKey" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "hashedKey" TEXT NOT NULL,
    "scopes" JSONB NOT NULL,
    "workflowIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "domainCodes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "rateLimit" INTEGER NOT NULL DEFAULT 100,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "expiresAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ApiKey_hashedKey_key" ON "ApiKey"("hashedKey");

-- 8. ApiCallLog ------------------------------------------------
CREATE TABLE IF NOT EXISTS "ApiCallLog" (
    "id" TEXT NOT NULL,
    "apiKeyId" TEXT NOT NULL,
    "workflowId" TEXT,
    "endpoint" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "statusCode" INTEGER NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "requestSize" INTEGER,
    "responseSize" INTEGER,
    "errorMessage" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ApiCallLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ApiCallLog_apiKeyId_createdAt_idx" ON "ApiCallLog"("apiKeyId", "createdAt");
CREATE INDEX IF NOT EXISTS "ApiCallLog_workflowId_createdAt_idx" ON "ApiCallLog"("workflowId", "createdAt");

-- 9. ApiCallLog -> ApiKey 外键（条件添加，避免重复执行报错）
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'ApiCallLog_apiKeyId_fkey'
      AND table_name = 'ApiCallLog'
  ) THEN
    ALTER TABLE "ApiCallLog"
      ADD CONSTRAINT "ApiCallLog_apiKeyId_fkey"
      FOREIGN KEY ("apiKeyId") REFERENCES "ApiKey"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
