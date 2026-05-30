#!/bin/bash
set -e

echo "Starting AgentForge Web (Next.js)..."
echo "======================================"

cd "$(dirname "$0")/../web"

if [ ! -d "node_modules" ]; then
  echo "Installing dependencies..."
  npm install
fi

# 始终重新生成 Prisma client，避免拉到新模型后客户端陈旧
# （旧版仅在 node_modules/.prisma 不存在时才生成，会导致 prisma.skill / mcpServer / apiKey 等
#  新模型在已有 checkout 上变成 undefined，触发 500）
echo "Generating Prisma client..."
npx prisma generate

# 如有未应用迁移，自动应用（fail-fast：迁移失败应该阻止启动，避免 schema 漂移在运行时炸出）
if [ -d "prisma/migrations" ]; then
  echo "Applying pending Prisma migrations..."
  npx prisma migrate deploy
fi

echo ""
echo "Starting Next.js dev server on http://localhost:3000"
echo ""
npm run dev
