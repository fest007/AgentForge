"use client";

/** 文档面板：上传新文档、列出已有文档、删除/重建索引。 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DocumentStatusBadge } from "./status-badge";
import type { DocumentSummary } from "./types";

interface Props {
  kbId: string;
  onChanged?: () => void;
}

const ACCEPT = ".pdf,.docx,.txt,.md,.markdown,.csv";

export function DocumentsPanel({ kbId, onChanged }: Props) {
  const [docs, setDocs] = useState<DocumentSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`/api/admin/knowledge-bases/${kbId}/documents`);
      const data = await r.json();
      setDocs(Array.isArray(data) ? data : []);
    } catch {
      setDocs([]);
    } finally {
      setLoading(false);
    }
  }, [kbId]);

  useEffect(() => {
    void (async () => { await refresh(); })();
  }, [refresh]);

  return (
    <div className="space-y-4">
      <UploadField
        kbId={kbId}
        title={title}
        setTitle={setTitle}
        fileRef={fileRef}
        uploading={uploading}
        setUploading={setUploading}
        error={error}
        setError={setError}
        onDone={async () => {
          await refresh();
          onChanged?.();
        }}
      />
      <DocsList docs={docs} loading={loading} kbId={kbId} onChanged={refresh} />
    </div>
  );
}

function UploadField(props: {
  kbId: string;
  title: string;
  setTitle: (v: string) => void;
  fileRef: React.RefObject<HTMLInputElement | null>;
  uploading: boolean;
  setUploading: (v: boolean) => void;
  error: string | null;
  setError: (v: string | null) => void;
  onDone: () => Promise<void>;
}) {
  const { kbId, title, setTitle, fileRef, uploading, setUploading, error, setError, onDone } = props;

  async function submit() {
    setError(null);
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError("请选择文件");
      return;
    }
    const fd = new FormData();
    fd.append("file", file);
    if (title.trim()) fd.append("title", title.trim());

    setUploading(true);
    try {
      const r = await fetch(`/api/admin/knowledge-bases/${kbId}/documents`, {
        method: "POST",
        body: fd,
      });
      const data = await r.json();
      if (!r.ok) {
        setError(data?.detail || data?.error || "上传失败");
      } else {
        setTitle("");
        if (fileRef.current) fileRef.current.value = "";
        await onDone();
      }
    } catch (e) {
      setError(`上传失败: ${e}`);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="rounded-md border p-3 space-y-3">
      <div className="space-y-1">
        <Label className="text-xs">文档标题（可选，默认使用文件名）</Label>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="如：产品使用手册" />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">选择文件（{ACCEPT}）</Label>
        <input ref={fileRef} type="file" accept={ACCEPT} className="block w-full text-sm" />
      </div>
      {error && <p className="text-xs text-rose-600">{error}</p>}
      <Button size="sm" onClick={submit} disabled={uploading}>
        {uploading ? "解析并入库中..." : "上传并摄取"}
      </Button>
    </div>
  );
}

function DocsList(props: {
  docs: DocumentSummary[];
  loading: boolean;
  kbId: string;
  onChanged: () => Promise<void>;
}) {
  const { docs, loading, kbId, onChanged } = props;

  async function reindex(docId: string) {
    await fetch(`/api/admin/knowledge-bases/${kbId}/documents/${docId}/reindex`, {
      method: "POST",
    });
    await onChanged();
  }

  async function remove(docId: string) {
    if (!confirm("确认删除该文档及其所有 chunk？")) return;
    await fetch(`/api/admin/knowledge-bases/${kbId}/documents/${docId}`, {
      method: "DELETE",
    });
    await onChanged();
  }

  if (loading) return <p className="text-xs text-muted-foreground">加载中...</p>;
  if (docs.length === 0) return <p className="text-xs text-muted-foreground">暂无文档</p>;

  return (
    <ul className="space-y-2">
      {docs.map((d) => (
        <li key={d.id} className="rounded-md border p-3 text-sm space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-foreground truncate" title={d.title}>{d.title}</span>
            <DocumentStatusBadge status={d.status} />
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{d.sourceType.toUpperCase()} · {d.chunkCount} 块 · {new Date(d.createdAt).toLocaleString()}</span>
            <div className="flex gap-2">
              <Button size="xs" variant="outline" onClick={() => reindex(d.id)}>重建</Button>
              <Button size="xs" variant="destructive" onClick={() => remove(d.id)}>删除</Button>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
