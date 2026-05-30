#!/bin/bash
# LangSmith 可观测配置脚本
# 交互式设置 LANGSMITH_TRACING / API_KEY / PROJECT 等环境变量，
# 写入 web/.env 后 agent-service 启动即自动上报 trace。
#
# 用法：
#   ./scripts/setup-langsmith.sh              # 交互式配置
#   ./scripts/setup-langsmith.sh --disable    # 关闭 tracing
#   ./scripts/setup-langsmith.sh --status     # 仅查看当前状态
set -e

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$REPO_ROOT/web/.env"

# ─── 工具函数 ───

get_val() {
  python3 -c "
import re, sys
with open(sys.argv[1]) as f:
    for line in f:
        m = re.match(r'^' + sys.argv[2] + r'=(.*)$', line.strip())
        if m:
            print(m.group(1).strip('\"').strip(\"'\"))
            break
" "$ENV_FILE" "$1"
}

set_val() {
  python3 -c "
import re, sys
key, val = sys.argv[2], sys.argv[3]
with open(sys.argv[1]) as f: s = f.read()
pat = re.compile(r'^' + key + r'=.*$', re.MULTILINE)
replacement = key + '=\"' + val + '\"'
if pat.search(s):
    s = pat.sub(replacement, s, count=1)
else:
    if s and not s.endswith('\n'): s += '\n'
    s += replacement + '\n'
with open(sys.argv[1], 'w') as f: f.write(s)
" "$ENV_FILE" "$1" "$2"
}

# ─── 参数解析 ───

MODE="interactive"
for arg in "$@"; do
  case "$arg" in
    --disable)  MODE="disable" ;;
    --status)   MODE="status" ;;
    -h|--help)
      cat <<EOF
用法: setup-langsmith.sh [选项]

选项:
  (无)          交互式配置 LangSmith
  --disable     关闭 tracing（LANGSMITH_TRACING=false）
  --status      查看当前 LangSmith 配置状态
  -h, --help    显示帮助

LangSmith 用于 Agent 执行链路的可观测性：
  - ReAct / Workflow / Skill / Tool / RAG 全链路 trace
  - 在 LangSmith 控制台查看每次 Agent 运行的详细步骤
  - 支持采样率控制，高 QPS 时降低上报量
EOF
      exit 0
      ;;
    *) echo "❌ 未知参数：$arg（用 -h 查看帮助）" >&2; exit 1 ;;
  esac
done

[ -f "$ENV_FILE" ] || { echo "❌ 找不到 $ENV_FILE，先运行 scripts/setup-env.sh" >&2; exit 1; }

# ─── status 模式 ───

if [ "$MODE" = "status" ]; then
  tracing=$(get_val LANGSMITH_TRACING)
  api_key=$(get_val LANGSMITH_API_KEY)
  project=$(get_val LANGSMITH_PROJECT)
  endpoint=$(get_val LANGSMITH_ENDPOINT)
  workspace_id=$(get_val LANGSMITH_WORKSPACE_ID)
  rate=$(get_val LANGSMITH_SAMPLING_RATE)
  web_url=$(get_val LANGSMITH_WEB_URL)
  org_id=$(get_val LANGSMITH_ORG_ID)
  project_id=$(get_val LANGSMITH_PROJECT_ID)

  echo "LangSmith 配置状态："
  echo "─────────────────────────────────────"
  # 上报链路完整性检查
  if [ "$tracing" = "true" ] && [ -n "$api_key" ]; then
    echo "  上报状态: ✅ 已启用"
  elif [ "$tracing" = "true" ] && [ -z "$api_key" ]; then
    echo "  上报状态: ⚠️  已启用但缺少 API Key（不会上报）"
  else
    echo "  上报状态: ❌ 未启用"
  fi
  echo "  TRACING:  ${tracing:-未设置}"
  echo "  API_KEY:  $([ -n "$api_key" ] && echo "${api_key:0:8}..." || echo "未设置")"
  echo "  PROJECT:  ${project:-default}"
  echo "  ENDPOINT: ${endpoint:-https://api.smith.langchain.com}"
  if [ -n "$workspace_id" ]; then
    echo "  WORKSPACE: ${workspace_id}"
  else
    echo "  WORKSPACE: 未设置（单 workspace key 无需填写）"
  fi
  echo "  采样率:   ${rate:-1.0}"
  echo ""
  # 跳转按钮完整性检查
  echo "  Trace 跳转链接（后台「在 LangSmith 查看」按钮）："
  if [ -n "$org_id" ] && [ -n "$project_id" ]; then
    echo "  链接状态: ✅ 已配置"
  else
    echo "  链接状态: ⚠️  未完整配置（后台不显示跳转按钮，但 trace 仍照常采集）"
  fi
  echo "  WEB_URL:  ${web_url:-https://smith.langchain.com}"
  echo "  ORG_ID:   ${org_id:-未设置}"
  echo "  PROJECT_ID: ${project_id:-未设置}"
  echo "─────────────────────────────────────"
  exit 0
