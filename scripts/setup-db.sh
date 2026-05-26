#!/bin/bash
set -e

echo "AgentForge Database Setup"
echo "========================="

cd "$(dirname "$0")/../web"

if [ ! -d "node_modules" ]; then
  echo "Installing dependencies first..."
  npm install
fi

echo ""
echo "Running Prisma migrations..."
npx prisma migrate dev --name init

echo ""
echo "Seeding demo data (3 domains, tools, prompts)..."
npx tsx prisma/seed.ts

echo ""
echo "✅ Database setup complete!"
echo "   - 3 domains: travel, customer-service, data-analysis"
echo "   - 8 tools with mock responses"
echo "   - 3 system prompts"
echo "   - 1 sample workflow"
