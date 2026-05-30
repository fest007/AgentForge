# AgentForge 架构文档

## 项目概述

AgentForge 是一个 AI Agent 编排平台，由两个服务组成：
- **web**（Next.js）— 前端界面 + BFF API 层
- **agent-service**（Python FastAPI）— Agent 执行引擎

平台支持两种运行模式：
- **ReAct 模式**：Agent 自主进行"思考→工具调用→观察"循环，适合通用对话场景
- **自定义编排模式**：通过可视化画布拖拽节点、连线，定义固定执行流程（DAG）

## 整体架构

```
┌─────────────────────────────────────────────────────────────┐
│                        用户浏览器                             │
├─────────────┬──────────────────┬────────────────────────────┤
│  前台对话    │   调试控制台      │       后台管理              │
│  /app/*     │   /console/*     │       /admin/*             │
└──────┬──────┴────────┬─────────┴──────────────┬─────────────┘
       │               │                        │
       ▼               ▼                        ▼
┌─────────────────────────────────────────────────────────────┐
│              Next.js BFF (web, port 3000)                    │
│  /api/agent/run/stream  ──代理转发──▶  Agent Service         │
│  /api/admin/*           ──直连──▶  PostgreSQL (Prisma)       │
└─────────────────────────────────┬───────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────┐
│           Agent Service (Python, port 8000)                  │
│                                                             │
│  AgentRuntime                                               │
│    ├── ReactAgent (ReAct 循环)                               │
│    └── GraphBuilder (Workflow DAG 执行)                       │
│                                                             │
│  依赖: LangChain, LangGraph, pgvector, SQLAlchemy           │
└─────────────────────────────────┬───────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────┐
│                    PostgreSQL + pgvector                     │
│  Domain, Agent, Prompt, Tool, KnowledgeBase,                │
│  WorkflowDefinition, AgentRun, ApprovalTask ...             │
└─────────────────────────────────────────────────────────────┘
```

## 技术栈

| 层级 | 技术 |
|------|------|
| 前端框架 | Next.js 16 (App Router) + React 19 |
| 语言 | TypeScript (web) / Python 3.11 (agent-service) |
| 样式 | Tailwind CSS 4 + shadcn/ui |
| 状态管理 | Zustand 5 |
| 数据库 | PostgreSQL + Prisma ORM (web) / SQLAlchemy (agent) |
| 向量检索 | pgvector |
| LLM 框架 | LangChain + LangGraph |
| 工作流画布 | @xyflow/react (ReactFlow) 12 |
| 表单校验 | Zod + react-hook-form |
| E2E 测试 | Playwright |
| 代码编辑器 | Monaco Editor |
| 图表 | Recharts |

---

## Web 端（Next.js）

### 目录结构

```
web/src/
├── app/                        # Next.js App Router
│   ├── (admin)/admin/          # 后台管理页面
│   │   ├── page.tsx            # 仪表盘首页
│   │   ├── workflows/          # 工作流管理
│   │   │   ├── page.tsx        # 列表（批量删除、创建、发布）
│   │   │   └── [id]/
│   │   │       ├── page.tsx    # 编辑器（画布 or ReAct 配置）
│   │   │       └── react-config.tsx  # ReAct 模式配置面板
│   │   ├── domains/            # 垂类管理
│   │   ├── tools/              # 工具管理
│   │   ├── prompts/            # Prompt 管理
│   │   ├── knowledge-bases/    # 知识库管理
│   │   ├── llm-providers/      # LLM 服务商配置
│   │   ├── agent-runs/         # 执行记录（列表 + 详情）
│   │   └── approvals/          # 审批任务
│   ├── (console)/console/      # 调试控制台（执行记录仪表盘）
│   ├── (front)/app/            # 前台对话界面
│   │   ├── page.tsx            # 垂类选择
│   │   └── [domainCode]/page.tsx  # 对话主页面
│   └── api/                    # API 路由（见下方）
├── components/                 # 通用组件
│   ├── chat/                   # 对话相关（Markdown 渲染、澄清交互块）
│   ├── layout/                 # 布局（Header、Sidebar）
│   ├── renderers/              # 动态渲染器（表单、结果、结构化输出）
│   ├── trace/                  # 执行轨迹（时间线、工具调用面板）
│   └── ui/                     # shadcn/ui 基础组件（20+）
├── hooks/
│   └── use-agent-stream.ts     # Agent 流式对话 Hook（SSE 解析 + store 驱动）
├── i18n/                       # 国际化（中/英）
├── lib/
│   ├── prisma.ts               # Prisma Client 单例
│   └── utils.ts                # cn() 等工具函数
├── modules/
│   └── workflow-builder/       # 工作流可视化编辑器模块
│       ├── workflow-canvas.tsx  # ReactFlow 画布（拖放、连线、选中）
│       ├── node-palette.tsx    # 左侧节点面板（拖拽 + 点击放置）
│       ├── node-properties-panel.tsx  # 右侧属性编辑面板
│       └── nodes/              # 7 种节点渲染组件
├── schemas/                    # Zod Schema（workflow、domain 配置）
├── services/
│   └── api-client.ts           # 通用 fetch 封装
├── stores/
│   ├── workflow-store.ts       # 工作流编辑器状态（nodes/edges/dirty）
│   └── agent-run-store.ts      # Agent 执行状态（timeline/toolCalls/tokens）
└── types/                      # TypeScript 类型定义
```