fi

# ─── disable 模式 ───

if [ "$MODE" = "disable" ]; then
  set_val LANGSMITH_TRACING "false"
  echo "✅ LangSmith tracing 已关闭（LANGSMITH_TRACING=false）"
  echo "   重新启用：./scripts/setup-langsmith.sh"
  exit 0
fi

# ─── 交互式配置 ───

echo "╔══════════════════════════════════════╗"
echo "║    LangSmith 可观测配置向导          ║"
echo "╚══════════════════════════════════════╝"
echo ""
echo "LangSmith 可以追踪 Agent 的完整执行链路（ReAct 循环、"
echo "工具调用、RAG 检索等），在 Web 控制台中可视化查看。"
echo ""

# 当前状态
current_tracing=$(get_val LANGSMITH_TRACING)
current_key=$(get_val LANGSMITH_API_KEY)
current_project=$(get_val LANGSMITH_PROJECT)

if [ "$current_tracing" = "true" ] && [ -n "$current_key" ]; then
  echo "当前状态: ✅ 已启用 (project: ${current_project:-default})"
  echo ""
  read -p "是否重新配置？(y/N) " -n 1 -r
  echo
  [[ ! $REPLY =~ ^[Yy]$ ]] && exit 0
fi

# API Key
echo ""
echo "▸ 步骤 1/3：LangSmith API Key"
echo "  获取地址: https://smith.langchain.com/settings → API Keys"
echo ""
if [ -n "$current_key" ]; then
  echo "  当前: ${current_key:0:8}..."
  read -p "  输入新的 API Key（留空保留当前）: " api_key
  [ -z "$api_key" ] && api_key="$current_key"
else
  read -p "  输入 API Key（必填）: " api_key
fi

if [ -z "$api_key" ]; then
  echo "❌ API Key 不能为空" >&2
  exit 1
fi

# Project
echo ""
echo "▸ 步骤 2/3：项目名称"
echo "  同名项目的 trace 会归类到一起，可在控制台切换查看"
echo ""
if [ -n "$current_project" ]; then
  echo "  当前: ${current_project}"
  read -p "  输入项目名称（留空保留当前）: " project
  [ -z "$project" ] && project="$current_project"
else
  read -p "  输入项目名称（默认 agentforge-dev）: " project
  [ -z "$project" ] && project="agentforge-dev"
fi

# Sampling rate
echo ""
echo "▸ 步骤 3/3：采样率"
echo "  1.0 = 全量上报（开发推荐）"
echo "  0.1 = 10% 采样（高 QPS 生产环境）"
echo ""
current_rate=$(get_val LANGSMITH_SAMPLING_RATE)
if [ -n "$current_rate" ]; then
  echo "  当前: ${current_rate}"
  read -p "  输入采样率 0.0-1.0（留空保留当前）: " rate
  [ -z "$rate" ] && rate="$current_rate"
else
  read -p "  输入采样率（默认 1.0）: " rate
  [ -z "$rate" ] && rate="1.0"
fi

# ─── 可选高级配置 ───
echo ""
echo "▸ 高级配置（可选，直接回车跳过）"
echo ""

# Workspace ID（多 workspace API key 场景）
current_workspace=$(get_val LANGSMITH_WORKSPACE_ID)
echo "  Workspace ID（多 workspace API key 必填，单 workspace 留空）"
if [ -n "$current_workspace" ]; then
  echo "  当前: ${current_workspace}"
  read -p "  输入 Workspace ID（留空保留当前）: " workspace_id
  [ -z "$workspace_id" ] && workspace_id="$current_workspace"
