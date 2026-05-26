import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  // Seed Domains
  const travelDomain = await prisma.domain.upsert({
    where: { code: "travel" },
    update: {},
    create: {
      name: "Travel Planning",
      code: "travel",
      description:
        "AI-powered travel itinerary planning with budget optimization and route suggestions",
      icon: "✈️",
      status: "enabled",
      config: {
        uiSchema: {
          inputPanel: [
            {
              key: "destination",
              label: "Destination",
              type: "text",
              placeholder: "e.g. Tokyo, Paris, New York",
              required: true,
            },
            {
              key: "days",
              label: "Duration (days)",
              type: "number",
              placeholder: "5",
              required: true,
              min: 1,
              max: 30,
            },
            {
              key: "budget",
              label: "Budget",
              type: "number",
              placeholder: "8000",
            },
            {
              key: "interests",
              label: "Interests",
              type: "text",
              placeholder: "e.g. food, culture, nature",
            },
          ],
          resultBlocks: [
            { type: "summary_card", title: "Trip Overview", dataKey: "overview" },
            { type: "timeline_block", title: "Daily Itinerary", dataKey: "itinerary" },
            { type: "table_block", title: "Budget Breakdown", dataKey: "budget" },
            { type: "warning_panel", title: "Travel Tips", dataKey: "warnings" },
          ],
        },
        agentConfig: {
          model: "gpt-4o-mini",
          temperature: 0.7,
        },
        promptConfig: {
          content: `你是一位专业的旅行规划师。根据用户的需求（目的地、天数、预算、兴趣），为用户制定详细的旅行计划。

要求：
- 按天规划行程活动
- 考虑预算限制
- 匹配用户兴趣
- 包含实用建议和注意事项
- 用自然语言回复，条理清晰`,
        },
        toolConfig: [
          { toolCode: "search_attractions", enabled: true },
          { toolCode: "estimate_budget", enabled: true },
        ],
        guardrailConfig: [],
      },
    },
  });

  const csDomain = await prisma.domain.upsert({
    where: { code: "customer-service" },
    update: {},
    create: {
      name: "Customer Service",
      code: "customer-service",
      description:
        "Intelligent customer service agent for issue resolution and ticket management",
      icon: "🎧",
      status: "enabled",
      config: {
        uiSchema: {
          inputPanel: [
            {
              key: "issue",
              label: "Issue Description",
              type: "textarea",
              placeholder: "Describe the customer's issue...",
              required: true,
            },
            {
              key: "orderId",
              label: "Order ID",
              type: "text",
              placeholder: "ORD-XXXXX",
            },
            {
              key: "priority",
              label: "Priority",
              type: "select",
              options: [
                { label: "Low", value: "low" },
                { label: "Medium", value: "medium" },
                { label: "High", value: "high" },
                { label: "Urgent", value: "urgent" },
              ],
            },
          ],
          resultBlocks: [
            { type: "summary_card", title: "Issue Analysis", dataKey: "analysis" },
            { type: "text_block", title: "Resolution Suggestion", dataKey: "resolution" },
            { type: "text_block", title: "Reply Template", dataKey: "replyTemplate" },
            { type: "list_block", title: "Action Items", dataKey: "actions" },
          ],
        },
        agentConfig: {
          model: "gpt-4o-mini",
          temperature: 0.5,
        },
        promptConfig: {
          content: `你是一位智能客服助手。分析客户的问题，提供解决方案。

要求：
1. 分析问题类别和严重程度
2. 找出根本原因
3. 给出解决步骤
4. 提供客户回复模板
5. 列出内部跟进事项

语气专业、有同理心、以解决问题为导向。用自然语言回复。`,
        },
        toolConfig: [
          { toolCode: "get_order_status", enabled: true },
          { toolCode: "get_refund_status", enabled: true },
          { toolCode: "search_faq", enabled: true },
        ],
        guardrailConfig: [
          {
            name: "Escalation check",
            condition: "severity === 'critical'",
            action: "require_human_approval",
          },
        ],
      },
    },
  });

  const dataDomain = await prisma.domain.upsert({
    where: { code: "data-analysis" },
    update: {},
    create: {
      name: "Data Analysis",
      code: "data-analysis",
      description:
        "AI data analyst for metrics monitoring, anomaly detection, and insight generation",
      icon: "📊",
      status: "enabled",
      config: {
        uiSchema: {
          inputPanel: [
            {
              key: "question",
              label: "Analysis Question",
              type: "textarea",
              placeholder: "e.g. Why did new user signups drop last week?",
              required: true,
            },
            {
              key: "timeRange",
              label: "Time Range",
              type: "select",
              options: [
                { label: "Last 7 days", value: "7d" },
                { label: "Last 14 days", value: "14d" },
                { label: "Last 30 days", value: "30d" },
                { label: "Last 90 days", value: "90d" },
              ],
            },
            {
              key: "metrics",
              label: "Focus Metrics",
              type: "text",
              placeholder: "e.g. DAU, conversion rate, revenue",
            },
          ],
          resultBlocks: [
            { type: "summary_card", title: "Key Metrics", dataKey: "metrics" },
            { type: "text_block", title: "Analysis", dataKey: "analysis" },
            { type: "list_block", title: "Possible Causes", dataKey: "causes" },
            { type: "list_block", title: "Recommendations", dataKey: "recommendations" },
          ],
        },
        agentConfig: {
          model: "gpt-4o-mini",
          temperature: 0.3,
        },
        promptConfig: {
          content: `你是一位数据分析师助手。针对用户提出的业务指标问题，提供结构化的分析洞察。

要求：
1. 列出关键指标数值和趋势
2. 识别异常点
3. 分析可能的原因
4. 给出可执行的建议

以数据为依据，精确、可操作。用自然语言回复。`,
        },
        toolConfig: [
          { toolCode: "query_metrics", enabled: true },
          { toolCode: "detect_anomalies", enabled: true },
        ],
        guardrailConfig: [],
      },
    },
  });

  // Seed Tools
  const tools = [
    {
      name: "Search Attractions",
      code: "search_attractions",
      type: "database_query",
      description: "Search for tourist attractions by city, tags, and budget",
      inputSchema: {
        type: "object",
        properties: {
          city: { type: "string" },
          tags: { type: "array", items: { type: "string" } },
          maxPrice: { type: "number" },
        },
      },
      outputSchema: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            rating: { type: "number" },
            price: { type: "number" },
          },
        },
      },
      config: {
        mockResponse: [
          { name: "Senso-ji Temple", rating: 4.5, price: 0, category: "culture" },
          { name: "Tsukiji Market", rating: 4.7, price: 2000, category: "food" },
          { name: "Akihabara", rating: 4.3, price: 0, category: "anime" },
        ],
      },
      riskLevel: "low",
    },
    {
      name: "Estimate Budget",
      code: "estimate_budget",
      type: "function",
      description: "Calculate estimated travel budget based on destination and duration",
      inputSchema: {
        type: "object",
        properties: {
          destination: { type: "string" },
          days: { type: "number" },
          style: { type: "string" },
        },
      },
      config: {
        mockResponse: {
          accommodation: 35000,
          food: 15000,
          transport: 8000,
          activities: 12000,
          total: 70000,
        },
      },
      riskLevel: "low",
    },
    {
      name: "Get Order Status",
      code: "get_order_status",
      type: "http_api",
      description: "Query order status by order ID",
      inputSchema: {
        type: "object",
        properties: { orderId: { type: "string" } },
        required: ["orderId"],
      },
      config: {
        mockResponse: {
          orderId: "ORD-12345",
          status: "shipped",
          trackingNumber: "SF1234567890",
          estimatedDelivery: "2024-03-15",
        },
      },
      riskLevel: "low",
    },
    {
      name: "Get Refund Status",
      code: "get_refund_status",
      type: "http_api",
      description: "Query refund processing status",
      inputSchema: {
        type: "object",
        properties: { orderId: { type: "string" } },
        required: ["orderId"],
      },
      config: {
        mockResponse: {
          refundId: "REF-001",
          status: "processing",
          amount: 299.0,
          expectedDate: "2024-03-20",
        },
      },
      riskLevel: "medium",
    },
    {
      name: "Search FAQ",
      code: "search_faq",
      type: "database_query",
      description: "Search FAQ knowledge base for relevant answers",
      inputSchema: {
        type: "object",
        properties: { query: { type: "string" } },
      },
      config: {
        mockResponse: [
          { question: "How to request a refund?", answer: "Go to Orders > Select Order > Request Refund" },
          { question: "Refund processing time?", answer: "3-5 business days after approval" },
        ],
      },
      riskLevel: "low",
    },
    {
      name: "Query Metrics",
      code: "query_metrics",
      type: "database_query",
      description: "Query business metrics from data warehouse",
      inputSchema: {
        type: "object",
        properties: {
          metric: { type: "string" },
          timeRange: { type: "string" },
          dimensions: { type: "array", items: { type: "string" } },
        },
      },
      config: {
        mockResponse: {
          dau: [12500, 12300, 11800, 11200, 10900, 11100, 11500],
          dates: ["03-01", "03-02", "03-03", "03-04", "03-05", "03-06", "03-07"],
          change: -8.0,
        },
      },
      riskLevel: "low",
    },
    {
      name: "Detect Anomalies",
      code: "detect_anomalies",
      type: "function",
      description: "Detect anomalies in time series data",
      inputSchema: {
        type: "object",
        properties: {
          data: { type: "array", items: { type: "number" } },
          threshold: { type: "number" },
        },
      },
      config: {
        mockResponse: {
          anomalies: [{ date: "03-04", value: 11200, expected: 12400, deviation: -9.7 }],
          severity: "medium",
        },
      },
      riskLevel: "low",
    },
    {
      name: "Escalate Ticket",
      code: "escalate_ticket",
      type: "function",
      description: "Escalate a customer service ticket to human agent",
      inputSchema: {
        type: "object",
        properties: {
          ticketId: { type: "string" },
          reason: { type: "string" },
          priority: { type: "string" },
        },
      },
      riskLevel: "high",
      requireApproval: true,
    },
  ];

  for (const tool of tools) {
    await prisma.tool.upsert({
      where: { code: tool.code },
      update: {},
      create: {
        name: tool.name,
        code: tool.code,
        type: tool.type,
        description: tool.description || null,
        inputSchema: tool.inputSchema,
        outputSchema: tool.outputSchema || {},
        config: tool.config || {},
        riskLevel: tool.riskLevel || "low",
        requireApproval: tool.requireApproval || false,
      },
    });
  }

  // Seed Prompts
  const prompts = [
    {
      name: "旅行规划师系统提示词",
      code: "travel-planner-system",
      domainId: travelDomain.id,
      content: `你是一位专业的旅行规划师 AI 助手。

根据用户的旅行需求（目的地、天数、预算、兴趣），制定全面的旅行计划。

要求：
- 按天规划活动
- 考虑预算限制
- 匹配用户兴趣
- 包含实用建议和注意事项

用自然语言回复，条理清晰，分段展示。`,
      variables: { domainName: "旅行规划", availableTools: "search_attractions, estimate_budget" },
    },
    {
      name: "智能客服系统提示词",
      code: "customer-service-system",
      domainId: csDomain.id,
      content: `你是一位智能客服 AI 助手。

分析客户的问题并提供：
1. 问题分类和严重程度评估
2. 根本原因分析
3. 解决步骤
4. 客户回复模板
5. 内部跟进事项

语气专业、有同理心、以解决问题为导向。用自然语言回复。`,
      variables: { domainName: "智能客服", availableTools: "get_order_status, get_refund_status, search_faq" },
    },
    {
      name: "数据分析师系统提示词",
      code: "data-analyst-system",
      domainId: dataDomain.id,
      content: `你是一位数据分析师 AI 助手。

针对业务指标问题，提供结构化分析：
1. 关键指标数值和趋势
2. 异常识别
3. 根因假设
4. 可执行建议

以数据为依据，精确、可操作。用自然语言回复。`,
      variables: { domainName: "数据分析", availableTools: "query_metrics, detect_anomalies" },
    },
  ];

  for (const prompt of prompts) {
    await prisma.prompt.upsert({
      where: { id: prompt.code },
      update: {},
      create: {
        name: prompt.name,
        code: prompt.code,
        domainId: prompt.domainId,
        content: prompt.content,
        variables: prompt.variables,
        status: "published",
      },
    });
  }

  // Seed a sample workflow for travel domain
  await prisma.workflowDefinition.create({
    data: {
      domainCode: "travel",
      name: "Travel Planning Workflow",
      code: "travel-planning-v1",
      type: "front",
      version: 1,
      status: "published",
      definition: {
        nodes: [
          { id: "start", type: "start", name: "Start", position: { x: 250, y: 0 }, config: {} },
          { id: "agent_plan", type: "agent", name: "Travel Planner", position: { x: 250, y: 150 }, config: { systemPrompt: "You are a travel planner. Create a detailed itinerary based on user input. Output JSON." } },
          { id: "output", type: "output", name: "Output", position: { x: 250, y: 300 }, config: {} },
          { id: "end", type: "end", name: "End", position: { x: 250, y: 450 }, config: {} },
        ],
        edges: [
          { id: "e1", source: "start", target: "agent_plan", mappings: [] },
          { id: "e2", source: "agent_plan", target: "output", mappings: [] },
          { id: "e3", source: "output", target: "end", mappings: [] },
        ],
      },
    },
  });

  // Seed default LLM provider
  await prisma.llmProvider.upsert({
    where: { code: "openai" },
    update: {},
    create: {
      name: "OpenAI",
      code: "openai",
      apiKey: process.env.OPENAI_API_KEY || "sk-placeholder",
      baseUrl: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
      model: "gpt-4o",
      isDefault: true,
    },
  });

  console.log("Seed completed successfully!");
  console.log(`  - Domains: ${[travelDomain.code, csDomain.code, dataDomain.code].join(", ")}`);
  console.log(`  - Tools: ${tools.length}`);
  console.log(`  - Prompts: ${prompts.length}`);
  console.log(`  - LLM Providers: 1 (OpenAI default)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
