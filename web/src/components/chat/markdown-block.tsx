"use client"

import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import type { ChatBlockProps } from "./types"

export function MarkdownBlock({ block }: ChatBlockProps) {
  return (
    <div className="markdown-body prose prose-sm prose-zinc dark:prose-invert max-w-none break-words">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>
        {block.content || ""}
      </ReactMarkdown>
      {block.streaming && (
        <span className="inline-block h-4 w-0.5 animate-pulse bg-current ml-0.5 align-middle" />
      )}
    </div>
  )
}
