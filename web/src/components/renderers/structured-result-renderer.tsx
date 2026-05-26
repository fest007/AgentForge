"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

interface StructuredResultRendererProps {
  data: Record<string, unknown>
}

export function StructuredResultRenderer({ data }: StructuredResultRendererProps) {
  if (data.text && Object.keys(data).length === 1) {
    return (
      <Card>
        <CardContent>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{String(data.text)}</p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      {Object.entries(data).map(([key, value]) => (
        <AutoBlock key={key} label={key} value={value} />
      ))}
    </div>
  )
}

function AutoBlock({ label, value }: { label: string; value: unknown }) {
  if (value === null || value === undefined) return null

  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return <ScalarBlock label={label} value={value} />
  }

  if (Array.isArray(value)) {
    if (value.length === 0) return null
    const first = value[0]
    if (typeof first === "object" && first !== null && !Array.isArray(first)) {
      const keys = Object.keys(first)
      if (keys.some(k => ["time", "date", "day", "日期", "时间"].includes(k.toLowerCase()))) {
        return <TimelineArrayBlock label={label} items={value as Record<string, unknown>[]} />
      }
      return <TableArrayBlock label={label} items={value as Record<string, unknown>[]} />
    }
    return <SimpleListBlock label={label} items={value} />
  }

  if (typeof value === "object") {
    const obj = value as Record<string, unknown>
    const keys = Object.keys(obj)

    const allScalar = keys.every(k => typeof obj[k] === "string" || typeof obj[k] === "number" || typeof obj[k] === "boolean")
    if (allScalar && keys.length <= 8) {
      return <KVCardBlock label={label} data={obj} />
    }

    return <NestedObjectBlock label={label} data={obj} />
  }

  return null
}

function formatLabel(key: string): string {
  return key
    .replace(/([A-Z])/g, " $1")
    .replace(/[_-]/g, " ")
    .replace(/^\w/, c => c.toUpperCase())
    .trim()
}

function ScalarBlock({ label, value }: { label: string; value: string | number | boolean }) {
  return (
    <Card size="sm">
      <CardContent className="flex items-center justify-between">
        <span className="text-sm text-muted-foreground">{formatLabel(label)}</span>
        <span className="text-sm font-medium">{String(value)}</span>
      </CardContent>
    </Card>
  )
}

function KVCardBlock({ label, data }: { label: string; data: Record<string, unknown> }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">{formatLabel(label)}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-x-6 gap-y-2">
          {Object.entries(data).map(([k, v]) => (
            <div key={k} className="flex flex-col">
              <span className="text-xs text-muted-foreground">{formatLabel(k)}</span>
              <span className="text-sm font-medium">{String(v)}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
function SimpleListBlock({ label, items }: { label: string; items: unknown[] }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">{formatLabel(label)}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="space-y-1.5">
          {items.map((item, i) => (
            <li key={i} className="flex items-start gap-2 text-sm">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/60" />
              <span>{typeof item === "string" ? item : JSON.stringify(item)}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

function TimelineArrayBlock({ label, items }: { label: string; items: Record<string, unknown>[] }) {
  const timeKey = Object.keys(items[0]).find(k =>
    ["time", "date", "day", "日期", "时间"].includes(k.toLowerCase())
  ) || Object.keys(items[0])[0]

  const titleKey = Object.keys(items[0]).find(k =>
    ["title", "name", "activity", "活动", "标题", "地点", "location"].includes(k.toLowerCase())
  )

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">{formatLabel(label)}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {items.map((item, i) => {
            const time = String(item[timeKey] || "")
            const title = titleKey ? String(item[titleKey] || "") : ""
            const rest = Object.entries(item).filter(([k]) => k !== timeKey && k !== titleKey)
            return (
              <div key={i} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <div className="mt-1 h-2.5 w-2.5 rounded-full border-2 border-primary bg-background" />
                  {i < items.length - 1 && <div className="mt-1 w-px flex-1 bg-border" />}
                </div>
                <div className="flex-1 pb-3">
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="text-xs">{time}</Badge>
                    {title && <span className="text-sm font-medium">{title}</span>}
                  </div>
                  {rest.length > 0 && (
                    <div className="mt-1 space-y-0.5">
                      {rest.map(([k, v]) => (
                        <p key={k} className="text-xs text-muted-foreground">
                          <span className="font-medium">{formatLabel(k)}:</span>{" "}
                          {typeof v === "object" ? JSON.stringify(v) : String(v)}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}
function TableArrayBlock({ label, items }: { label: string; items: Record<string, unknown>[] }) {
  const columns = Object.keys(items[0])
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">{formatLabel(label)}</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                {columns.map(col => (
                  <TableHead key={col} className="text-xs whitespace-nowrap">
                    {formatLabel(col)}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((row, i) => (
                <TableRow key={i}>
                  {columns.map(col => (
                    <TableCell key={col} className="text-sm">
                      {typeof row[col] === "object"
                        ? JSON.stringify(row[col])
                        : String(row[col] ?? "")}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  )
}

function NestedObjectBlock({ label, data }: { label: string; data: Record<string, unknown> }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">{formatLabel(label)}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {Object.entries(data).map(([key, value]) => (
            <AutoBlock key={key} label={key} value={value} />
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