### API 路由

| 路径 | 方法 | 用途 |
|------|------|------|
| `/api/agent/run` | POST | 同步执行 Agent |
| `/api/agent/run/stream` | POST | 流式执行 Agent（SSE 代理转发） |
| `/api/admin/workflows` | GET/POST | 工作流列表 / 创建 |
| `/api/admin/workflows/[id]` | GET/PUT/DELETE | 单个工作流 CRUD |
| `/api/admin/domains` | GET/POST | 垂类列表 / 创建 |
| `/api/admin/domains/[domainCode]` | GET/PUT | 垂类配置读写 |
| `/api/admin/tools` | GET/POST | 工具列表 / 创建 |
| `/api/admin/prompts` | GET/POST | Prompt 列表 / 创建 |
| `/api/admin/prompts/[id]` | GET/PUT/DELETE | 单个 Prompt 操作 |
| `/api/admin/knowledge-bases` | GET/POST | 知识库管理 |
| `/api/admin/llm-providers` | GET/POST | LLM 服务商 CRUD |
| `/api/admin/llm-providers/models` | GET | 查询可用模型列表 |
| `/api/admin/llm-providers/test` | POST | 测试 LLM 连通性 |
| `/api/admin/agent-runs` | GET | 执行记录列表 |
| `/api/admin/agent-runs/[id]` | GET | 执行记录详情 |
| `/api/admin/approvals` | GET/PUT | 审批任务列表 / 处理 |
| `/api/domains/[domainCode]/config` | GET | 前台获取垂类配置 |
| `/api/llm-config` | GET | 获取默认 LLM 配置 |

### 工作流编辑器架构

```
┌──────────┬─────────────────────────────┬──────────────┐
│ NodePalette │       WorkflowCanvas       │ PropertiesPanel │
│ (左侧)     │       (ReactFlow 画布)      │ (右侧)         │
│            │                            │              │
│ 拖拽/点击   │  useNodesState (RF内部状态)  │ 编辑选中节点   │
│ 放置节点    │       ↕ subscribe 同步       │ 的名称和配置   │
│            │  workflow-store (持久化状态)  │              │
└──────────┴─────────────────────────────┴──────────────┘
```

关键设计决策：
- ReactFlow 用 `useNodesState`/`useEdgesState` 管理渲染状态（保留内部测量数据）
- Zustand store 作为持久化层，通过 `subscribe` 双向同步
- 拖放使用原生 DOM 事件（capture phase），绕过 ReactFlow 内部事件拦截
- 支持两种放置方式：HTML5 拖拽 和 点击放置（click-to-place）

### 前台对话数据流

```
用户输入 → useAgentStream.runStream()
              │
              ▼
         POST /api/agent/run/stream
              │
              ▼ (SSE 流)
         逐行解析 "data: {...}" 事件
              │
              ├── type: "run_started"     → store.startRun()
              ├── type: "react_iteration" → store.addTimelineItem()
              ├── type: "token"           → store.appendToken() → 实时渲染文字
              ├── type: "tool_start"      → store.addToolCall()
              ├── type: "tool_end"        → store.updateLastToolCall()
              ├── type: "block"           → store.appendBlock() → 渲染交互组件
              └── type: "done"            → store.finishRun()
```

