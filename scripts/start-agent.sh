#!/bin/bash
set -e

echo "Starting AgentForge Agent Service (FastAPI)..."
echo "================================================"

cd "$(dirname "$0")/../agent-service"

if [ -d ".venv" ]; then
  source .venv/bin/activate
elif [ -d "venv" ]; then
  source venv/bin/activate
else
  echo "Creating Python virtual environment..."
  python3 -m venv .venv
  source .venv/bin/activate
fi

echo "Installing dependencies..."
pip install -e ".[dev]" -q

echo ""
echo "Starting FastAPI server on http://localhost:8000"
echo ""
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
