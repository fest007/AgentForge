#!/bin/bash
set -e

echo "Starting AgentForge Web (Next.js)..."
echo "======================================"

cd "$(dirname "$0")/../web"

if [ ! -d "node_modules" ]; then
  echo "Installing dependencies..."
  npm install
fi

if [ ! -d "node_modules/.prisma" ]; then
  echo "Generating Prisma client..."
  npx prisma generate
fi

echo ""
echo "Starting Next.js dev server on http://localhost:3000"
echo ""
npm run dev
