/** 文档状态徽标：根据 status 渲染颜色与文案。 */
import { Badge } from "@/components/ui/badge";

const statusStyles: Record<string, string> = {
  uploaded: "bg-zinc-100 text-zinc-700",
  processing: "bg-amber-100 text-amber-800",
  ready: "bg-emerald-100 text-emerald-800",
  failed: "bg-rose-100 text-rose-700",
};
const statusLabels: Record<string, string> = {
  uploaded: "已上传",
  processing: "处理中",
  ready: "就绪",
  failed: "失败",
};

export function DocumentStatusBadge({ status }: { status: string }) {
  return (
    <Badge className={statusStyles[status] || "bg-zinc-100 text-zinc-600"}>
      {statusLabels[status] || status}
    </Badge>
  );
}
