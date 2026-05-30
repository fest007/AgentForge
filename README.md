# AgentForge

可视化 AI Agent 构建平台 — 把 LLM、工具、知识库、MCP 服务器、技能(Skill) 编成可发布的工作流，对外通过签名 API Key 调用。

## 架构概览

```
┌────────────────────────────────────────────────────────────┐
│                    Web (Next.js 16)                         │
│   Admin (受 Proxy 鉴权) / Workflow Editor / Front Chat UI   │
├────────────────────────────────────────────────────────────┤
│                   Agent Service (FastAPI)                   │
│  ┌──────────┬─────────────┬────────────┬─────────────────┐  │
│  │ ReAct    │  Workflow   │ Skill      │ MCP / Tool      │  │
│  │ Runtime  │  Engine     │ Executor   │ Executor        │  │
│  └──────────┴─────────────┴────────────┴─────────────────┘  │
│                  ↓ External API (/v1/*)                     │
│            Bearer + 滑动窗口限流 + ApiCallLog               │
├────────────┬───────────┬──────────────┬─────────────────────┤
│ PostgreSQL │   Redis   │ Chroma       │ MCP Servers (stdio  │
│ (pgvector) │ (限流/    │ / Qdrant     │  / sse / streamable │
│            │  会话)    │ (RAG 向量库) │  -http)             │
└────────────┴───────────┴──────────────┴─────────────────────┘
```

## 核心功能

### 工作流与 Agent
- **可视化工作流编排** — React Flow 拖拽式画布，节点支持 Agent / RAG / Tool / Skill / MCP / Output / Condition / Approval
- **ReAct Agent 运行时** — LangGraph 驱动的自主推理循环，工具调用、知识检索、短期记忆（PostgresSaver checkpointer）
- **Workflow / ReAct 双模** — 有 workflow 定义按 DAG 拓扑执行，无 workflow 自动落到 ReAct 自主模式

### 技能与扩展
- **Skill 系统** — 三种类型：`prompt`（提示词模板）/ `chain`（多步链）/ `workflow`（嵌套调用其他工作流，真实执行非引用）
- **MCP 服务器集成** — 支持 stdio / SSE / streamable-http 三种传输；自动发现 tools / resources / prompts
- **业务工具** — HTTP API / function / database / mock 四种类型，管理后台在线测试

### 知识库与 RAG
- **多策略 RAG** — `traditional`（混合检索）/ `graph_rag`（图谱）/ `light_rag`（轻量实体）/ `topo`（拓扑感知）
- **向量后端可换** — pgvector / Chroma / Qdrant
- **完整入库链路** — 文档解析（PDF/Word/Markdown）→ 分块 → Embedding → 向量入库 → 检索 + Rerank

### 对外能力
- **外部 API（/v1）** — 已发布、`apiEnabled=true` 的 workflow 通过 Bearer Token 调用，支持同步与 SSE 流式两种端点
- **API Key 管理** — 明文仅创建/轮换时返回一次（SHA-256 存哈希），按 scope / workflowId / domainCode 限权
- **双层滑动窗口限流** — Redis ZSET 实现，单 Key + 全局两道阈值，member 加随机后缀避免同毫秒并发覆盖
- **完整调用日志** — `ApiCallLog` 记录端点、状态码、耗时、IP、错误信息

### 管理后台与运维
- **管理后台鉴权** — Next.js 16 Proxy 全局拦截 `/admin/*` 与 `/api/admin/*`；HMAC-SHA256 签名 cookie，HttpOnly + SameSite=Lax，单密码模式
- **占位密钥拒绝** — `admin-auth.ts` 维护历史/当前占位黑名单，即便 `cp .env.example` 也无法用占位登录
- **提示词版本化** — Prompt 模板 + 版本历史，支持变量注入
- **多供应商 LLM** — OpenAI 兼容协议，可配置多个供应商
- **运行日志** — `AgentRun` + `WorkflowNodeRun` + `AgentToolCall` 完整记录单次执行的轨迹

## 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | Next.js 16 (App Router + Proxy)、React 19、TypeScript、Tailwind CSS、shadcn/ui、React Flow |
| 后端 | FastAPI、LangGraph、LangChain、SQLAlchemy (async)、httpx |
| 数据 | PostgreSQL (pgvector)、Redis、Chroma / Qdrant |
| 协议 | Model Context Protocol (MCP)、Server-Sent Events (SSE) |
| 工具链 | Prisma ORM、Docker Compose、uv / pip-installable agent-service |

