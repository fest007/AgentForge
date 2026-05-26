# AgentForge 平台架构文档

## 一、系统总览

AgentForge 是一个数据库驱动的可配置 Agent 平台，支持多垂类（Domain）Agent 的配置、编排和执行。

```mermaid
graph TB
    subgraph Frontend["前端 (Next.js)"]
        UI["聊天页面<br/>/app/[domainCode]/page.tsx"]
        Proxy["API 代理<br/>/api/agent/run/stream/route.ts"]
        Components["组件注册表<br/>components/chat/"]
    end

    subgraph Backend["后端 (FastAPI)"]
        API["路由层<br/>app/api/agent_run.py"]
        Runtime["运行时<br/>app/core/runtime.py"]
        Graph["图构建器<br/>app/core/graph_builder.py"]
    end

    subgraph Nodes["执行节点"]
        AgentNode["Agent 节点<br/>nodes/agent_node.py"]
        RAGNode["RAG 节点<br/>nodes/rag_node.py"]
        ToolNode["Tool 节点<br/>nodes/tool_node.py"]
        OutputNode["Output 节点<br/>nodes/output_node.py"]
    end

    subgraph External["外部服务"]
        LLM["LLM API<br/>(OpenAI/兼容接口)"]
        DB["PostgreSQL"]
    end

    UI -->|POST SSE| Proxy
    Proxy -->|转发| API
    API --> Runtime
    Runtime --> Graph
    Graph --> AgentNode
    Graph --> RAGNode
    Graph --> ToolNode
    Graph --> OutputNode
    AgentNode -->|astream| LLM
    Runtime -->|保存 AgentRun| DB
    Runtime -->|加载 Domain 配置| DB
    AgentNode -->|读取 LLM Provider| DB
```

---

## 二、数据模型

```mermaid
erDiagram
    Domain ||--o{ Agent : contains
    Domain ||--o{ Prompt : contains
    Domain ||--o{ AgentRun : produces
    Domain ||--o{ WorkflowDefinition : defines
    AgentRun ||--o{ AgentToolCall : records
    AgentRun ||--o{ WorkflowNodeRun : records
    KnowledgeBase ||--o{ KnowledgeDocument : stores
    KnowledgeDocument ||--o{ KnowledgeChunk : splits

    Domain {
        string id
        string name
        string code
        string config
        string status
    }

    Agent {
        string id
        string domainId
        string model
        float temperature
        string knowledgeConfig
        string toolIds
    }

    Prompt {
        string id
        string domainId
        string content
        string variables
    }

    Tool {
        string id
        string code
        string name
        string inputSchema
        string outputSchema
        string config
        boolean requireApproval
    }

    AgentRun {
        string id
        string domainId
        string userInput
        string formInput
        string promptSnapshot
        string knowledgeHits
        string output
        string status
        string error
        int durationMs
    }

    AgentToolCall {
        string id
        string runId
        string toolCode
        string input
        string output
        string status
        int durationMs
    }

    WorkflowDefinition {
        string id
        string domainId
        string code
        string nodes
        string edges
        string status
    }
```

---

## 三、旅行助手配置

旅行助手是 `Domain` 表中 `code = "travel"` 的一条记录，配置存储在 `config` JSON 字段中：

```json
{
  "promptConfig": {
    "content": "你是一位专业的旅行规划师。根据用户的需求（目的地、天数、预算、兴趣），为用户制定详细的旅行计划。"
  },
  "agentConfig": {
    "model": "gpt-4o-mini",
    "temperature": 0.7,
    "enableTools": true
  },
  "toolConfig": [
    { "toolCode": "search_attractions", "enabled": true },
    { "toolCode": "estimate_budget", "enabled": true }
  ],
  "uiSchema": {
    "inputPanel": [
      { "key": "destination", "type": "text", "required": true },
      { "key": "days", "type": "number", "min": 1, "max": 30 },
      { "key": "budget", "type": "number" },
      { "key": "interests", "type": "text" }
    ]
  }
}
```

**修改方式：**

| 方式 | 路径 | 说明 |
|------|------|------|
| 后台管理 | `/admin/domains` → 编辑 | 可视化修改配置 |
| Prompt 管理 | `/admin/prompts` → 编辑 | 修改系统 Prompt |
| Seed 文件 | `web/prisma/seed.ts` | 修改后重新 seed |

---

## 四、请求数据流转（全链路）