---

## Agent Service（Python 后端）

位于 `../agent-service/`，是整个平台的执行引擎。

### 目录结构

```
agent-service/app/
├── main.py              # FastAPI 入口，CORS 配置，启动时初始化 Checkpointer
├── config.py            # 环境变量（AGENT_DATABASE_URL, OPENAI_*）
├── api/
│   ├── agent_run.py     # /run, /run/stream, /runs/{id}/resume
│   ├── domains.py       # 垂类查询
│   └── router.py        # 路由注册
├── core/                # 核心执行逻辑
│   ├── runtime.py       # AgentRuntime — 总调度器
│   ├── react_agent.py   # ReactAgent — LangGraph StateGraph + Checkpointer
│   ├── checkpointer.py  # AsyncPostgresSaver 初始化（短期记忆持久化）
│   ├── graph_builder.py # GraphBuilder — Workflow DAG 编译
│   └── state.py         # AgentState TypedDict
├── nodes/               # Workflow 节点实现
│   ├── agent_node.py    # LLM 推理（同步 + 流式 + UI Tool Calling）
│   ├── rag_node.py      # 知识检索
│   ├── tool_node.py     # 工具调用
│   ├── output_node.py   # 输出格式化
│   ├── condition_node.py    # 条件分支
│   ├── approval_node.py     # 人工审批
│   └── multi_agent_node.py  # 多 Agent 协作
├── tools/
│   ├── registry.py      # 从 DB 查询工具定义
│   └── executor.py      # 按类型分发执行（mock/http_api/db/function）
├── rag/
│   ├── retriever.py     # 多知识库检索 + rerank
│   ├── pgvector_store.py # 向量相似度搜索
│   ├── embedder.py      # 文本 → 向量
│   └── chunker.py       # 文档分块（固定大小 + overlap）
├── guardrails/
│   └── engine.py        # 风控规则引擎
└── db/
    └── session.py       # AsyncSession 连接池
```

### 执行流程

```
POST /agent/run/stream 请求到达（含可选 threadId）
    │
    ▼
AgentRuntime.run_stream()
    ├── 1. 生成或复用 threadId（首轮自动生成，后续由前端回传）
    ├── 2. 加载 Domain 配置
    ├── 3. 查找已发布的 WorkflowDefinition
    │
    ├── 【有 Workflow】→ _run_workflow_stream()
    │       拓扑排序节点 → 依次执行每个节点 → yield SSE 事件
    │
    └── 【无 Workflow】→ _run_react_stream()
            ├── 获取 Checkpointer（AsyncPostgresSaver）
            └── ReactAgent.run_stream(checkpointer, thread_id)
                    LangGraph StateGraph 执行：
                      agent 节点 → 有 tool_call? → tools 节点 → 继续
                                    无 tool_call → END
                    Checkpointer 自动持久化 messages 到 PostgreSQL
    │
    ▼
持久化 AgentRun → yield done
```

### 短期记忆（Checkpointer）

```
┌─────────────────────────────────────────────────────────────┐
│                    短期记忆数据流                              │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  第 1 轮请求（无 threadId）                                   │
│    前端 → 后端生成 thread_abc123                              │
│    → StateGraph 执行 → Checkpointer 保存 messages            │
│    → run_started 事件返回 threadId 给前端                     │
│                                                             │
│  第 2 轮请求（带 threadId=thread_abc123）                     │
│    前端 → 后端用 threadId 加载 checkpoint                     │
│    → StateGraph 自动恢复历史 messages                         │
│    → 新 HumanMessage 追加 → LLM 看到完整上下文                │
│    → 执行完毕 → 更新 checkpoint                              │
│                                                             │
│  页面刷新 → threadId 丢失 → 新对话                            │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

关键设计：
- **存储层**：`langgraph-checkpoint-postgres` 的 `AsyncPostgresSaver`，复用现有 PostgreSQL
- **thread_id 生命周期**：前端页面级别，刷新即新会话
- **向后兼容**：`threadId` 为可选字段，不传时退化为无记忆单轮模式（使用 `conversationHistory`）
- **System Prompt 不入 checkpoint**：每次调用动态注入当前配置的 system prompt，避免配置更新后历史 prompt 残留

### ReAct 模式核心（react_agent.py）

基于 LangGraph StateGraph 实现，图结构：

```
START → agent → (should_continue?) → tools → (after_tools?) → agent → ...
                       ↓                           ↓
                      END                         END
                  (无 tool_call)              (UI 工具阻塞)
