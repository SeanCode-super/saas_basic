import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import * as echarts from "echarts";
import type { ECharts, EChartsOption } from "echarts";
import { toast } from "sonner";
import { CheckCircle2 } from "lucide-react";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  KpiStrip,
  ProDataTable,
  SegmentedTabs,
  StatusBadge,
  SurfaceCard
} from "@saas-basics/ui";
import {
  confirmReSigning,
  getReFinanceOverview,
  listReAfterSalesTickets,
  listReCommissionLedgers,
  listReHolds,
  listReOrders,
  type ReAfterSalesTicketRow,
  type ReCommissionLedgerRow,
  type ReOrderRow,
  type ReUnitHoldRow
} from "../../api";

function useSimpleChart(option: EChartsOption | null) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const chartRef = useRef<ECharts | null>(null);
  const ref = useCallback((node: HTMLDivElement | null) => setEl(node), []);

  useEffect(() => {
    if (!el) return;
    const inst = echarts.init(el);
    chartRef.current = inst;
    const ro = new ResizeObserver(() => inst.resize());
    ro.observe(el);
    return () => {
      ro.disconnect();
      inst.dispose();
      chartRef.current = null;
    };
  }, [el]);

  useEffect(() => {
    if (chartRef.current && option) chartRef.current.setOption(option, { notMerge: true });
  }, [option, el]);

  return ref;
}

