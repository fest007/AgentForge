#!/bin/bash
# 停止 AgentForge 所有本地服务：
#   1. 8000（agent-service / uvicorn）
#   2. 3000（web / next dev）
#   3. Docker 基础设施（postgres / redis）
#
# 端口清理逻辑：先 SIGTERM 给 2 秒优雅退出，仍占着再 SIGKILL。
# 只杀监听该端口的 LISTEN 进程，不会误伤客户端连接。

set -u

stop_port() {
  local port="$1"
  local label="$2"
  local pids
  pids=$(lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null || true)
  if [ -z "$pids" ]; then
    echo "  · $label (:$port) 未在运行"
    return
  fi
  echo "  · 停止 $label (:$port) PID=$pids"
  # shellcheck disable=SC2086
  kill $pids 2>/dev/null || true
  # 最多等 2 秒优雅退出
  for _ in 1 2 3 4; do
    sleep 0.5
    pids=$(lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null || true)
    [ -z "$pids" ] && break
  done
  if [ -n "$pids" ]; then
    echo "    强制 kill -9 $pids"
    # shellcheck disable=SC2086
    kill -9 $pids 2>/dev/null || true
  fi
}

echo "Stopping AgentForge services..."

cd "$(dirname "$0")/.."

echo "→ 检查端口占用"
stop_port 8000 "agent-service"
stop_port 3000 "web (next dev)"

echo "→ 关闭 Docker 基础设施"
docker compose down

echo "✅ All services stopped"
