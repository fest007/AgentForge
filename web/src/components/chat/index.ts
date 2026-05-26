import type { ComponentType } from "react"
import { MarkdownBlock } from "./markdown-block"
import { ClarificationBlock } from "./clarification-block"
import type { ChatBlockProps } from "./types"

export const chatComponents: Record<string, ComponentType<ChatBlockProps>> = {
  markdown: MarkdownBlock,
  clarification: ClarificationBlock,
}

export { MarkdownBlock, ClarificationBlock }
export type { Message, MessageBlock, ChatBlockProps, ClarificationData } from "./types"
