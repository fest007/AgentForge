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

项目根目录的 `.env.example` 包含所有配置项。`setup-db.sh` 会先调
`scripts/setup-env.sh` 完成 bootstrap：
- 不存在 `web/.env` → 从 `.env.example` 复制
- 已存在但缺少新变量 → 从 `.env.example` 追加（迁移老仓库用）
- `ADMIN_SESSION_SECRET` 仍是占位 → 自动 `openssl` 生成 64 字符 hex
- `ADMIN_PASSWORD` 仍是占位 → 仅警告，要求人手改成强密码

启动 web 前务必至少改完这两类：

```
# LLM（按需）
OPENAI_API_KEY=sk-your-real-key
OPENAI_BASE_URL=https://api.openai.com/v1

# 管理后台鉴权（必填；占位会被 admin-auth 主动拒绝，登录返回 500）
ADMIN_PASSWORD=<你自己的强密码>
# ADMIN_SESSION_SECRET 通常由 setup-env.sh 生成；手填则需 openssl rand -hex 32
```

### 升级老环境（已经在跑、`/api/admin/auth/login` 返回 500）

最常见原因是 `web/.env` 早于鉴权改动，没有这两个变量。一行命令即可补齐：

```bash
./scripts/setup-env.sh
```

它只会幂等地追加缺失变量并自动生成 session secret，不会动你已有的 OPENAI / DB 配置。
完成后再编辑 `web/.env` 把 `ADMIN_PASSWORD` 改成自己的强密码，重启 `start-web.sh` 即可。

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
