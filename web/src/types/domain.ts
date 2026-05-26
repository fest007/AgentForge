export interface Domain {
  id: string;
  name: string;
  code: string;
  description: string | null;
  icon: string | null;
  status: "draft" | "enabled" | "disabled";
  config: DomainConfig;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface DomainConfig {
  uiSchema?: UISchema;
  agentConfig?: AgentConfig;
  promptConfig?: PromptConfig;
  toolConfig?: ToolConfigItem[];
  guardrailConfig?: GuardrailConfigItem[];
}

export interface UISchema {
  inputPanel: InputField[];
  resultBlocks: ResultBlock[];
}

export interface InputField {
  key: string;
  label: string;
  type:
    | "text"
    | "textarea"
    | "number"
    | "select"
    | "multiSelect"
    | "date"
    | "dateRange"
    | "switch"
    | "slider";
  placeholder?: string;
  required?: boolean;
  options?: { label: string; value: string }[];
}

export interface ResultBlock {
  type:
    | "summary_card"
    | "text_block"
    | "list_block"
    | "table_block"
    | "chart_block"
    | "timeline_block"
    | "json_viewer"
    | "action_panel"
    | "warning_panel";
  title?: string;
  dataKey: string;
}

export interface AgentConfig {
  model: string;
  temperature: number;
  maxTokens?: number;
}

export interface PromptConfig {
  content: string;
  variables?: Record<string, string>;
}

export interface ToolConfigItem {
  toolCode: string;
  enabled: boolean;
}

export interface GuardrailConfigItem {
  name: string;
  condition: string;
  action: "block" | "warn" | "require_human_approval";
}
