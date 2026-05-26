"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export interface ResultBlockSchema {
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

interface DynamicResultRendererProps {
  blocks: ResultBlockSchema[];
  data: Record<string, unknown>;
}

export function DynamicResultRenderer({
  blocks,
  data,
}: DynamicResultRendererProps) {
  return (
    <div className="space-y-4">
      {blocks.map((block, idx) => (
        <ResultBlock key={idx} block={block} data={data[block.dataKey]} />
      ))}
    </div>
  );
}

function ResultBlock({
  block,
  data,
}: {
  block: ResultBlockSchema;
  data: unknown;
}) {
  switch (block.type) {
    case "summary_card":
      return <SummaryCard title={block.title} data={data} />;
    case "text_block":
      return <TextBlock title={block.title} data={data} />;
    case "list_block":
      return <ListBlock title={block.title} data={data} />;
    case "table_block":
      return <TableBlock title={block.title} data={data} />;
    case "json_viewer":
      return <JsonViewer title={block.title} data={data} />;
    case "warning_panel":
      return <WarningPanel title={block.title} data={data} />;
    case "timeline_block":
      return <TimelineBlock title={block.title} data={data} />;
    default:
      return <TextBlock title={block.title} data={data} />;
  }
}

function SummaryCard({ title, data }: { title?: string; data: unknown }) {
  const items = data as Record<string, string | number> | null;
  if (!items) return null;
  return (
    <Card>
      {title && (
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">{title}</CardTitle>
        </CardHeader>
      )}
      <CardContent className="grid grid-cols-2 gap-3">
        {Object.entries(items).map(([key, value]) => (
          <div key={key}>
            <p className="text-xs text-zinc-500">{key}</p>
            <p className="text-sm font-medium text-zinc-900">{String(value)}</p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function TextBlock({ title, data }: { title?: string; data: unknown }) {
  return (
    <Card>
      {title && (
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">{title}</CardTitle>
        </CardHeader>
      )}
      <CardContent>
        <p className="text-sm text-zinc-700 whitespace-pre-wrap">
          {String(data || "")}
        </p>
      </CardContent>
    </Card>
  );
}

function ListBlock({ title, data }: { title?: string; data: unknown }) {
  const items = Array.isArray(data) ? data : [];
  return (
    <Card>
      {title && (
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">{title}</CardTitle>
        </CardHeader>
      )}
      <CardContent>
        <ul className="space-y-1.5">
          {items.map((item, i) => (
            <li key={i} className="flex items-start gap-2 text-sm text-zinc-700">
              <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 mt-1.5 flex-shrink-0" />
              {typeof item === "string" ? item : JSON.stringify(item)}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function TableBlock({ title, data }: { title?: string; data: unknown }) {
  const rows = Array.isArray(data) ? data : [];
  if (rows.length === 0) return null;
  const columns = Object.keys(rows[0]);
  return (
    <Card>
      {title && (
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">{title}</CardTitle>
        </CardHeader>
      )}
      <CardContent className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map((col) => (
                <TableHead key={col} className="text-xs">
                  {col}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row: Record<string, unknown>, i: number) => (
              <TableRow key={i}>
                {columns.map((col) => (
                  <TableCell key={col} className="text-sm">
                    {String(row[col] ?? "")}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function JsonViewer({ title, data }: { title?: string; data: unknown }) {
  return (
    <Card>
      {title && (
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">{title}</CardTitle>
        </CardHeader>
      )}
      <CardContent>
        <pre className="text-xs bg-zinc-50 border border-zinc-200 rounded-md p-3 overflow-auto max-h-64 font-mono">
          {JSON.stringify(data, null, 2)}
        </pre>
      </CardContent>
    </Card>
  );
}

function WarningPanel({ title, data }: { title?: string; data: unknown }) {
  const messages = Array.isArray(data) ? data : [data];
  return (
    <Card className="border-amber-200 bg-amber-50">
      <CardContent className="py-3">
        <div className="flex items-start gap-2">
          <svg
            className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
            />
          </svg>
          <div>
            {title && (
              <p className="text-sm font-medium text-amber-800">{title}</p>
            )}
            {messages.map((msg, i) => (
              <p key={i} className="text-sm text-amber-700">
                {String(msg)}
              </p>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function TimelineBlock({ title, data }: { title?: string; data: unknown }) {
  const items = Array.isArray(data) ? data : [];
  return (
    <Card>
      {title && (
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">{title}</CardTitle>
        </CardHeader>
      )}
      <CardContent>
        <div className="space-y-3">
          {items.map((item: { time?: string; title?: string; description?: string }, i: number) => (
            <div key={i} className="flex gap-3">
              <div className="flex flex-col items-center">
                <div className="w-2 h-2 rounded-full bg-indigo-500 mt-1.5" />
                {i < items.length - 1 && (
                  <div className="w-px flex-1 bg-zinc-200 mt-1" />
                )}
              </div>
              <div className="pb-3">
                {item.time && (
                  <p className="text-xs text-zinc-500">{item.time}</p>
                )}
                <p className="text-sm font-medium text-zinc-900">
                  {item.title || String(item)}
                </p>
                {item.description && (
                  <p className="text-xs text-zinc-600">{item.description}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
