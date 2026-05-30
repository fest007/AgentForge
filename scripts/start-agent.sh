#!/bin/bash
set -e

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$REPO_ROOT/web/.env"

echo "Starting AgentForge Agent Service (FastAPI)..."
echo "================================================"

# ─── 显示 LangSmith 状态 ───
if [ -f "$ENV_FILE" ]; then
  _ls_info=$(python3 -c "
import re, sys
vals = {}
with open(sys.argv[1]) as f:
    for line in f:
        m = re.match(r'^(LANGSMITH_TRACING|LANGSMITH_API_KEY|LANGSMITH_PROJECT|LANGSMITH_WORKSPACE_ID|LANGSMITH_WEB_URL)=(.*)$', line.strip())
        if m: vals[m.group(1)] = m.group(2).strip('\"').strip(\"'\")
tracing = vals.get('LANGSMITH_TRACING', '')
key = vals.get('LANGSMITH_API_KEY', '')
project = vals.get('LANGSMITH_PROJECT', 'default')
workspace = vals.get('LANGSMITH_WORKSPACE_ID', '')
web_url = vals.get('LANGSMITH_WEB_URL', '') or 'https://smith.langchain.com'
if tracing == 'true' and key and not workspace:
    print(f'ON|{project}|{web_url}')
elif tracing == 'true' and key and workspace:
    print(f'ON_WS|{project}|{workspace}|{web_url}')
elif tracing == 'true':
    print('NO_KEY|')
else:
    print('OFF|')
" "$ENV_FILE")
  _ls_status="${_ls_info%%|*}"
  _ls_rest="${_ls_info#*|}"
  _ls_project="${_ls_rest%%|*}"
  if [ "$_ls_status" = "ON" ]; then
    _ls_web_url="${_ls_rest#*|}"
    echo "LangSmith:  ✅ 已启用 (project: ${_ls_project})"
    echo "            控制台: ${_ls_web_url}"
    echo "            ⚠️  若使用多 workspace API Key，需设置 LANGSMITH_WORKSPACE_ID 否则会 401"
  elif [ "$_ls_status" = "ON_WS" ]; then
    _ls_ws="${_ls_rest#*|}"
    _ls_web_url="${_ls_ws#*|}"
    _ls_ws_id="${_ls_ws%%|*}"
    echo "LangSmith:  ✅ 已启用 (project: ${_ls_project}, workspace: ${_ls_ws_id})"
    echo "            控制台: ${_ls_web_url}"
  elif [ "$_ls_status" = "NO_KEY" ]; then
    echo "LangSmith:  ⚠️  已启用但缺少 API Key（不会上报）"
    echo "            配置: ./scripts/setup-langsmith.sh"
  else
    echo "LangSmith:  ❌ 未启用（配置: ./scripts/setup-langsmith.sh）"
  fi
else
  echo "LangSmith:  ⚠️  web/.env 不存在（先运行 scripts/setup-env.sh）"
fi
echo "------------------------------------------------"

cd "$REPO_ROOT/agent-service"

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