```mermaid
sequenceDiagram
    participant User as 用户
    participant FE as 前端 Chat Page
    participant Proxy as Next.js API Route
    participant FastAPI as FastAPI /agent/run/stream
    participant Runtime as AgentRuntime
    participant Graph as LangGraph
    participant Agent as agent_node_stream
    participant LLM as LLM API (OpenAI)
    participant DB as PostgreSQL

    User->>FE: 输入文字，点击发送
    FE->>Proxy: POST /api/agent/run/stream<br/>{domainCode, userInput, conversationHistory}
    Proxy->>FastAPI: 转发请求（原样）
    FastAPI->>Runtime: run_stream(domain_code, user_input, ...)
    Runtime->>DB: 加载 Domain 配置
    DB-->>Runtime: {config, promptConfig, toolConfig}
    Runtime->>Graph: 构建 LangGraph（默认: agent→output→END）
    Runtime->>Agent: 执行 agent_node_stream(config)
    Agent->>DB: _get_llm_config() 读取 LLM Provider
    DB-->>Agent: {apiKey, baseUrl, model}
    Agent->>Agent: _build_messages()<br/>拼装 System + History + User
    Agent->>LLM: llm.bind_tools(UI_TOOLS).astream(messages)

    loop 流式 Token
        LLM-->>Agent: chunk.content = "一段文字"
        Agent-->>Runtime: yield {type:"token", component:"markdown", content:"一段文字"}
        Runtime-->>FastAPI: yield SSE event
        FastAPI-->>Proxy: data: {"type":"token",...}\n\n
        Proxy-->>FE: SSE event
        FE->>FE: 追加到 markdown block，实时渲染
    end

    opt LLM 调用了 Tool（如 request_clarification）
        LLM-->>Agent: tool_call_chunks 累积
        Agent->>Agent: 解析完整 tool call JSON
        Agent-->>Runtime: yield {type:"block", component:"clarification", data:{...}}
        Runtime-->>FastAPI: yield SSE event
        FastAPI-->>Proxy: data: {"type":"block",...}\n\n
        Proxy-->>FE: SSE event
        FE->>FE: 渲染 ClarificationBlock 组件
    end

    Agent-->>Runtime: yield {type:"done", content, prompt_snapshot}
    Runtime->>DB: 保存 AgentRun 记录
    Runtime-->>FastAPI: yield {type:"done", runId, status, durationMs}
    FastAPI-->>Proxy: data: {"type":"done",...}\n\n
    Proxy-->>FE: SSE event
    FE->>FE: 标记 streaming=false
```

---

## 五、Agent 编排（LangGraph）

```mermaid
graph LR
    subgraph 默认模式["默认模式（无 Workflow）"]
        A1[agent_node] --> A2[output_node] --> A3[END]
    end
```

```mermaid
graph LR
    subgraph 自定义模式["自定义 Workflow（WorkflowDefinition 表）"]
        B1[start] --> B2[rag_node]
        B2 --> B3[agent_node]
        B3 --> B4[tool_node]
        B4 --> B5[output_node]
        B5 --> B6[end]
    end
```

**节点职责：**

| 节点 | 文件 | 职责 |
|------|------|------|
| `agent_node` | `nodes/agent_node.py` | 调用 LLM，支持流式输出 + Tool Calling |
| `rag_node` | `nodes/rag_node.py` | 知识库检索，注入上下文 |
| `tool_node` | `nodes/tool_node.py` | 执行外部工具，返回结果 |
| `output_node` | `nodes/output_node.py` | 设置最终状态，透传结果 |

**AgentState 数据结构（贯穿整个图执行）：**

```python
class AgentState(TypedDict, total=False):
    domain_code: str
    agent_code: str
    user_input: str
    form_input: dict[str, Any]
    source: str
    run_id: str
    prompt_snapshot: str          # 实际使用的系统 Prompt
    knowledge_hits: list[dict]    # RAG 检索结果
    tool_calls: list[dict]        # 工具调用记录
    node_runs: list[dict]         # 各节点执行记录
    structured_result: dict       # 最终输出
    status: str                   # success / failed
    error: str | None
    conversation_history: list[dict[str, str]]  # 多轮对话历史
    duration_ms: int
```

---

## 六、UI 组件动态渲染架构

### 6.1 前端组件注册表

```mermaid
graph TD
    subgraph Registry["components/chat/index.ts"]
        R["chatComponents: Record&lt;string, Component&gt;"]
    end

    subgraph Components["组件文件"]
        MD["markdown-block.tsx"]
        CL["clarification-block.tsx"]
        Future["... 未来扩展"]
    end

    R --> MD
    R --> CL
    R -.-> Future

    subgraph Render["页面渲染逻辑"]
        Block["block.component = 'clarification'"]
        Lookup["chatComponents['clarification']"]
        Result["&lt;ClarificationBlock block={block} /&gt;"]
    end

    Block --> Lookup --> Result
```

### 6.2 Message 数据结构