```

1. **StateGraph 状态**：`messages: Annotated[list, add_messages]` + `ui_blocked: bool`
2. **agent 节点**：动态注入 system prompt → 流式调用 LLM → 通过 asyncio.Queue 推送 token 事件
3. **tools 节点**：执行业务工具 / RAG 检索 / UI 组件工具，推送 tool_start/tool_end/block 事件
4. **条件边**：agent 后检查 tool_calls，tools 后检查 ui_blocked
5. **流式机制**：图在 asyncio.Task 中运行，节点通过 Queue 推送事件，外部生成器 yield SSE
6. **Checkpointer**：`graph.compile(checkpointer=...)` 自动在每步保存/恢复 messages

### Workflow 模式核心（runtime._run_workflow_stream）

1. 拓扑排序 WorkflowDefinition 中的节点
2. 跳过 start/end 节点
3. 按顺序执行：agent_node（流式）→ rag_node → tool_node → output_node
4. 每个节点 yield `node_started` / `node_finished` 事件

---

## 配置数据结构与图构建

本节描述从用户在后台配置 Agent，到 agent-service 实际构建执行图的完整数据流。

### 核心数据模型

平台有两个关键的 JSON 配置存储：

1. **Domain.config** — 垂类级别的全局配置（存储在 `Domain` 表的 `config` 字段）
2. **WorkflowDefinition.definition** — 工作流的节点和连线定义（存储在 `WorkflowDefinition` 表的 `definition` 字段）

### Domain.config 完整结构

用户在后台「垂类管理」页面配置，保存为 JSON：

```jsonc
{
  // 前台 UI 配置：定义输入表单和结果展示区块
  "uiSchema": {
    "inputPanel": [
      { "key": "destination", "label": "目的地", "type": "text", "required": true },
      { "key": "budget", "label": "预算", "type": "slider", "min": 1000, "max": 50000 }
    ],
    "resultBlocks": [
      { "type": "summary_card", "title": "行程概览", "dataKey": "summary" },
      { "type": "table_block", "title": "每日安排", "dataKey": "schedule" }
    ]
  },

  // Agent 运行参数
  "agentConfig": {
    "model": "gpt-4o",           // 可选，留空使用 LlmProvider 默认
    "temperature": 0.7,
    "maxTokens": 4096,
    "streamOutput": true,         // 是否流式输出
    "toolCodes": ["weather_api", "hotel_search"],  // ReAct 模式可用工具
    "knowledgeBaseIds": ["kb_travel_faq"],          // ReAct 模式可用知识库
    "maxReactIterations": 10,     // ReAct 最大循环次数
    "enableTools": true           // 是否启用 UI 交互工具（追问组件等）
  },

  // 系统提示词
  "promptConfig": {
    "content": "你是一个旅行规划助手，根据用户需求...",
    "variables": { "style": "professional" }
  },

  // 工具启用列表（与 agentConfig.toolCodes 互补）
  "toolConfig": [
    { "toolCode": "weather_api", "enabled": true },
    { "toolCode": "hotel_search", "enabled": true }
  ],

  // 风控规则
  "guardrailConfig": [
    { "name": "敏感词过滤", "condition": "contains_sensitive", "action": "block" }
  ]
}
```

### WorkflowDefinition.definition 结构

用户在「工作流编辑器」中通过画布拖拽节点、连线后保存：

**ReAct 模式**（type="react"）— definition 存储 Agent 配置参数：

```jsonc
{
  "toolCodes": ["weather_api", "hotel_search"],
  "knowledgeBaseIds": ["kb_travel_faq"],
  "maxReactIterations": 10,
  "temperature": 0.7,
  "enableTools": true
}
```

**自定义编排模式**（type="custom"）— definition 存储 DAG 图结构：

```jsonc
{
  "nodes": [
    { "id": "start_1", "type": "start", "name": "开始", "position": { "x": 100, "y": 200 }, "config": {} },
    { "id": "agent_1", "type": "agent", "name": "意图识别", "position": { "x": 300, "y": 200 },
      "config": { "systemPrompt": "分析用户意图...", "model": "gpt-4o", "temperature": 0.3 } },
    { "id": "rag_1", "type": "rag", "name": "知识检索", "position": { "x": 500, "y": 200 },
      "config": { "knowledgeBaseIds": ["kb_faq"], "topK": 5 } },
    { "id": "tool_1", "type": "tool", "name": "查天气", "position": { "x": 500, "y": 350 },
      "config": { "toolCode": "weather_api" } },
    { "id": "output_1", "type": "output", "name": "格式化输出", "position": { "x": 700, "y": 200 },
      "config": { "template": "..." } },
    { "id": "end_1", "type": "end", "name": "结束", "position": { "x": 900, "y": 200 }, "config": {} }
  ],
  "edges": [
    { "id": "e1", "source": "start_1", "target": "agent_1" },
    { "id": "e2", "source": "agent_1", "target": "rag_1" },
    { "id": "e3", "source": "agent_1", "target": "tool_1", "condition": "needs_weather" },
    { "id": "e4", "source": "rag_1", "target": "output_1" },
    { "id": "e5", "source": "tool_1", "target": "output_1" },
    { "id": "e6", "source": "output_1", "target": "end_1" }
  ]
}
```

节点类型说明：

| type | 用途 | config 关键字段 |
|------|------|----------------|
| `start` | 入口，无逻辑 | — |
| `agent` | LLM 推理 | systemPrompt, model, temperature |
| `multi_agent` | 多 Agent 协作 | agents[{role, prompt}], collaborationMode |
| `rag` | 知识库检索 | knowledgeBaseIds, topK |
| `tool` | 工具调用 | toolCode, inputMapping |
| `condition` | 条件分支 | expression |
| `approval` | 人工审批 | title, reason |
| `output` | 输出格式化 | template, outputSchema |
| `end` | 终止，无逻辑 | — |

### 从配置到执行图的完整流程

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         后台管理（Next.js）                               │
│                                                                         │
│  1. 用户在「垂类管理」配置 promptConfig / agentConfig                      │
│     → 保存到 Domain.config (JSON)                                        │
│                                                                         │
│  2. 用户在「工作流编辑器」选择模式：                                         │
│     ├── ReAct 模式：配置 toolCodes / knowledgeBaseIds / maxIterations     │
│     │   → 保存到 WorkflowDefinition.definition (JSON)                    │
│     └── 自定义编排：画布拖拽节点、连线                                       │
│         → 保存到 WorkflowDefinition.definition (nodes + edges JSON)       │
│                                                                         │
│  3. 用户点击「发布」→ WorkflowDefinition.status = "published"              │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │
                                     ▼ 用户在前台发起对话
┌─────────────────────────────────────────────────────────────────────────┐
│                    Agent Service（Python FastAPI）                        │
│                                                                         │
│  AgentRuntime.run_stream(domain_code, user_input, thread_id)            │
│    │                                                                    │
│    ├── 1. SELECT config FROM Domain WHERE code = :domain_code           │
│    │      → 得到 domain_config（含 agentConfig, promptConfig 等）         │
│    │                                                                    │
│    ├── 2. SELECT * FROM WorkflowDefinition                              │
│    │      WHERE domainCode = :dc AND status = 'published'               │
│    │      → 得到 workflow（含 definition, type）                          │
│    │                                                                    │
│    ├── 3. 判断执行模式：                                                  │
│    │                                                                    │
│    │   ┌─ 【有 workflow + type=custom】→ Workflow 模式                    │
│    │   │                                                                │
│    │   │   GraphBuilder._build_from_workflow()                           │
│    │   │     遍历 definition.nodes:                                      │
│    │   │       type="agent"  → agent_node(domain_config + node.config)   │
│    │   │       type="rag"    → rag_node(node.config, session)            │
│    │   │       type="tool"   → tool_node(node.config, session)           │
│    │   │       type="output" → output_node(domain_config + node.config)  │
│    │   │     遍历 definition.edges:                                      │
│    │   │       start → 设为 entry_point                                  │
│    │   │       end   → 连接到 END                                        │
│    │   │       其他  → graph.add_edge(source, target)                    │
│    │   │     graph.compile() → 可执行 DAG                                │
│    │   │                                                                │
│    │   └─ 【无 workflow 或 type=react】→ ReAct 模式                       │
│    │                                                                    │
│    │       ReactAgent(session, domain_config)                            │
│    │         ._build_tools_list():                                       │
│    │           agentConfig.toolCodes → DB 查询 Tool 表 → OpenAI schema   │
│    │           agentConfig.knowledgeBaseIds → 添加 RAG 工具               │
│    │           agentConfig.enableTools → 添加 UI 交互工具                  │
│    │         ._build_graph(checkpointer):                                │
│    │           StateGraph(messages + ui_blocked)                         │
│    │           add_node("agent") — 注入 system_prompt, 调用 LLM          │
│    │           add_node("tools") — 执行工具                               │
│    │           conditional_edges — 循环控制                               │
│    │           compile(checkpointer) → 带记忆的可执行图                    │
│    │                                                                    │
│    └── 4. 执行图 → yield SSE 事件流 → 前端实时渲染                         │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

### 配置合并优先级

Agent 执行时，多处配置可能重叠，合并优先级从高到低：

```
WorkflowDefinition.definition.nodes[].config   (节点级，最高优先)
    ↓ fallback
