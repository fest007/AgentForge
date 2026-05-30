/**
 * 前台对话页
 * 用户与 Agent 交互的主界面，根据垂类(domainCode)加载对应配置，
 * 展示动态输入表单、流式对话内容、工具调用轨迹和结构化结果。
 */
"use client"

import { useState, useRef, useEffect, useCallback } from "react"
import { useParams } from "next/navigation"
import { useTranslations } from "@/i18n"
import { chatComponents, type Message } from "@/components/chat"

const domainMeta: Record<string, { nameKey: string; icon: string }> = {
  travel: { nameKey: "domains.travel.name", icon: "✈️" },
  "customer-service": { nameKey: "domains.customerService.name", icon: "🎧" },
  "data-analysis": { nameKey: "domains.dataAnalysis.name", icon: "📊" },
}

export default function AgentRunPage() {
  const params = useParams<{ domainCode: string }>()
  const domainCode = params.domainCode
  const t = useTranslations()
  const meta = domainMeta[domainCode]
  const domainName = meta ? t(meta.nameKey) : domainCode
  const domainIcon = meta?.icon ?? "🤖"

  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState("")
  const [streaming, setStreaming] = useState(false)
  const [threadId, setThreadId] = useState<string | null>(null)

  const scrollRef = useRef<HTMLDivElement>(null)
  const lastUserMsgRef = useRef<HTMLDivElement>(null)
  const userSentRef = useRef(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // 滚动逻辑：agent 回复时自动滚动，直到用户提问到达可视区域顶部时停止
  const scrollToFollow = useCallback(() => {
    const container = scrollRef.current
    const userMsg = lastUserMsgRef.current
    if (!container || !userMsg) return

    const containerRect = container.getBoundingClientRect()
    const userMsgRect = userMsg.getBoundingClientRect()

    // 用户提问已经到达或超过可视区域顶部 → 停止滚动
    if (userMsgRect.top <= containerRect.top) return

    // 否则继续滚到底
    container.scrollTop = container.scrollHeight
  }, [])

  useEffect(() => {
    if (userSentRef.current) {
      // 用户刚发送，smooth 滚到底
      const el = scrollRef.current
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" })
      userSentRef.current = false
    } else if (streaming) {
      scrollToFollow()
    }
  }, [messages, streaming, scrollToFollow])

  function buildHistory(): { role: string; content: string }[] {
    const history: { role: string; content: string }[] = []
    for (const msg of messages) {
      if (msg.role === "user") {
        const text = msg.blocks.map(b => b.content || "").join("")
        if (text) history.push({ role: "user", content: text })
      } else {
        const text = msg.blocks.filter(b => b.component === "markdown").map(b => b.content || "").join("")
        if (text) history.push({ role: "assistant", content: text })
      }
    }
    return history
  }

  async function sendToAgent(userText: string) {
    setStreaming(true)
    const agentMsg: Message = { role: "agent", blocks: [{ component: "markdown", content: "", streaming: true }] }
    setMessages(prev => [...prev, agentMsg])

    // 有 threadId 时由后端从 checkpoint 恢复历史，无需发送 conversationHistory
    const conversationHistory = threadId ? undefined : buildHistory()

    try {
      const res = await fetch("/api/agent/run/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          domainCode,
          userInput: userText,
          ...(conversationHistory && { conversationHistory }),
          ...(threadId && { threadId }),
        }),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setMessages(prev => {
          const copy = [...prev]
          copy[copy.length - 1] = { role: "agent", blocks: [{ component: "markdown", content: data.error || data.detail || "请求失败" }] }
          return copy
        })
        setStreaming(false)
        return
      }

      const reader = res.body?.getReader()
      if (!reader) {
        setMessages(prev => {
          const copy = [...prev]
          copy[copy.length - 1] = { role: "agent", blocks: [{ component: "markdown", content: "无法读取响应流" }] }
          return copy
        })
        setStreaming(false)
        return
      }

      const decoder = new TextDecoder()
      // SSE 必须跨 read() 维护 buffer：data: {...} 可能被 TCP/HTTP chunk 从中间切开，
      // 上一块的尾部留在 buffer 里和下一块拼回来再按 \n 切，最后一段未完成的行
      // 继续留作下次 buffer。同仓 use-agent-stream.ts 用的就是这个写法。
      let buffer = ""
      let mdContent = ""

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split("\n")
        buffer = lines.pop() || ""

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue
          const jsonStr = line.slice(6).trim()
          if (!jsonStr) continue

          try {
            const event = JSON.parse(jsonStr)
            if (event.type === "run_started" && event.threadId) {
              setThreadId(event.threadId)
            } else if (event.type === "token" && event.component === "markdown") {
              mdContent += event.content
              setMessages(prev => {
                const copy = [...prev]
                const last = { ...copy[copy.length - 1] }
                const blocks = [...last.blocks]
                const mdIdx = blocks.findIndex(b => b.component === "markdown")
                if (mdIdx >= 0) {
                  blocks[mdIdx] = { ...blocks[mdIdx], content: mdContent, streaming: true }
                }
                last.blocks = blocks
                copy[copy.length - 1] = last
                return copy
              })
            } else if (event.type === "block") {
              setMessages(prev => {
                const copy = [...prev]
                const last = { ...copy[copy.length - 1] }
                last.blocks = [...last.blocks, { component: event.component, data: event.data }]
                copy[copy.length - 1] = last
                return copy
              })
            }
          } catch {
            // 忽略
          }
        }
      }

      setMessages(prev => {
        const copy = [...prev]
        const last = { ...copy[copy.length - 1] }
        const blocks = last.blocks.map(b =>
          b.component === "markdown" ? { ...b, streaming: false } : b
        )
        if (blocks.length === 1 && blocks[0].component === "markdown" && !blocks[0].content) {
          blocks[0] = { ...blocks[0], content: "Agent 未返回内容" }
        }
        last.blocks = blocks
        copy[copy.length - 1] = last
        return copy
      })
    } catch {
      setMessages(prev => {
        const copy = [...prev]
        copy[copy.length - 1] = { role: "agent", blocks: [{ component: "markdown", content: "运行 Agent 时发生错误" }] }
        return copy
      })
    } finally {
      setStreaming(false)
    }
  }

  function handleSend() {
    const text = input.trim()
    if (!text || streaming) return
    setInput("")
    userSentRef.current = true
    setMessages(prev => [...prev, { role: "user", blocks: [{ component: "markdown", content: text }] }])
    sendToAgent(text)
    // 重置 textarea 高度
    if (textareaRef.current) textareaRef.current.style.height = "auto"
  }

  function handleClarificationAnswer(answer: unknown) {
    const text = String(answer)
    userSentRef.current = true
    setMessages(prev => [...prev, { role: "user", blocks: [{ component: "markdown", content: text }] }])
    sendToAgent(text)
  }

  // textarea 自动增高
  function handleTextareaInput(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setInput(e.target.value)
    const el = e.target
    el.style.height = "auto"
    el.style.height = Math.min(el.scrollHeight, 160) + "px"
  }

  return (
    <div className="relative h-full bg-background">
      {/* 顶部标题 */}
      <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-border/60 px-5 py-3 bg-background">
        <span className="text-lg">{domainIcon}</span>
        <h1 className="text-sm font-medium text-foreground">{domainName}</h1>
      </div>

      {/* 对话区域 */}
      <div ref={scrollRef} className="h-[calc(100%-49px)] overflow-y-auto pb-[140px]">
        {messages.length === 0 && (
          <div className="flex h-full items-center justify-center">
            <div className="text-center space-y-3">
              <p className="text-5xl">{domainIcon}</p>
              <p className="text-sm text-muted-foreground">输入问题开始对话</p>
            </div>
          </div>
        )}

        <div className="mx-auto max-w-2xl px-4 py-6 space-y-5">
          {messages.map((msg, i) => {
            const isLastUser = msg.role === "user" && i === messages.length - 2
            return (
              <div
                key={i}
                ref={isLastUser ? lastUserMsgRef : undefined}
                className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
              >
                {msg.role === "user" ? (
                  <div className="max-w-[75%] rounded-2xl bg-foreground/[0.05] border border-border/50 px-4 py-2.5 text-sm">
                    <p className="whitespace-pre-wrap text-foreground">{msg.blocks[0]?.content}</p>
                  </div>
                ) : (
                  <div className="w-full space-y-2">
                    {msg.blocks.map((block, j) => {
                      const Component = chatComponents[block.component]
                      if (!Component) return null
                      return (
                        <div key={j} className={block.component === "markdown" ? "text-sm leading-relaxed text-foreground" : ""}>
                          <Component block={block} onAction={handleClarificationAnswer} />
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* 底部输入栏 - fixed 定位 */}
      <div className="fixed bottom-0 left-0 right-0 z-20 bg-background/80 backdrop-blur-md px-4 pb-5 pt-3">
        <div className="mx-auto max-w-2xl">
          <div className="relative flex items-end rounded-2xl border border-border/80 bg-background shadow-[0_-2px_20px_rgba(0,0,0,0.06)] transition-shadow focus-within:shadow-[0_-2px_30px_rgba(0,0,0,0.1)] focus-within:border-border">
            <textarea
              ref={textareaRef}
              placeholder={t("front.inputPlaceholder")}
              className="flex-1 resize-none bg-transparent px-4 py-3 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground/70 outline-none min-h-[44px] max-h-[160px]"
              rows={1}
              value={input}
              onChange={handleTextareaInput}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault()
                  handleSend()
                }
              }}
            />
            <div className="flex items-center pr-2 pb-2">
              <button
                onClick={handleSend}
                disabled={!input.trim() || streaming}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-foreground text-background transition-all hover:bg-foreground/90 disabled:opacity-30 disabled:cursor-not-allowed"
              >
                {streaming ? (
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
                    <rect x="6" y="6" width="12" height="12" rx="2" />
                  </svg>
                ) : (
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 10.5L12 3m0 0l7.5 7.5M12 3v18" />
                  </svg>
                )}
              </button>
            </div>
          </div>
          <p className="mt-2 text-center text-[11px] text-muted-foreground/60">
            Enter 发送 · Shift+Enter 换行
          </p>
        </div>
      </div>
    </div>
  )
}
