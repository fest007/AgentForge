#!/bin/bash
set -e

echo "🚀 AgentForge Development Setup"
echo "================================"

# Check prerequisites
command -v docker >/dev/null 2>&1 || { echo "Docker is required. Please install Docker."; exit 1; }
command -v node >/dev/null 2>&1 || { echo "Node.js is required. Please install Node.js 20+."; exit 1; }
command -v python3 >/dev/null 2>&1 || { echo "Python 3.11+ is required. Please install Python."; exit 1; }

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/.."

# Bootstrap web/.env：首次 setup 直接生成 ADMIN_PASSWORD（脚本只在占位时生成，幂等安全）
bash "$SCRIPT_DIR/setup-env.sh" --gen-password

# Start infrastructure
echo ""
echo "Starting PostgreSQL and Redis..."
docker compose up -d

# Wait for PostgreSQL
echo "Waiting for PostgreSQL to be ready..."
sleep 3

# Setup web (Next.js)
echo ""
echo "Setting up Next.js frontend..."
cd web
npm install
npx prisma generate
# 与 setup-db.sh / start-web.sh 一致：用 migrate deploy 应用仓库里已有的迁移
npx prisma migrate deploy
npx tsx prisma/seed.ts
cd ..

# Setup agent-service (Python)
echo ""
echo "Setting up FastAPI agent service..."
cd agent-service
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
cd ..

echo ""
echo "✅ Setup complete!"
echo ""
echo "To start development:"
echo "  Terminal 1: cd web && npm run dev"
echo "  Terminal 2: cd agent-service && source .venv/bin/activate && uvicorn app.main:app --reload --port 8000"
echo ""
echo "Open http://localhost:3000 in your browser"