```typescript
interface MessageBlock {
  component: string       // "markdown" | "clarification" | 未来更多
  content?: string        // markdown 文本内容
  data?: Record<string, unknown>  // 结构化组件数据
  streaming?: boolean     // 是否正在流式输出
}

interface Message {
  role: "user" | "agent"
  blocks: MessageBlock[]  // 一条消息可包含多个 block
}
```

### 6.3 扩展新组件的步骤

```mermaid
graph LR
    A["1. 后端: UI_TOOLS 加 tool 定义"] --> B["2. 后端: TOOL_COMPONENT_MAP 加映射"]
    B --> C["3. 前端: 新建组件文件"]
    C --> D["4. 前端: chatComponents 注册"]
```

---

## 七、Clarification 组件完整数据流

这是一个具体的端到端示例，展示用户输入模糊问题时，`clarification` 组件从触发到渲染的完整流程。

### 7.1 触发场景

用户输入："帮我规划一个旅行"（信息不足，未提供目的地、天数等）

### 7.2 完整流程图

```mermaid
sequenceDiagram
    participant User as 用户
    participant FE as 前端
    participant BE as 后端 AgentRuntime
    participant LLM as LLM (GPT-4o-mini)

    Note over User,LLM: === 阶段一：用户发送模糊输入 ===

    User->>FE: "帮我规划一个旅行"
    FE->>FE: 创建 user Message<br/>{role:"user", blocks:[{component:"markdown", content:"帮我规划一个旅行"}]}
    FE->>FE: 创建空 agent Message<br/>{role:"agent", blocks:[{component:"markdown", content:"", streaming:true}]}
    FE->>BE: POST /api/agent/run/stream<br/>{domainCode:"travel", userInput:"帮我规划一个旅行", conversationHistory:[]}

    Note over BE,LLM: === 阶段二：LLM 决定调用 Tool ===

    BE->>BE: 加载 Domain 配置，构建 messages
    BE->>LLM: astream(messages, tools=[request_clarification])

    Note right of LLM: LLM 判断信息不足<br/>决定调用 request_clarification

    LLM-->>BE: chunk: tool_call_chunk {index:0, name:"request_clarification", args:""}
    LLM-->>BE: chunk: tool_call_chunk {index:0, args:'{"questions":[{"id":"dest"'}
    LLM-->>BE: chunk: tool_call_chunk {index:0, args:',"label":"你想去哪里？"'}
    LLM-->>BE: chunk: tool_call_chunk {index:0, args:',"options":["日本","泰国","欧洲","国内"]}'}
    LLM-->>BE: chunk: tool_call_chunk {index:0, args:',{"id":"days","label":"计划玩几天？"...}]}'}
    LLM-->>BE: stream done

    Note over BE: === 阶段三：后端攒包，解析完整 Tool Call ===

    BE->>BE: 合并 tool_call_chunks → 完整 JSON
    BE->>BE: 查找 TOOL_COMPONENT_MAP["request_clarification"] → "clarification"

    BE-->>FE: SSE: data: {"type":"block","component":"clarification","data":{...}}

    Note over FE: === 阶段四：前端渲染组件 ===

    FE->>FE: 解析 SSE event (type=block)
    FE->>FE: 追加 block 到 agent message:<br/>blocks.push({component:"clarification", data:{...}})
    FE->>FE: chatComponents["clarification"] → ClarificationBlock
    FE->>FE: 渲染 ClarificationBlock 组件

    Note over User,FE: === 阶段五：用户交互回答 ===

    User->>FE: 点击选项 "日本" + 输入 "5天，预算8000"
    FE->>FE: 创建新 user Message<br/>{role:"user", blocks:[{component:"markdown", content:"日本，5天，预算8000"}]}
    FE->>BE: POST /api/agent/run/stream<br/>{domainCode:"travel", userInput:"日本，5天，预算8000",<br/>conversationHistory:[{role:"user",content:"帮我规划一个旅行"},{role:"assistant",content:""}]}

    Note over BE,LLM: === 阶段六：LLM 正常回答 ===

    BE->>LLM: astream(messages with history)
    LLM-->>BE: token: "好的，"
    BE-->>FE: SSE: {type:"token", component:"markdown", content:"好的，"}
    LLM-->>BE: token: "为你规划日本5天行程..."
    BE-->>FE: SSE: {type:"token", component:"markdown", content:"为你规划日本5天行程..."}
    FE->>FE: 实时追加渲染 markdown
```

### 7.3 各层数据结构详解

#### 后端 Tool 定义（agent_node.py）

