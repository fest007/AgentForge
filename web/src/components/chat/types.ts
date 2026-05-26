export interface ClarificationQuestion {
  id: string
  label: string
  options: string[]
}

export interface ClarificationData {
  questions: ClarificationQuestion[]
  freeTextPlaceholder?: string
}

export interface MessageBlock {
  component: string
  content?: string
  data?: ClarificationData | Record<string, unknown>
  streaming?: boolean
}

export interface Message {
  role: "user" | "agent"
  blocks: MessageBlock[]
}

export interface ChatBlockProps {
  block: MessageBlock
  onAction?: (payload: unknown) => void
}