export function ReTradeFinanceSection({
  initialView = "orders"
}: {
  initialView?: "orders" | "holds" | "finance" | "commissions" | "aftersales";
}) {
  const qc = useQueryClient();
  const [view, setView] = useState(initialView);

  const ordersQ = useQuery({ queryKey: ["re", "orders"], queryFn: () => listReOrders() });
  const holdsQ = useQuery({ queryKey: ["re", "holds"], queryFn: () => listReHolds(), enabled: view === "holds" });
  const financeQ = useQuery({ queryKey: ["re", "finance-overview"], queryFn: () => getReFinanceOverview() });
  const commsQ = useQuery({ queryKey: ["re", "commissions"], queryFn: () => listReCommissionLedgers(), enabled: view === "commissions" });
  const ticketsQ = useQuery({ queryKey: ["re", "aftersales"], queryFn: () => listReAfterSalesTickets(), enabled: view === "aftersales" });

  const signMut = useMutation({
    mutationFn: (id: number) => confirmReSigning(id),
    onSuccess: () => {
      toast.success("订单已确认正式网签");
      void qc.invalidateQueries({ queryKey: ["re", "orders"] });
      void qc.invalidateQueries({ queryKey: ["re", "finance-overview"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "确认签约失败"))
  });

  const f = financeQ.data;
  const chartOpt = useMemo<EChartsOption | null>(() => {
    if (!f) return null;
    return {
      tooltip: { trigger: "axis" },
      grid: { top: 20, left: 60, right: 20, bottom: 28 },
      xAxis: { type: "category", data: ["认购 GMV", "签约 GMV", "实收房款", "代理服务费", "应计佣金", "净经营贡献"] },
      yAxis: { type: "value" },
      series: [
        {
          type: "bar",
          barMaxWidth: 32,
          itemStyle: { color: "#1677ff", borderRadius: [4, 4, 0, 0] },
          data: [
            Number(f.subscribedGmv ?? 0),
            Number(f.signedGmv ?? 0),
            Number(f.companyHousingCashReceived ?? 0),
            Number(f.agencyServiceFeeReceived ?? 0),
            Number(f.accruedCommission ?? 0),
            Number(f.netOperatingContribution ?? 0)
          ]
        }
      ]
    };
  }, [f]);

  const finChartRef = useSimpleChart(chartOpt);

  const orderCols: ColumnDef<ReOrderRow, unknown>[] = [
    {
      accessorKey: "orderNo",
      header: "成交单号 / 房源",
      cell: ({ row }) => (
        <div>
          <div className="font-mono text-xs font-semibold text-fg">{row.original.orderNo}</div>
          <div className="text-[11px] text-fg-muted">{row.original.unitLabel || `房源 #${row.original.unitId}`} · {row.original.saleMode}</div>
        </div>
      )
    },
    { accessorKey: "paymentMethod", header: "付款方式", size: 110 },
    {
      accessorKey: "agreedTotalPrice",
      header: "成交总价",
      size: 130,
      meta: { align: "right" },
      cell: ({ row }) => <span className="tabular-nums font-semibold">¥{Number(row.original.agreedTotalPrice ?? 0).toLocaleString()}</span>
    },
    {
      accessorKey: "orderStatus",
      header: "状态",
      size: 105,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={row.original.orderStatus === "SIGNED" ? "success" : "primary"}>{row.original.orderStatus}</StatusBadge>
      )
    },
    {
      id: "ops",
      header: "操作",
      size: 112,
      meta: { align: "right" },
      cell: ({ row }) =>
        row.original.orderStatus === "SUBSCRIBED" ? (
          <Button variant="soft" size="xs" loading={signMut.isPending} onClick={() => signMut.mutate(row.original.id)}>
            <CheckCircle2 className="h-3.5 w-3.5" />
            转签约
          </Button>
        ) : (
          <span className="text-xs text-fg-muted">-</span>
        )
    }
  ];

  const holdCols: ColumnDef<ReUnitHoldRow, unknown>[] = [
    { accessorKey: "id", header: "锁房单号", size: 96 },
    { accessorKey: "unitId", header: "房源 ID", size: 96 },
    { accessorKey: "requestMode", header: "锁房模式", size: 110 },
    { accessorKey: "requestStatus", header: "状态", size: 105, cell: ({ row }) => <StatusBadge tone="warning">{row.original.requestStatus}</StatusBadge> }
  ];

  const commCols: ColumnDef<ReCommissionLedgerRow, unknown>[] = [
    { accessorKey: "orderId", header: "关联订单", size: 96 },
    { accessorKey: "contributionRole", header: "贡献角色", size: 120, cell: ({ row }) => <StatusBadge tone="primary">{row.original.contributionRole}</StatusBadge> },
    { accessorKey: "ledgerType", header: "台账类型", size: 110 },
    { accessorKey: "commissionAmount", header: "佣金金额", size: 120, meta: { align: "right" }, cell: ({ row }) => <span className="tabular-nums font-semibold text-success">¥{Number(row.original.commissionAmount ?? 0).toLocaleString()}</span> },
    { accessorKey: "settlementMonth", header: "结算月", size: 96 }
  ];

  const ticketCols: ColumnDef<ReAfterSalesTicketRow, unknown>[] = [
    { accessorKey: "id", header: "工单号", size: 84 },
    { accessorKey: "ticketType", header: "类型", size: 110, cell: ({ row }) => <StatusBadge tone="primary">{row.original.ticketType}</StatusBadge> },
    { accessorKey: "title", header: "工单标题" },
    { accessorKey: "ticketStatus", header: "状态", size: 100, cell: ({ row }) => <StatusBadge tone={row.original.ticketStatus === "CLOSED" ? "success" : "warning"}>{row.original.ticketStatus}</StatusBadge> }
  ];

  return (
    <div className="flex flex-col gap-4">
      <KpiStrip
        columns={4}
        items={[
          { label: "累计认购 GMV", value: `¥${(Number(f?.subscribedGmv ?? 0) / 10000).toFixed(1)}万`, tone: "brand" },
          { label: "正式签约 GMV", value: `¥${(Number(f?.signedGmv ?? 0) / 10000).toFixed(1)}万`, tone: "success" },
          { label: "实收房款回笼", value: `¥${(Number(f?.companyHousingCashReceived ?? 0) / 10000).toFixed(1)}万`, tone: "success" },
          { label: "应计佣金池", value: `¥${Number(f?.accruedCommission ?? 0).toLocaleString()}`, tone: "warning" }
        ]}
      />

      <SegmentedTabs
        value={view}
        onChange={setView}
        options={[
          { value: "orders", label: "认购与签约", badge: ordersQ.data?.length ?? 0 },
          { value: "holds", label: "锁房回执" },
          { value: "finance", label: "资金经营概览" },
          { value: "commissions", label: "业绩与佣金" },
          { value: "aftersales", label: "售后履约" }
        ]}
      />

      {view === "orders" && (
        <SurfaceCard>
          <ProDataTable tableId="re-orders" data={ordersQ.data ?? []} columns={orderCols} loading={ordersQ.isLoading} />
        </SurfaceCard>
      )}
      {view === "holds" && (
        <SurfaceCard>
          <ProDataTable tableId="re-holds" data={holdsQ.data ?? []} columns={holdCols} loading={holdsQ.isLoading} />
        </SurfaceCard>
      )}
      {view === "finance" && (
        <SurfaceCard>
          <div className="mb-2 text-sm font-semibold text-fg">项目资金与佣金经营结构分布 (元)</div>
          <div ref={finChartRef} className="h-[260px] w-full" />
        </SurfaceCard>
      )}
      {view === "commissions" && (
        <SurfaceCard>
          <ProDataTable tableId="re-commissions" data={commsQ.data ?? []} columns={commCols} loading={commsQ.isLoading} />
        </SurfaceCard>
      )}
      {view === "aftersales" && (
        <SurfaceCard>
          <ProDataTable tableId="re-aftersales" data={ticketsQ.data ?? []} columns={ticketCols} loading={ticketsQ.isLoading} />
        </SurfaceCard>
      )}
    </div>
  );
}