## 快速开始

### 前置要求
- Node.js >= 20
- Python >= 3.11
- Docker & Docker Compose
- `openssl`（一般系统自带，setup-env.sh 用它生成 session secret）

### 1. 克隆并一键 setup

```bash
git clone https://github.com/fest007/AgentForge.git
cd AgentForge

# 一键脚本：起 docker + 配 .env（自动生成 ADMIN_SESSION_SECRET 和 ADMIN_PASSWORD）+ 装依赖 + 跑迁移 + 灌种子
./scripts/setup.sh
```

`setup.sh` 内部会调 `scripts/setup-env.sh --gen-password`，**首次运行会在终端打印一次随机 ADMIN_PASSWORD，请立即保存。** 丢了直接看 `web/.env`，或重跑 `./scripts/setup-env.sh --gen-password` 重新生成。

### 2. 填 OpenAI Key

打开 `web/.env`，把 `OPENAI_API_KEY` 改成你的真实 Key（其它变量已自动配好）。

### 3. 日常启动（3 个终端）

```bash
./scripts/start-infra.sh    # PostgreSQL + Redis（容器已起则跳过）
./scripts/start-agent.sh    # FastAPI Agent Service @ :8000
./scripts/start-web.sh      # Next.js Web @ :3000
```

访问：
- 前台对话：http://localhost:3000/app
- 管理后台：http://localhost:3000/admin（首次访问会跳登录）
- Agent API 文档：http://localhost:8000/docs
- 外部 API 接入文档：http://localhost:3000/admin/api-docs

### 4. 升级老环境（已经在跑、`/api/admin/auth/login` 返回 500）

```bash
./scripts/setup-env.sh --gen-password   # 幂等补缺失变量 + 生成密码
./scripts/stop-all.sh && ./scripts/start-agent.sh && ./scripts/start-web.sh
```

### 5. 关停

```bash
./scripts/stop-all.sh    # 清 :3000 / :8000 端口 + docker compose down
```

### 6. 配置 LangSmith 可观测（可选）

Agent Service 的 ReAct / Workflow / Skill / Tool / RAG 全链路支持 LangSmith trace。留空或 `LANGSMITH_TRACING=false` 可彻底关闭，业务逻辑不受影响。

```bash
# 交互式配置（引导输入 API Key、项目名、采样率、跳转链接）
./scripts/setup-langsmith.sh

# 查看当前状态
./scripts/setup-langsmith.sh --status

# 关闭
./scripts/setup-langsmith.sh --disable

# 配置后重启 agent-service 生效
./scripts/start-agent.sh
```

配置完成后，`start-agent.sh` 启动时会显示 LangSmith 状态和控制台地址。后台管理的「运行日志」页面可直接跳转到 LangSmith 查看完整执行链路。

自托管 LangSmith 用户只需把 `LANGSMITH_WEB_URL` 改成你的域名，脚本和后台跳转链接会自动跟随。

## 项目结构

```
AgentForge/
├── web/                                     # Next.js 16 前端 + BFF
│   ├── src/proxy.ts                         # 全局鉴权 Proxy（取代 middleware）
│   ├── src/lib/admin-auth.ts                # HMAC session + 占位密钥拒绝
│   ├── src/app/(admin)/admin/               # 管理后台
│   │   ├── login/                           # 登录页
│   │   ├── domains / prompts / tools/       # 业务配置
│   │   ├── workflows/                       # 工作流编辑器
│   │   ├── skills / mcp-servers/            # 技能 / MCP 注册
│   │   ├── knowledge-bases/                 # 知识库 + 多策略 RAG
│   │   ├── api-keys / api-docs/             # 外部 API Key 与文档
│   │   ├── llm-providers / agent-runs/      # 供应商 / 运行日志
│   │   └── approvals/                       # 审批任务
│   ├── src/app/(front)/app/[domainCode]/    # 前台对话页（SSE 流式）
│   ├── src/app/api/admin/                   # 管理 API（被 Proxy 保护）
│   ├── src/app/api/admin/auth/              # login / logout 端点
│   ├── src/modules/workflow-builder/        # 画布、节点、属性面板
│   ├── src/modules/knowledge-center/        # 文档/分块/检索 UI
│   └── prisma/                              # schema + migrations
├── agent-service/                           # FastAPI Agent 运行时
│   └── app/
│       ├── api/                             # agent_run / external / skill / mcp / knowledge
│       ├── core/                            # ReAct Agent / Runtime / GraphBuilder
│       ├── nodes/                           # agent / rag / tool / skill / mcp_tool / output
│       ├── skills/                          # SkillExecutor + Registry
│       ├── mcp/                             # MCP 客户端
│       ├── rag/                             # 解析/分块/向量库/策略/检索/Rerank
│       └── tools/                           # 业务工具注册与执行
├── scripts/                                 # setup / start / stop 脚本
└── docker-compose.yml
```

