# AgentForge

可视化 AI Agent 构建平台，支持工作流编排、工具管理、知识库、提示词管理等全链路 Agent 开发能力。

## 架构概览

```
┌─────────────────────────────────────────────────┐
│                  Web (Next.js 16)                │
│  Admin Dashboard / Workflow Editor / Chat UI     │
├─────────────────────────────────────────────────┤
│              Agent Service (FastAPI)             │
│  LangGraph Runtime / ReAct Agent / Tool Executor│
├──────────────┬──────────────┬───────────────────┤
│  PostgreSQL  │    Redis     │   pgvector (RAG)  │
└──────────────┴──────────────┴───────────────────┘
```

## 核心功能

- **可视化工作流编排** — 基于 React Flow 的拖拽式 Agent 工作流设计器
- **ReAct Agent 运行时** — 基于 LangGraph 的自主推理与工具调用循环
- **工具管理** — 支持 HTTP API / 函数 / 数据库查询 / Mock 四种工具类型，在线测试执行
- **UI 工具** — 追问澄清、确认弹窗等前端交互组件
- **知识库 (RAG)** — 基于 pgvector 的文档向量检索
- **提示词管理** — 版本化提示词模板，支持变量注入
- **LLM 多供应商** — 支持 OpenAI 兼容接口，可配置多个模型供应商
- **运行日志** — 完整记录 Agent 执行过程，含工具调用链和 UI 组件输出

## 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | Next.js 16, React 19, TypeScript, Tailwind CSS, shadcn/ui, React Flow |
| 后端 | FastAPI, LangGraph, LangChain, SQLAlchemy (async) |
| 数据 | PostgreSQL (pgvector), Redis |
| 工具 | Prisma ORM, Docker Compose |

## 快速开始

### 前置要求

- Node.js >= 18
- Python >= 3.11
- Docker & Docker Compose
- pnpm (推荐) 或 npm

### 1. 克隆仓库

```bash
git clone https://github.com/your-username/AgentForge.git
cd AgentForge
```

### 2. 启动基础设施

```bash
docker compose up -d
```

这会启动 PostgreSQL (pgvector) 和 Redis。

### 3. 配置环境变量

```bash
cp .env.example web/.env
```

编辑 `web/.env`，填入你的 OpenAI API Key：

```env
OPENAI_API_KEY="sk-your-real-key"
OPENAI_BASE_URL="https://api.openai.com/v1"
```

### 4. 启动 Web 服务

```bash
cd web
pnpm install
npx prisma generate
npx prisma migrate deploy
npx tsx prisma/seed.ts
pnpm dev
```

访问 http://localhost:3000

### 5. 启动 Agent Service

```bash
cd agent-service
python -m venv .venv
source .venv/bin/activate
pip install -e .
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

## 项目结构

```
AgentForge/
├── web/                          # Next.js 前端 + BFF
│   ├── src/app/(admin)/admin/    # 管理后台页面
│   │   ├── tools/                # 业务工具管理
│   │   ├── workflows/            # 工作流编辑器
│   │   ├── domains/              # 业务域管理
│   │   ├── prompts/              # 提示词管理
│   │   ├── knowledge-bases/      # 知识库管理
│   │   ├── llm-providers/        # LLM 供应商配置
│   │   └── agent-runs/           # 运行日志
│   ├── src/app/api/              # API Routes (BFF)
│   ├── src/modules/              # 业务模块
│   │   └── workflow-builder/     # 工作流编辑器组件
│   └── prisma/                   # 数据模型 & 迁移
├── agent-service/                # Python Agent 运行时
│   └── app/
│       ├── api/                  # FastAPI 路由
│       ├── core/                 # ReAct Agent, Runtime
│       ├── nodes/                # LangGraph 节点
│       ├── tools/                # 工具注册与执行器
│       ├── rag/                  # RAG 检索
│       └── guardrails/           # 安全护栏
├── docs/                         # 设计文档
├── scripts/                      # 启动/部署脚本
└── docker-compose.yml            # 基础设施编排
```

## 工具系统

### 内置工具

| 工具 | 类型 | 说明 |
|------|------|------|
| 网页搜索 | function | 博查搜索 API（需配置 Key） |
| 天气查询 | http_api | wttr.in 免费 API |
| 网页抓取 | function | Jina Reader |
| 文本翻译 | function | MyMemory API |
| 数学计算 | function | 安全表达式求值 |
| 时间工具 | function | 时区转换/日期计算 |
| JSON 解析 | function | 路径提取 |
| 文档摘要 | function | 中文分句摘要 |

### 自定义工具

在管理后台「业务工具」页面可以创建自定义工具，支持：
- 配置 HTTP API 端点和参数
- 配置 API Key（详情页有"申请 Key"快捷跳转）
- 在线测试执行
- JSON Schema 定义输入输出

## 环境变量说明

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `DATABASE_URL` | PostgreSQL 连接串 | `postgresql://agentforge:agentforge123@localhost:5432/agentforge` |
| `REDIS_URL` | Redis 连接串 | `redis://localhost:6379` |
| `AGENT_SERVICE_URL` | Agent Service 地址 | `http://localhost:8000` |
| `OPENAI_API_KEY` | OpenAI API Key | - |
| `OPENAI_BASE_URL` | OpenAI 兼容 API 地址 | `https://api.openai.com/v1` |
| `OPENAI_MODEL` | 默认模型 | `gpt-4o-mini` |

## License

MIT
