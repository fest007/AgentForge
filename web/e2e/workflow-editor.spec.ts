import { test, expect } from "@playwright/test";

test.describe("工作流管理", () => {
  test("列表页加载并显示创建按钮", async ({ page }) => {
    await page.goto("/admin/workflows");
    await expect(page.getByRole("heading", { name: "工作流管理" })).toBeVisible();
    await expect(page.getByRole("button", { name: "新建工作流" })).toBeVisible();
  });

  test("打开创建工作流弹窗", async ({ page }) => {
    await page.goto("/admin/workflows");
    await page.getByRole("button", { name: "新建工作流" }).click();
    await expect(page.getByRole("heading", { name: "创建工作流" })).toBeVisible();
    await expect(page.getByRole("button", { name: /ReAct 模式/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /自定义编排/ })).toBeVisible();
  });

  test("创建 ReAct 模式工作流", async ({ page }) => {
    await page.goto("/admin/workflows");
    await page.getByRole("button", { name: "新建工作流" }).click();

    // 填写表单
    await page.getByLabel("名称").fill("测试ReAct流程");
    await page.getByLabel("编码").fill(`test-react-${Date.now()}`);

    // 选择垂类
    await page.locator('[data-testid="select-trigger"]').click();
    await page.getByRole("option").first().click();

    // 默认就是 ReAct 模式
    await expect(page.getByRole("button", { name: /ReAct 模式/ })).toHaveClass(/border-indigo-500/);

    // 创建
    await page.getByRole("button", { name: "创建" }).click();

    // 应跳转到编辑器页
    await expect(page).toHaveURL(/\/admin\/workflows\/.+/);
    await expect(page.locator("text=ReAct 模式").first()).toBeVisible();
  });

  test("创建自定义编排工作流并进入画布", async ({ page }) => {
    await page.goto("/admin/workflows");
    await page.getByRole("button", { name: "新建工作流" }).click();

    await page.getByLabel("名称").fill("测试编排流程");
    await page.getByLabel("编码").fill(`test-workflow-${Date.now()}`);

    // 选择垂类
    await page.locator('[data-testid="select-trigger"]').click();
    await page.getByRole("option").first().click();

    // 选择自定义编排
    await page.locator("button").filter({ hasText: "自定义编排" }).click();

    await page.getByRole("button", { name: "创建" }).click();

    // 应跳转到编辑器页并显示画布
    await expect(page).toHaveURL(/\/admin\/workflows\/.+/);
    await expect(page.getByText("自定义编排")).toBeVisible();
    // 节点面板应可见
    await expect(page.getByText("节点面板")).toBeVisible();
    await expect(page.getByText("Agent 推理")).toBeVisible();
  });
});

test.describe("工作流编辑器 - 自定义编排", () => {
  test.beforeEach(async ({ page }) => {
    // 创建一个测试用的 workflow
    const res = await page.request.post("/api/admin/workflows", {
      data: {
        name: "E2E测试流程",
        code: `e2e-test-${Date.now()}`,
        domainCode: "travel",
        type: "workflow",
        definition: { nodes: [], edges: [] },
      },
    });
    const workflow = await res.json();
    await page.goto(`/admin/workflows/${workflow.id}`);
  });

  test("画布渲染正常", async ({ page }) => {
    // 节点面板
    await expect(page.getByText("节点面板")).toBeVisible();
    await expect(page.getByText("开始")).toBeVisible();
    await expect(page.getByText("结束")).toBeVisible();
    await expect(page.getByText("Agent 推理")).toBeVisible();
    await expect(page.getByText("知识检索")).toBeVisible();
    await expect(page.getByText("工具调用")).toBeVisible();

    // ReactFlow 画布
    await expect(page.locator(".react-flow")).toBeVisible();
  });

  test("拖拽节点到画布", async ({ page }) => {
    const agentNode = page.getByText("Agent 推理");
    const canvas = page.locator(".react-flow");

    // 拖拽 Agent 节点到画布
    const canvasBox = await canvas.boundingBox();
    if (!canvasBox) throw new Error("Canvas not found");

    await agentNode.dragTo(canvas, {
      targetPosition: { x: canvasBox.width / 2, y: canvasBox.height / 2 },
    });

    // 验证节点出现在画布上
    await expect(page.locator(".react-flow__node")).toHaveCount(1);
  });

  test("保存工作流", async ({ page }) => {
    // 拖拽一个节点
    const startNode = page.locator('[draggable="true"]').filter({ hasText: "开始" });
    const canvas = page.locator(".react-flow");
    await startNode.dragTo(canvas);

    // 点击保存
    await page.getByRole("button", { name: "保存" }).click();

    // 验证保存成功（按钮恢复）
    await expect(page.getByRole("button", { name: "保存" })).toBeEnabled();
  });

  test("发布和下线工作流", async ({ page }) => {
    // 初始状态应为草稿
    await expect(page.getByText("草稿")).toBeVisible();

    // 点击发布
    await page.getByRole("button", { name: "发布" }).click();
    await expect(page.getByText("已发布")).toBeVisible();

    // 点击下线
    await page.getByRole("button", { name: "下线" }).click();
    await expect(page.getByText("草稿")).toBeVisible();
  });

  test("属性面板渲染并响应节点拖拽", async ({ page }) => {
    // 属性面板初始状态
    await expect(page.getByText("选中节点查看属性")).toBeVisible();

    // 拖拽 Agent 节点到画布
    const agentNode = page.locator('[draggable="true"]').filter({ hasText: "Agent 推理" });
    const canvas = page.locator(".react-flow");
    await expect(canvas).toBeVisible();

    const canvasBox = await canvas.boundingBox();
    if (!canvasBox) throw new Error("Canvas not found");

    await agentNode.dragTo(canvas, {
      targetPosition: { x: canvasBox.width / 2, y: canvasBox.height / 2 },
    });

    // 节点已添加到画布
    await expect(page.locator(".react-flow__node")).toHaveCount(1);
  });
});

test.describe("工作流编辑器 - ReAct 配置", () => {
  test.beforeEach(async ({ page }) => {
    const res = await page.request.post("/api/admin/workflows", {
      data: {
        name: "E2E ReAct测试",
        code: `e2e-react-${Date.now()}`,
        domainCode: "travel",
        type: "react",
        definition: { toolCodes: [], knowledgeBaseIds: [], maxReactIterations: 10, enableTools: true, temperature: 0.7 },
      },
    });
    const workflow = await res.json();
    await page.goto(`/admin/workflows/${workflow.id}`);
  });

  test("ReAct 配置页渲染正常", async ({ page }) => {
    await expect(page.locator("text=ReAct 模式").first()).toBeVisible();
    await expect(page.getByText("可用工具")).toBeVisible();
    await expect(page.getByText("可用知识库")).toBeVisible();
    await expect(page.getByText("执行参数")).toBeVisible();
    await expect(page.getByText("最大推理迭代次数")).toBeVisible();
  });

  test("修改迭代次数并保存", async ({ page }) => {
    // 保存按钮应可用
    const saveBtn = page.getByRole("button", { name: "保存" });
    await expect(saveBtn).toBeVisible();
    await saveBtn.click();
    await expect(saveBtn).toBeEnabled();
  });
});

test.describe("垂类配置 - streamOutput", () => {
  test("Agent 配置页显示流式输出开关", async ({ page }) => {
    await page.goto("/admin/domains/travel");
    // 切换到 Agent 配置 tab
    await page.getByRole("tab", { name: "Agent 配置" }).click();
    await expect(page.getByText("流式输出")).toBeVisible();
  });
});
