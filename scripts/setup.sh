#!/bin/bash
set -e

echo "🚀 AgentForge Development Setup"
echo "================================"

# Check prerequisites
command -v docker >/dev/null 2>&1 || { echo "Docker is required. Please install Docker."; exit 1; }
command -v node >/dev/null 2>&1 || { echo "Node.js is required. Please install Node.js 20+."; exit 1; }
command -v python3 >/dev/null 2>&1 || { echo "Python 3.11+ is required. Please install Python."; exit 1; }

cd "$(dirname "$0")/.."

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
cp ../.env.example .env 2>/dev/null || true
npm install
npx prisma generate
npx prisma migrate dev --name init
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
