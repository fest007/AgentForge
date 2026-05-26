# AgentForge 启动指南

## 前置要求

- Docker & Docker Compose
- Node.js 20+
- Python 3.11+
- 项目路径建议使用纯英文路径（Next.js Turbopack 对中文路径有兼容问题）

## 快速启动（首次）

按顺序在 **3 个终端** 中执行：

### 终端 1：启动基础设施 + 初始化数据库

```bash
# 启动 PostgreSQL 和 Redis
./scripts/start-infra.sh

# 初始化数据库表结构并导入 Demo 数据
./scripts/setup-db.sh
```

### 终端 2：启动 Agent 服务（FastAPI）

```bash
./scripts/start-agent.sh
```

服务启动后访问 http://localhost:8000/docs 可查看 API 文档。

### 终端 3：启动前端（Next.js）

```bash
./scripts/start-web.sh
```

服务启动后访问 http://localhost:3000 进入应用。

## 脚本说明

| 脚本 | 用途 |
|------|------|
| `scripts/start-infra.sh` | 启动 Docker 容器（PostgreSQL + Redis） |
| `scripts/setup-db.sh` | 运行数据库迁移 + 导入 3 个 Demo 垂类种子数据 |
| `scripts/start-web.sh` | 启动 Next.js 前端开发服务器（端口 3000） |
| `scripts/start-agent.sh` | 启动 FastAPI Agent 服务（端口 8000） |
| `scripts/stop-all.sh` | 停止所有 Docker 基础设施 |
| `scripts/setup.sh` | 一键完整初始化（包含以上所有步骤） |

## 日常开发启动

数据库已初始化后，每次开发只需：

```bash
# 终端 1 - 基础设施（如果 Docker 容器已停止）
./scripts/start-infra.sh

# 终端 2 - Agent 服务
./scripts/start-agent.sh

# 终端 3 - 前端
./scripts/start-web.sh
```

## 停止服务

```bash
# 停止 Docker 容器
./scripts/stop-all.sh

# 前端和 Agent 服务在各自终端 Ctrl+C 即可
```

## 环境变量

项目根目录的 `.env.example` 包含所有配置项。首次运行 `setup-db.sh` 时会自动复制为 `web/.env`。

如需接入真实 LLM，修改 `web/.env` 中的：

```
OPENAI_API_KEY=sk-your-real-key
OPENAI_BASE_URL=https://api.openai.com/v1
```

## 访问地址

| 服务 | 地址 | 说明 |
|------|------|------|
| 前台 | http://localhost:3000/app | Agent 应用中心 |
| 中台 | http://localhost:3000/console | 运营工作台 |
| 后台 | http://localhost:3000/admin | 配置管理中心 |
| Agent API | http://localhost:8000/docs | FastAPI 接口文档 |
| PostgreSQL | localhost:5432 | 用户: agentforge / 密码: agentforge123 |
| Redis | localhost:6379 | 无密码 |

## 常见问题

**Q: Next.js build 报 Turbopack 错误**
A: 这是 Turbopack 对中文路径的已知 bug。将项目移到纯英文路径下即可解决。`npm run dev` 开发模式通常不受影响。

**Q: Agent 服务连接数据库失败**
A: 确认 Docker 容器已启动（`docker compose ps`），且 `agent-service/.env` 中的 DATABASE_URL 正确。

**Q: 前端页面显示空白**
A: 确认已运行 `setup-db.sh` 导入种子数据，且 Prisma client 已生成（`npx prisma generate`）。
