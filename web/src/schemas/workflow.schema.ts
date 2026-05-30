/**
 * 工作流数据结构定义
 * 定义工作流中节点(WorkflowNode)和连线(WorkflowEdge)的 Zod Schema，
 * 用于 API 数据校验和 TypeScript 类型导出。
 */
import { z } from "zod";

export const workflowNodeSchema = z.object({
  id: z.string(),
  type: z.enum([
    "start",
    "input_parser",
    "agent",
    "multi_agent",
    "rag",
    "tool",
    "skill",
    "mcp_tool",
    "condition",
    "transform",
    "guardrail",
    "approval",
    "output",
    "end",
  ]),
  name: z.string(),
  position: z.object({ x: z.number(), y: z.number() }),
  config: z.record(z.string(), z.unknown()).optional(),
  inputSchema: z.record(z.string(), z.unknown()).optional(),
  outputSchema: z.record(z.string(), z.unknown()).optional(),
});

export const workflowEdgeSchema = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  condition: z.string().optional(),
  mappings: z
    .array(
      z.object({
        from: z.string(),
        to: z.string(),
        transform: z.string().optional(),
      })
    )
    .optional(),
});

export const workflowDefinitionSchema = z.object({
  nodes: z.array(workflowNodeSchema),
  edges: z.array(workflowEdgeSchema),
});

export type WorkflowNode = z.infer<typeof workflowNodeSchema>;
export type WorkflowEdge = z.infer<typeof workflowEdgeSchema>;
export type WorkflowDefinition = z.infer<typeof workflowDefinitionSchema>;
