-- ============================================================
-- 移除 WorkflowDefinition.isPublished 漂移字段
-- 全仓所有发布判断都只看 status === 'published'，isPublished 没有任何执行链路读取，
-- 留着会让"数据看起来已发布"和"系统视为已发布"分叉，删掉收口到 status 单一来源。
-- ============================================================
ALTER TABLE "WorkflowDefinition" DROP COLUMN IF EXISTS "isPublished";