## 环境变量

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `DATABASE_URL` | PostgreSQL 连接串（**Prisma / Web 专用**，`postgresql://` 前缀） | `postgresql://agentforge:agentforge123@localhost:5432/agentforge` |
| `AGENT_DATABASE_URL` | PostgreSQL 连接串（**Agent Service / SQLAlchemy 专用**，`postgresql+asyncpg://` 前缀）。两者指向同一实例但驱动前缀不同，只改一个会导致 Web 或 Agent Service 连错库 | `postgresql+asyncpg://agentforge:agentforge123@localhost:5432/agentforge` |
| `REDIS_URL` | Redis 连接串 | `redis://localhost:6379` |
| `AGENT_SERVICE_URL` | Agent Service 地址 | `http://localhost:8000` |
| `OPENAI_API_KEY` | LLM API Key | - |
| `OPENAI_BASE_URL` | LLM 兼容 API 地址 | `https://api.openai.com/v1` |
| `OPENAI_MODEL` | 默认模型 | `gpt-4o-mini` |
| `EMBEDDING_MODEL` | Embedding 模型 | `text-embedding-3-small` |
| `ADMIN_PASSWORD` | 管理后台密码（占位会被拒绝） | setup-env.sh 自动生成 |
| `ADMIN_SESSION_SECRET` | Session HMAC 密钥（≥32 字符） | setup-env.sh 自动生成 |
| `NEXT_PUBLIC_AGENT_API_BASE_URL` | API 文档展示的 base URL，覆盖默认 `:8000` 推断 | - |
| `LANGSMITH_TRACING` | LangSmith 可观测开关，需 `true` 才上报 | `false` |
| `LANGSMITH_API_KEY` | LangSmith API Key | - |
| `LANGSMITH_PROJECT` | LangSmith 项目名 | `agentforge-dev` |
| `LANGSMITH_WORKSPACE_ID` | 多 workspace key 必填，单 workspace 留空 | - |
| `LANGSMITH_SAMPLING_RATE` | 采样率 `0.0-1.0`，高 QPS 可降到 `0.1` 控制成本 | `1.0` |
| `LANGSMITH_WEB_URL` / `LANGSMITH_ORG_ID` / `LANGSMITH_PROJECT_ID` | 后台「在 LangSmith 查看」跳转 URL 拼接所需 | - |

## 脚本一览

| 脚本 | 用途 |
|------|------|
| `scripts/setup.sh` | 一键完整初始化（docker + env + 依赖 + 迁移 + 种子） |
| `scripts/setup-env.sh [--gen-password]` | 幂等准备 `web/.env`；带 flag 时自动生成强密码 |
| `scripts/setup-db.sh` | 单跑数据库迁移 + 种子 |
| `scripts/setup-langsmith.sh [--status\|--disable]` | 交互式配置 LangSmith 可观测（API Key / 项目 / 采样率 / 跳转链接） |
| `scripts/start-infra.sh` | 启动 PostgreSQL + Redis 容器 |
| `scripts/start-agent.sh` | 启动 FastAPI Agent Service（:8000），启动时显示 LangSmith 状态 |
| `scripts/start-web.sh` | 启动 Next.js Web（:3000），`migrate deploy` 失败 fail-fast |
| `scripts/stop-all.sh` | 优雅终止 :3000 / :8000，再 `docker compose down` |

## License

MIT

