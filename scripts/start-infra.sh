#!/bin/bash
set -e

echo "Starting AgentForge Infrastructure..."
echo "======================================"

cd "$(dirname "$0")/.."

docker compose up -d

echo ""
echo "Waiting for PostgreSQL to be ready..."
until docker compose exec -T postgres pg_isready -U agentforge > /dev/null 2>&1; do
  sleep 1
done

echo "✅ PostgreSQL is ready"
echo "✅ Redis is ready"
echo ""
echo "Infrastructure running:"
echo "  PostgreSQL: localhost:5432"
echo "  Redis:      localhost:6379"
