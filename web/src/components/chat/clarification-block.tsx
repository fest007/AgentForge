"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from "@/components/ui/card"
import type { ChatBlockProps, ClarificationData } from "./types"

export function ClarificationBlock({ block, onAction }: ChatBlockProps) {
  // 所有 Hook 必须在任何条件 return 之前调用（react-hooks/rules-of-hooks）。
  // 之前的版本先 `if (!data) return null` 再 useState，遇到同一组件实例先没数据
  // 后来到的渲染序列就会触发 Hook 顺序错位，eslint 也已经报过。
  const [selections, setSelections] = useState<Record<string, string>>({})
  const [freeText, setFreeText] = useState("")
  const [submitted, setSubmitted] = useState(false)

  const data = block.data as ClarificationData | undefined
  if (!data?.questions?.length) return null

  const isSingle = data.questions.length === 1

  function handleOption(qId: string, option: string) {
    if (submitted) return
    if (isSingle) {
      setSubmitted(true)
      onAction?.(option)
      return
    }
    setSelections(prev => ({ ...prev, [qId]: option }))
  }

  function handleSubmit() {
    if (submitted) return
    const parts: string[] = []
    for (const q of data!.questions) {
      if (selections[q.id]) {
        parts.push(`${q.label}: ${selections[q.id]}`)
      }
    }
    if (freeText.trim()) parts.push(freeText.trim())
    if (parts.length > 0) {
      setSubmitted(true)
      onAction?.(parts.join("\n"))
    }
  }

  function handleFreeTextSubmit() {
    if (submitted || !freeText.trim()) return
    setSubmitted(true)
    onAction?.(freeText.trim())
  }

  return (
    <Card className={`mt-3 border-primary/10 shadow-sm ${submitted ? "opacity-60" : ""}`}>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-medium flex items-center gap-2">
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-xs">?</span>
          需要补充一些信息
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 pb-3">
        {data.questions.map((q) => (
          <div key={q.id} className="space-y-2">
            <p className="text-sm text-foreground">{q.label}</p>
            <div className="flex flex-wrap gap-2">
              {q.options.map((opt) => (
                <Button
                  key={opt}
                  variant={selections[q.id] === opt ? "default" : "outline"}
                  size="sm"
                  disabled={submitted}
                  onClick={() => handleOption(q.id, opt)}
                  className="text-xs h-8"
                >
                  {opt}
                </Button>
              ))}
            </div>
          </div>
        ))}
      </CardContent>
      {(data.freeTextPlaceholder || !isSingle) && (
        <CardFooter className="gap-2 pt-0">
          {data.freeTextPlaceholder && (
            <Input
              placeholder={data.freeTextPlaceholder}
              value={freeText}
              onChange={(e) => setFreeText(e.target.value)}
              disabled={submitted}
              className="flex-1 h-8 text-sm"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  handleFreeTextSubmit()
                }
              }}
            />
          )}
          {!isSingle && (
            <Button
              size="sm"
              disabled={submitted || (Object.keys(selections).length === 0 && !freeText.trim())}
              onClick={handleSubmit}
              className="h-8"
            >
              确认
            </Button>
          )}
        </CardFooter>
      )}
    </Card>
  )
}
