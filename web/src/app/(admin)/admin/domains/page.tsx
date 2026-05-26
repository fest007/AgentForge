"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useTranslations } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";

interface DomainItem {
  id: string;
  name: string;
  code: string;
  status: string;
  version: number;
  updatedAt: string;
}

const statusLabels: Record<string, string> = {
  enabled: "已启用",
  draft: "草稿",
  disabled: "已禁用",
};

const statusStyles: Record<string, string> = {
  enabled: "bg-green-100 text-green-800",
  draft: "bg-yellow-100 text-yellow-800",
  disabled: "bg-zinc-100 text-zinc-600",
};

export default function DomainsPage() {
  const t = useTranslations("admin");
  const [domains, setDomains] = useState<DomainItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/admin/domains")
      .then(r => r.json())
      .then(setDomains)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-foreground">{t("domains.title")}</h1>
        <Button>{t("domains.create")}</Button>
      </div>

      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>名称</TableHead>
              <TableHead>编码</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>版本</TableHead>
              <TableHead>更新时间</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground py-8">加载中...</TableCell>
              </TableRow>
            )}
            {!loading && domains.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground py-8">暂无垂类配置</TableCell>
              </TableRow>
            )}
            {domains.map((domain) => (
              <TableRow key={domain.code}>
                <TableCell>
                  <Link
                    href={`/admin/domains/${domain.code}`}
                    className="font-medium text-foreground hover:underline"
                  >
                    {domain.name}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground font-mono text-xs">
                  {domain.code}
                </TableCell>
                <TableCell>
                  <Badge className={statusStyles[domain.status] || "bg-zinc-100 text-zinc-600"}>
                    {statusLabels[domain.status] || domain.status}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">v{domain.version}</TableCell>
                <TableCell className="text-muted-foreground">
                  {new Date(domain.updatedAt).toLocaleString("zh-CN")}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