Domain.config.agentConfig                      (垂类级)
    ↓ fallback
LlmProvider (isDefault=true)                   (全局默认)
    ↓ fallback
settings.openai_* (环境变量)                    (兜底)
```

具体字段示例：
- **model**：node.config.model → agentConfig.model → LlmProvider.model → settings.openai_model
- **temperature**：node.config.temperature → agentConfig.temperature → 0.7
- **system prompt**：promptConfig.content → nodeConfig.systemPrompt → 默认通用提示词

### Tool 表结构与执行

工具在后台「工具管理」中注册，存储在 `Tool` 表：

```jsonc
{
  "code": "weather_api",          // 唯一标识，被 agentConfig.toolCodes 引用
  "name": "天气查询",
  "type": "http_api",             // 类型：mock / http_api / db / function
  "description": "查询指定城市的天气",
  "inputSchema": {                // OpenAI function calling 参数定义
    "type": "object",
    "properties": {
      "city": { "type": "string", "description": "城市名" }
    },
    "required": ["city"]
  },
  "config": {                     // 执行配置（按 type 不同结构不同）
    "url": "https://api.weather.com/v1",
    "method": "GET",
    "headers": { "Authorization": "Bearer {{API_KEY}}" }
  },
  "riskLevel": "low",
  "requireApproval": false
}
```

执行链路：
1. ReactAgent 从 `agentConfig.toolCodes` 获取工具代码列表
2. 查询 `Tool` 表获取完整定义 → 转换为 OpenAI function schema → `bind_tools` 给 LLM
3. LLM 返回 `tool_calls` → `ToolExecutor.execute(tool_name, args)` 按 type 分发执行
4. 结果作为 `ToolMessage` 回传给 LLM 继续推理

---

## 本地开发

```bash
# ===== Web (Next.js) =====
cd web
npm install
npm run db:migrate       # Prisma 迁移
npm run db:seed          # 种子数据（可选）
npm run dev              # http://localhost:3000