```python
UI_TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "request_clarification",
            "description": "当用户提供的信息不足以给出高质量回答时，调用此工具向用户请求补充信息。",
            "parameters": {
                "type": "object",
                "properties": {
                    "questions": {
                        "type": "array",
                        "maxItems": 5,
                        "items": {
                            "type": "object",
                            "properties": {
                                "id": {"type": "string"},
                                "label": {"type": "string"},
                                "options": {"type": "array", "maxItems": 4, "items": {"type": "string"}}
                            },
                            "required": ["id", "label", "options"]
                        }
                    },
                    "freeTextPlaceholder": {"type": "string"}
                },
                "required": ["questions"]
            }
        }
    }
]

TOOL_COMPONENT_MAP = {
    "request_clarification": "clarification"  # tool name → 前端 component name
}
```

#### 后端 SSE 输出（实际发送给前端的数据）

```json
{
  "type": "block",
  "component": "clarification",
  "data": {
    "questions": [
      {
        "id": "destination",
        "label": "你想去哪里旅行？",
        "options": ["日本", "泰国", "欧洲", "国内"]
      },
      {
        "id": "days",
        "label": "计划玩几天？",
        "options": ["3-5天", "一周", "10天以上"]
      },
      {
        "id": "budget",
        "label": "预算大概多少？",
        "options": ["5000以内", "5000-10000", "10000-20000", "不限"]
      }
    ],
    "freeTextPlaceholder": "或者直接告诉我你的具体需求..."
  }
}
```

#### 前端 Message 状态变化

```typescript
// 收到 block 事件后，agent message 变为：
{
  role: "agent",
  blocks: [
    { component: "markdown", content: "", streaming: false },
    {
      component: "clarification",
      data: {
        questions: [
          { id: "destination", label: "你想去哪里旅行？", options: ["日本", "泰国", "欧洲", "国内"] },
          { id: "days", label: "计划玩几天？", options: ["3-5天", "一周", "10天以上"] },
          { id: "budget", label: "预算大概多少？", options: ["5000以内", "5000-10000", "10000-20000", "不限"] }
        ],
        freeTextPlaceholder: "或者直接告诉我你的具体需求..."
      }
    }
  ]
}
```

#### 前端渲染逻辑

```tsx
// page.tsx 中的动态渲染
{msg.blocks.map((block, j) => {
  const Component = chatComponents[block.component]  // 查注册表
  if (!Component) return null
  return <Component key={j} block={block} onAction={handleClarificationAnswer} />
})}
```

### 7.4 Clarification 组件交互流程

```mermaid
stateDiagram-v2
    [*] --> 渲染卡片: 收到 block 事件
    渲染卡片 --> 用户选择: 显示问题和选项
    用户选择 --> 拼接文本: 点击选项 / 输入文字
    拼接文本 --> 发送新消息: onAction 回调
    发送新消息 --> 新一轮对话: POST /api/agent/run/stream
    新一轮对话 --> [*]: LLM 正常回答
```

---

## 八、关键文件索引

| 层级 | 文件路径 | 职责 |
|------|----------|------|
| 前端页面 | `web/src/app/(front)/app/[domainCode]/page.tsx` | 聊天 UI + 流式渲染 + 滚动控制 |
| 组件注册 | `web/src/components/chat/index.ts` | component name → React 组件映射 |
| Markdown | `web/src/components/chat/markdown-block.tsx` | Markdown 流式渲染（react-markdown） |
| Clarification | `web/src/components/chat/clarification-block.tsx` | 补充信息卡片组件 |
| 类型定义 | `web/src/components/chat/types.ts` | Message、MessageBlock 等类型 |
| API 代理 | `web/src/app/api/agent/run/stream/route.ts` | 转发请求到 Python 后端 |
| FastAPI 路由 | `agent-service/app/api/agent_run.py` | /agent/run/stream 入口 |
| 运行时 | `agent-service/app/core/runtime.py` | 加载配置、执行图、保存记录 |
| 图构建 | `agent-service/app/core/graph_builder.py` | LangGraph 动态构建 |
| Agent 节点 | `agent-service/app/nodes/agent_node.py` | LLM 调用 + Tool Calling + 流式 |
| RAG 节点 | `agent-service/app/nodes/rag_node.py` | 知识检索（当前 mock） |
| Tool 节点 | `agent-service/app/nodes/tool_node.py` | 工具执行（当前 mock） |
| Output 节点 | `agent-service/app/nodes/output_node.py` | 状态设置 |
| 状态定义 | `agent-service/app/core/state.py` | AgentState TypedDict |
| 数据模型 | `web/prisma/schema.prisma` | 所有数据表定义 |
| 种子数据 | `web/prisma/seed.ts` | 初始化旅行助手等配置 |
| 应用配置 | `agent-service/app/config.py` | 数据库连接、LLM 默认配置 |
