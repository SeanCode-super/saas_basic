import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Sparkles } from "lucide-react";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  InlineAlert,
  Input,
  KpiStrip,
  ProDataTable,
  SurfaceCard
} from "@saas-basics/ui";
import {
  estateTeamMembers,
  getReGroupConsolidatedReport,
  queryReAiManagerInsight,
  workPageRows,
  type ReAiManagerInsight,
  type WorkplaceRow
} from "../../api";

export function ReTeamAnalyticsSection({ domain, page }: { domain: string; page: string }) {
  const [question, setQuestion] = useState("分析本周各门店签约去化率与重点回款风险");
  const [insight, setInsight] = useState<ReAiManagerInsight | null>(null);

  const reportQ = useQuery({
    queryKey: ["re", "group-report"],
    queryFn: getReGroupConsolidatedReport,
    enabled: domain === "analytics" || domain === "team"
  });
  const membersQ = useQuery({
    queryKey: ["re", "team-members"],
    queryFn: () => estateTeamMembers(""),
    enabled: domain === "team"
  });
  const handle = `${domain}/${page}`;
  const workPageQ = useQuery({
    queryKey: ["re", "work-page", handle],
    queryFn: () => workPageRows(handle, { pageNo: 1, size: 50 }),
    retry: false
  });

  const aiMut = useMutation({
    mutationFn: () => queryReAiManagerInsight(question.trim()),
    onSuccess: (res) => {
      setInsight(res);
      toast.success("AI 经营洞察已生成");
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "AI 经营分析失败"))
  });

  const dynamicCols = useMemo<ColumnDef<WorkplaceRow, unknown>[]>(() => {
    const rows = workPageQ.data?.rows ?? [];
    if (rows.length === 0) return [{ accessorKey: "id", header: "编号" }];
    const keys = Object.keys(rows[0]).filter((k) => !k.endsWith("Json")).slice(0, 7);
    return keys.map((k) => ({
      id: k,
      header: k,
      cell: ({ row }) => {
        const v = row.original[k];
        const txt = v == null ? "-" : typeof v === "object" ? JSON.stringify(v) : String(v);
        return <span className="block max-w-[200px] truncate text-xs" title={txt}>{txt}</span>;
      }
    }));
  }, [workPageQ.data]);

  const r = reportQ.data;

  return (
    <div className="flex flex-col gap-4">
      {(domain === "analytics" || domain === "team") && (
        <>
          <KpiStrip
            columns={4}
            items={[
              { label: "去重签约订单数", value: Number(r?.deduplicatedOrderCount ?? 0).toLocaleString(), tone: "brand" },
              { label: "集团汇总签约 GMV", value: `¥${(Number(r?.deduplicatedSignedGmv ?? 0) / 10000).toFixed(1)}万`, tone: "success" },
              { label: "集团实收回款总额", value: `¥${(Number(r?.totalReceipts ?? 0) / 10000).toFixed(1)}万`, tone: "success" },
              { label: "在编团队成员", value: membersQ.data?.length ?? r?.storeBreakdown?.length ?? 0 }
            ]}
          />

          <SurfaceCard className="flex flex-col gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-fg">
              <Sparkles className="h-4 w-4 text-brand" />
              AI 集团经营管理参谋
            </div>
            <div className="flex gap-2">
              <Input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="向 AI 询问各门店转化率、回款进度或去化风险..." />
              <Button variant="primary" size="md" loading={aiMut.isPending} onClick={() => aiMut.mutate()}>
                智能研判
              </Button>
            </div>
            {insight && (
              <InlineAlert tone="info" title={`已分析 ${insight.includedPublicCount} 条公开档案 · 脱敏保护 ${insight.redactedSummaryOnlyCount} 条`}>
                <div className="whitespace-pre-wrap text-xs">{insight.answer}</div>
              </InlineAlert>
            )}
          </SurfaceCard>
        </>
      )}

      <SurfaceCard>
        <ProDataTable
          tableId={`re-wp-${domain}-${page}`}
          data={workPageQ.data?.rows ?? []}
          columns={dynamicCols}
          loading={workPageQ.isLoading}
          emptyText="当前工作台视图暂无数据记录"
        />
      </SurfaceCard>
    </div>
  );
}