# ===== Agent Service (Python) =====
cd agent-service
python -m venv .venv && source .venv/bin/activate
pip install -e .
uvicorn app.main:app --reload --port 8000

# ===== 测试 =====
cd web
npx playwright test      # E2E 测试
npx tsc --noEmit         # 类型检查
```

**环境变量**（web/.env）：
- `DATABASE_URL` — PostgreSQL 连接串（Prisma 专用，`postgresql://` 前缀）
- `AGENT_DATABASE_URL` — PostgreSQL 连接串（Agent Service 专用，`postgresql+asyncpg://` 前缀）
- `AGENT_SERVICE_URL` — Agent 服务地址（默认 `http://localhost:8000`）

**环境变量**（agent-service 读取 web/.env）：
- `AGENT_DATABASE_URL` — SQLAlchemy async 驱动连接串（区别于 Prisma 的 `DATABASE_URL`，驱动前缀不同）
- `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `OPENAI_MODEL` — LLM 配置 fallback

---

## 路由组说明

| 路由组 | 路径 | 用途 |
|--------|------|------|
| (admin) | `/admin/*` | 后台管理：垂类、工作流、工具、Prompt、知识库、执行记录 |
| (console) | `/console/*` | 调试控制台：执行记录仪表盘、快速测试 |
| (front) | `/app/*` | 前台应用：用户实际使用的对话界面 |
