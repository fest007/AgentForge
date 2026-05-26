/**
 * 垂类(Domain)配置数据结构定义
 * 定义一个垂类的完整配置 Schema，包括：
 * - UI Schema：前台输入表单字段和结果展示区块的定义
 * - Agent 配置：模型、温度等参数
 * - Prompt 配置：系统提示词模板
 * - 工具配置：可用工具列表
 * - 风控配置：Guardrail 规则
 */
import { z } from "zod";

export const inputFieldSchema = z.object({
  key: z.string(),
  label: z.string(),
  type: z.enum([
    "text",
    "textarea",
    "number",
    "select",
    "multiSelect",
    "date",
    "dateRange",
    "switch",
    "slider",
  ]),
  placeholder: z.string().optional(),
  required: z.boolean().optional(),
  options: z
    .array(z.object({ label: z.string(), value: z.string() }))
    .optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  step: z.number().optional(),
  defaultValue: z.unknown().optional(),
});

export const resultBlockSchema = z.object({
  type: z.enum([
    "summary_card",
    "text_block",
    "list_block",
    "table_block",
    "chart_block",
    "timeline_block",
    "json_viewer",
    "action_panel",
    "warning_panel",
  ]),
  title: z.string().optional(),
  dataKey: z.string(),
});

export const uiSchemaSchema = z.object({
  inputPanel: z.array(inputFieldSchema),
  resultBlocks: z.array(resultBlockSchema),
});

export const agentConfigSchema = z.object({
  model: z.string().optional(),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().optional(),
});

export const promptConfigSchema = z.object({
  content: z.string(),
  variables: z.record(z.string(), z.string()).optional(),
});

export const toolConfigItemSchema = z.object({
  toolCode: z.string(),
  enabled: z.boolean().optional(),
});

export const guardrailConfigItemSchema = z.object({
  name: z.string(),
  condition: z.string(),
  action: z.enum(["block", "warn", "require_human_approval"]),
});

export const domainConfigSchema = z.object({
  uiSchema: uiSchemaSchema.optional(),
  agentConfig: agentConfigSchema.optional(),
  promptConfig: promptConfigSchema.optional(),
  toolConfig: z.array(toolConfigItemSchema).optional(),
  guardrailConfig: z.array(guardrailConfigItemSchema).optional(),
});

export type InputFieldSchemaType = z.infer<typeof inputFieldSchema>;
export type ResultBlockSchemaType = z.infer<typeof resultBlockSchema>;
export type UISchemaType = z.infer<typeof uiSchemaSchema>;
export type DomainConfigType = z.infer<typeof domainConfigSchema>;
