"use client";

import { useTranslations } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";

const approvals = {
  pending: [
    { id: "apr-001", title: "酒店预订 - 东京君悦", domain: "travel", reason: "高额交易（¥16,800）需人工审核", created: "2026-05-20 09:15" },
    { id: "apr-002", title: "客户数据导出请求", domain: "customer-service", reason: "数据库查询涉及 PII 字段", created: "2026-05-20 08:42" },
    { id: "apr-003", title: "批量邮件通知", domain: "customer-service", reason: "批量操作影响 150+ 收件人", created: "2026-05-19 16:30" },
  ],
  approved: [
    { id: "apr-004", title: "机票预订 - 上海→东京", domain: "travel", reason: "交易金额超过阈值", created: "2026-05-19 11:00" },
  ],
  rejected: [
    { id: "apr-005", title: "删除客户记录", domain: "customer-service", reason: "生产数据的破坏性操作", created: "2026-05-18 14:20" },
  ],
};

export default function ApprovalsPage() {
  const t = useTranslations("admin");

  return (
    <div className="p-6 space-y-6">
      <h1 className="text-xl font-semibold text-foreground">{t("approvals.title")}</h1>

      <Tabs defaultValue="pending">
        <TabsList>
          <TabsTrigger value="pending">{t("approvals.pending")} ({approvals.pending.length})</TabsTrigger>
          <TabsTrigger value="approved">{t("approvals.approved")} ({approvals.approved.length})</TabsTrigger>
          <TabsTrigger value="rejected">{t("approvals.rejected")} ({approvals.rejected.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="pending">
          <div className="rounded-lg border bg-card mt-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>标题</TableHead>
                  <TableHead>垂类</TableHead>
                  <TableHead>原因</TableHead>
                  <TableHead>时间</TableHead>
                  <TableHead>操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {approvals.pending.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium text-foreground">{item.title}</TableCell>
                    <TableCell className="text-muted-foreground">{item.domain}</TableCell>
                    <TableCell className="text-muted-foreground max-w-xs truncate">{item.reason}</TableCell>
                    <TableCell className="text-muted-foreground">{item.created}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Button size="xs">通过</Button>
                        <Button size="xs" variant="destructive">拒绝</Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="approved">
          <div className="rounded-lg border bg-card mt-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>标题</TableHead>
                  <TableHead>垂类</TableHead>
                  <TableHead>原因</TableHead>
                  <TableHead>时间</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {approvals.approved.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium text-foreground">{item.title}</TableCell>
                    <TableCell className="text-muted-foreground">{item.domain}</TableCell>
                    <TableCell className="text-muted-foreground">{item.reason}</TableCell>
                    <TableCell className="text-muted-foreground">{item.created}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="rejected">
          <div className="rounded-lg border bg-card mt-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>标题</TableHead>
                  <TableHead>垂类</TableHead>
                  <TableHead>原因</TableHead>
                  <TableHead>时间</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {approvals.rejected.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium text-foreground">{item.title}</TableCell>
                    <TableCell className="text-muted-foreground">{item.domain}</TableCell>
                    <TableCell className="text-muted-foreground">{item.reason}</TableCell>
                    <TableCell className="text-muted-foreground">{item.created}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
