# ReAct 模式设计文档

## 概述

AgentForge 的默认 Agent 执行模式已从简单线性流（agent → output → END）改造为 **ReAct（Reasoning + Acting）循环模式**。Agent 可自主决定何时调用工具、何时检索知识库，循环推理直到产出最终回答。

同时保留 **Workflow 编排模式**，当 Domain 配置了 WorkflowDefinition 时，严格按 DAG 顺序执行。

---

## 两种模式对比

| 维度 | ReAct 模式（默认） | Workflow 编排模式 |
|------|-------------------|------------------|
| 触发条件 | 无 WorkflowDefinition | 有已发布的 WorkflowDefinition |
| 执行逻辑 | Agent 自主决策循环 | 按 DAG 节点顺序严格执行 |
| 工具调用 | LLM 自主判断是否调用 | 由编排节点固定触发 |
| 知识检索 | LLM 自主判断是否检索 | 由 RAG 节点固定触发 |
| 适用场景 | 通用对话、灵活问答 | 固定业务流程、审批链 |

---

## 架构总览

```mermaid
graph TB
    subgraph 请求入口
        API["/agent/run/stream"]
    end

    subgraph Runtime["AgentRuntime 路由层"]
        CHECK{有 WorkflowDefinition?}
    end

    subgraph React["ReAct 模式"]
        R1[构建可用工具列表]
        R2[构建系统提示词]
        R3[LLM 推理]
        R4{有 Tool Call?}
        R5[执行工具/检索知识]
        R6[结果回传 LLM]
        R7[输出最终回答]
    end

    subgraph Workflow["Workflow 编排模式"]
        W1[解析 DAG 定义]
        W2[按顺序执行节点]
        W3[输出结果]
    end

    API --> CHECK
    CHECK -->|否| R1
    CHECK -->|是| W1

    R1 --> R2 --> R3 --> R4
    R4 -->|是| R5 --> R6 --> R3
    R4 -->|否| R7

    W1 --> W2 --> W3
```

---

## ReAct 循环详细流程

```mermaid
sequenceDiagram
    participant User as 用户
    participant FE as 前端
    participant RT as Runtime
    participant RA as ReactAgent
    participant LLM as LLM
    participant Tool as ToolExecutor
    participant RAG as Retriever

    User->>FE: 发送消息
    FE->>RT: POST /agent/run/stream
    RT->>RA: run_stream(state)

    loop ReAct 循环 (最多 N 次)
        RA->>LLM: 流式调用 (messages + tools)
        LLM-->>FE: SSE token 流

        alt LLM 决定调用工具
            LLM-->>RA: tool_calls
            RA-->>FE: tool_start 事件
            alt 业务工具
                RA->>Tool: execute(tool_name, args)
                Tool-->>RA: 工具结果
            else 知识检索
                RA->>RAG: retrieve(query)
                RAG-->>RA: 文档片段
            else UI 组件
                RA-->>FE: block 事件 (clarification等)
            end
            RA-->>FE: tool_end 事件
            RA->>RA: 结果加入 messages，继续循环
        else LLM 直接回答
            LLM-->>FE: 最终文本流
            RA-->>FE: done 事件
        end
    end
```

---

## 可配置的 ReAct 模式设计

### 配置结构

ReAct 模式的行为完全由 Domain 的 `config` JSON 字段驱动：

```json
{
  "promptConfig": {
    "content": "你是一个专业的客服助手..."
  },
  "agentConfig": {
    "toolCodes": ["weather_query", "order_lookup", "calculate"],
    "knowledgeBaseIds": ["kb_product_faq", "kb_return_policy"],
    "maxReactIterations": 8,
    "enableTools": true,
    "temperature": 0.7
  },
  "nodeConfig": {
    "model": "gpt-4o",
    "systemPrompt": "（可选，覆盖 promptConfig）"
  }
}
```

### 配置项说明

```mermaid
graph LR
    subgraph DomainConfig["Domain.config"]
        subgraph agentConfig
            TC["toolCodes: string[]<br/>可用业务工具代码列表"]
            KB["knowledgeBaseIds: string[]<br/>可用知识库ID列表"]
            MI["maxReactIterations: number<br/>最大推理循环次数"]
            ET["enableTools: boolean<br/>是否启用UI交互工具"]
            TM["temperature: number<br/>LLM 温度参数"]
        end
        subgraph promptConfig
            PC["content: string<br/>系统提示词"]
        end
        subgraph nodeConfig
            MD["model: string<br/>指定 LLM 模型"]
        end
    end
```

### 工具注入逻辑

```mermaid
flowchart TD
    START[ReactAgent._build_tools_list] --> A[读取 agentConfig.toolCodes]
    A --> B[从 Tool 表加载已启用的工具]
    B --> C[转换为 OpenAI function schema]

    START --> D[读取 agentConfig.knowledgeBaseIds]
    D --> E{有知识库配置?}
    E -->|是| F[注入 knowledge_retrieval 工具]
    E -->|否| G[跳过]

    START --> H[读取 agentConfig.enableTools]
    H --> I{启用UI工具?}
    I -->|是| J[注入 request_clarification 等]
    I -->|否| K[跳过]

    C --> MERGE[合并所有工具 schema]
    F --> MERGE
    J --> MERGE
    G --> MERGE
    K --> MERGE

    MERGE --> BIND[llm.bind_tools 绑定到 LLM]
```

### 设计要点

1. **工具按需注入**：只有 `toolCodes` 中列出的工具才会被加载并提供给 LLM，Agent 不会调用未授权的工具。

2. **RAG 作为内置工具**：知识检索被封装为 `knowledge_retrieval` 工具，LLM 自主决定何时检索、用什么 query。相比 workflow 模式中的固定 RAG 节点，ReAct 模式的检索更灵活。

3. **迭代上限保护**：`maxReactIterations` 防止无限循环，默认 10 次。达到上限时输出当前内容并终止。

4. **UI 工具特殊处理**：`request_clarification` 等 UI 工具不走 ToolExecutor，而是直接 yield `block` 事件给前端渲染交互组件，然后暂停循环等待用户响应。

5. **流式事件协议**：前端通过 SSE 接收以下事件类型实时展示 Agent 的推理过程：

| 事件类型 | 说明 |
|---------|------|
| `react_iteration` | 新一轮推理开始 |
| `token` | LLM 输出文本片段 |
| `tool_start` | 开始执行工具 |
| `tool_end` | 工具执行完成，含结果 |
| `block` | UI 组件（如追问卡片） |
| `done` | 整个 ReAct 循环结束 |

---

## 文件结构

```
agent-service/app/core/
├── react_agent.py      # ReAct 循环核心实现
├── runtime.py          # 路由层：判断走 ReAct 还是 Workflow
├── graph_builder.py    # Workflow DAG 构建器
└── state.py            # 状态定义

agent-service/app/tools/
├── registry.py         # 工具注册表（查 DB）
└── executor.py         # 工具执行引擎

agent-service/app/rag/
├── retriever.py        # 知识检索
└── pgvector_store.py   # 向量存储

web/src/
├── hooks/use-agent-stream.ts    # SSE 事件处理
└── stores/agent-run-store.ts    # 前端状态管理
```

---

## 如何新增一个可用工具

1. 在 `Tool` 表中插入一条记录（含 `code`、`inputSchema`、`type`、`config`）
2. 在 Domain 的 `config.agentConfig.toolCodes` 数组中添加该 tool code
3. ReAct Agent 下次执行时自动加载并提供给 LLM

无需修改代码，纯配置驱动。
