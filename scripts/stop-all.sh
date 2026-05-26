#!/bin/bash

echo "Stopping AgentForge services..."

cd "$(dirname "$0")/.."

docker compose down

echo "✅ All infrastructure stopped"