else
  read -p "  输入 Workspace ID（留空跳过）: " workspace_id
fi

# Trace 跳转链接配置
echo ""
echo "  ─── Trace 跳转链接（后台「在 LangSmith 查看」按钮）───"
echo "  以下三项任一为空，后台就不显示跳转按钮（trace 仍照常采集）。"
echo ""

current_web_url=$(get_val LANGSMITH_WEB_URL)
current_org_id=$(get_val LANGSMITH_ORG_ID)
current_project_id=$(get_val LANGSMITH_PROJECT_ID)

echo "  LangSmith Web 地址（SaaS 默认 https://smith.langchain.com）"
if [ -n "$current_web_url" ]; then
  echo "  当前: ${current_web_url}"
  read -p "  输入 Web URL（留空保留当前）: " web_url
  [ -z "$web_url" ] && web_url="$current_web_url"
else
  read -p "  输入 Web URL（留空使用默认）: " web_url
  [ -z "$web_url" ] && web_url="https://smith.langchain.com"
fi

echo ""
echo "  获取方式：打开 LangSmith 控制台 → 左侧 Projects → 点击项目"
echo "  URL 格式为 .../o/{ORG_ID}/projects/p/{PROJECT_ID}/..."
echo ""
if [ -n "$current_org_id" ]; then
  echo "  当前 ORG_ID: ${current_org_id}"
  read -p "  输入 ORG_ID（留空保留当前）: " org_id
  [ -z "$org_id" ] && org_id="$current_org_id"
else
  read -p "  输入 ORG_ID（留空跳过）: " org_id
fi

if [ -n "$current_project_id" ]; then
  echo "  当前 PROJECT_ID: ${current_project_id}"
  read -p "  输入 PROJECT_ID（留空保留当前）: " project_id
  [ -z "$project_id" ] && project_id="$current_project_id"
else
  read -p "  输入 PROJECT_ID（留空跳过）: " project_id
fi

# 写入必填项
set_val LANGSMITH_TRACING "true"
set_val LANGSMITH_API_KEY "$api_key"
set_val LANGSMITH_PROJECT "$project"
set_val LANGSMITH_SAMPLING_RATE "$rate"

# 写入可选项（有值才写，避免覆盖用户在 .env 里手动配的值）
if [ -n "$workspace_id" ]; then
  set_val LANGSMITH_WORKSPACE_ID "$workspace_id"
fi
if [ -n "$web_url" ]; then
  set_val LANGSMITH_WEB_URL "$web_url"
fi
if [ -n "$org_id" ]; then
  set_val LANGSMITH_ORG_ID "$org_id"
fi
if [ -n "$project_id" ]; then
  set_val LANGSMITH_PROJECT_ID "$project_id"
fi

echo ""
echo "╔══════════════════════════════════════╗"
echo "║  ✅ LangSmith 配置完成！              ║"
echo "╚══════════════════════════════════════╝"
echo ""
echo "  上报链路："
echo "    TRACING:   true"
echo "    API_KEY:   ${api_key:0:8}..."
echo "    PROJECT:   ${project}"
echo "    ENDPOINT:  $(get_val LANGSMITH_ENDPOINT || echo 'https://api.smith.langchain.com')"
if [ -n "$workspace_id" ]; then
  echo "    WORKSPACE: ${workspace_id}"
fi
echo "    采样率:    ${rate}"
echo ""
echo "  Trace 跳转链接（后台按钮）："
if [ -n "$org_id" ] && [ -n "$project_id" ]; then
  echo "    ✅ 已配置 → ${web_url}/o/${org_id}/projects/p/${project_id}/r/{runId}"
else
  echo "    ⚠️  未完整配置（后台不显示跳转按钮，但 trace 仍照常采集）"
fi
echo ""
echo "  控制台:   ${web_url:-https://smith.langchain.com}"
echo ""
echo "  重启 agent-service 后生效："
echo "    ./scripts/start-agent.sh"
echo ""
echo "  关闭 tracing："
echo "    ./scripts/setup-langsmith.sh --disable"
echo ""
