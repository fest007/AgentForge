#!/bin/bash
set -e

echo "AgentForge Database Setup"
echo "========================="

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# Bootstrap web/.env：首次跑会一并生成 ADMIN_PASSWORD（占位才生成，幂等）
bash "$SCRIPT_DIR/setup-env.sh" --gen-password

cd "$SCRIPT_DIR/../web"

if [ ! -d "node_modules" ]; then
  echo "Installing dependencies first..."
  npm install
fi

echo ""
echo "Running Prisma migrations..."
# migrate deploy 应用 prisma/migrations 下所有已落仓的迁移；和 start-web.sh 行为一致，
# fresh setup 不再用 migrate dev --name init 创"新"迁移（仓库里已经有 3 个迁移了）
npx prisma migrate deploy

echo ""
echo "Generating Prisma client..."
npx prisma generate

echo ""
echo "Seeding demo data (3 domains, tools, prompts)..."
npx tsx prisma/seed.ts

echo ""
echo "✅ Database setup complete!"
echo "   - 3 domains: travel, customer-service, data-analysis"
echo "   - 8 tools with mock responses"
echo "   - 3 system prompts"
echo "   - 1 sample workflow"
