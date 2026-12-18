import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { MessageSquarePlus, PhoneCall, Plus, Sparkles, UserPlus } from "lucide-react";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { formatDateTime } from "@saas-basics/shared-domain";
import {
  Button,
  Input,
  ModalDialog,
  ProDataTable,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard,
  Textarea,
  WorkspaceDrawer
} from "@saas-basics/ui";
import {
  addReFollowUp,
  claimRePoolOpportunity,
  createReOpportunity,
  dropReOpportunityToPool,
  listReFollowUps,
  listReOpportunities,
  listRePoolOpportunities,
  listWorkphoneCallsPaged,
  listWorkphoneWechatPaged,
  type CallRecordDto,
  type ReOpportunitySummary,
  type RePoolCard,
  type WechatMessageDto
} from "../../api";

interface Props {
  initialView: "families" | "pool" | "workphone";
  onOpenAi: (opportunityId?: number, label?: string) => void;
}

export function ReCustomersSection({ initialView, onOpenAi }: Props) {
  const qc = useQueryClient();
  const [view, setView] = useState<"families" | "pool" | "workphone">(initialView);

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    title: "",
    salutation: "",
    mobile: "",
    budgetMin: 2000000,
    budgetMax: 3500000,
    originChannel: "自然到访"
  });

  const [followTarget, setFollowTarget] = useState<ReOpportunitySummary | null>(null);
  const [followText, setFollowText] = useState("");
  const [followMethod, setFollowMethod] = useState("PHONE");

  const oppsQ = useQuery({ queryKey: ["re", "opportunities"], queryFn: () => listReOpportunities() });
  const poolQ = useQuery({ queryKey: ["re", "pool"], queryFn: () => listRePoolOpportunities(undefined, 1, 50) });
  const callsQ = useQuery({
    queryKey: ["re", "workphone-calls"],
    queryFn: () => listWorkphoneCallsPaged({ page: 1, size: 30 }),
    enabled: view === "workphone"
  });
  const wechatQ = useQuery({
    queryKey: ["re", "workphone-wechat"],
    queryFn: () => listWorkphoneWechatPaged({ page: 1, size: 30 }),
    enabled: view === "workphone"
  });
  const followupsQ = useQuery({
    queryKey: ["re", "followups", followTarget?.id ?? 0],
    queryFn: () => listReFollowUps(followTarget!.id),
    enabled: Boolean(followTarget)
  });

  const createMut = useMutation({
    mutationFn: () =>
      createReOpportunity({
        customerSalutation: createForm.salutation.trim() || "新客户",
        customerMobile: createForm.mobile.trim() || undefined,
        title: createForm.title.trim() || `${createForm.salutation}购房意向`,
        budgetMin: createForm.budgetMin,
        budgetMax: createForm.budgetMax,
        originalSource: createForm.originChannel
      }),
    onSuccess: () => {
      toast.success("客户家庭与购房机会已建档");
      setCreateOpen(false);
      void qc.invalidateQueries({ queryKey: ["re", "opportunities"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "新建客户失败"))
  });

  const claimMut = useMutation({
    mutationFn: (id: number) => claimRePoolOpportunity(id),
    onSuccess: () => {
      toast.success("已成功认领至我的私海客户");
      void qc.invalidateQueries({ queryKey: ["re", "pool"] });
      void qc.invalidateQueries({ queryKey: ["re", "opportunities"] });
    },
    onError: (e) => {
      toast.error(extractApiErrorMessage(e, "公海认领失败或已被他人抢占"));
      void qc.invalidateQueries({ queryKey: ["re", "pool"] });
    }
  });

  const dropMut = useMutation({
    mutationFn: (id: number) =>
      dropReOpportunityToPool(id, { poolId: 1, reason: "顾问主动释放至公海", excludePrevOwner: false }),
    onSuccess: () => {
      toast.success("已释放回公海客户池");
      void qc.invalidateQueries({ queryKey: ["re", "opportunities"] });
      void qc.invalidateQueries({ queryKey: ["re", "pool"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "退回公海失败"))
  });

  const followMut = useMutation({
    mutationFn: () =>
      addReFollowUp({
        opportunityId: followTarget!.id,
        channel: followMethod,
        quoteOrSummary: followText.trim()
      }),
    onSuccess: () => {
      toast.success("跟进记录已提交");
      setFollowText("");
      void qc.invalidateQueries({ queryKey: ["re", "followups", followTarget?.id ?? 0] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "提交跟进失败"))
  });

  const oppCols: ColumnDef<ReOpportunitySummary, unknown>[] = [
    {
      accessorKey: "title",
      header: "客户 / 购房机会",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.primaryCustomerName || row.original.title}</div>
          <div className="font-mono text-[11px] text-fg-muted">
            {row.original.opportunityCode} · {row.original.primaryCustomerPhoneMasked || "未留电"}
          </div>
        </div>
      )
    },
    {
      accessorKey: "stage",
      header: "阶段",
      size: 100,
      meta: { align: "center" },
      cell: ({ row }) => <StatusBadge tone="primary">{row.original.stage}</StatusBadge>
    },
    {
      id: "budget",
      header: "预算区间",
      size: 145,
      cell: ({ row }) => (
        <span className="tabular-nums text-xs">
          {row.original.budgetMin ? `${(row.original.budgetMin / 10000).toFixed(0)}万` : "-"} ~{" "}
          {row.original.budgetMax ? `${(row.original.budgetMax / 10000).toFixed(0)}万` : "-"}
        </span>
      )
    },
    { accessorKey: "ownerUserName", header: "归属顾问", size: 96 },
    {
      id: "ops",
      header: "操作",
      size: 215,
      meta: { align: "right" },
      cell: ({ row }) => (
        <div className="inline-flex gap-1">
          <Button variant="soft" size="xs" onClick={() => onOpenAi(row.original.id, row.original.primaryCustomerName || row.original.title)}>
            <Sparkles className="h-3 w-3" />
            AI 赋能
          </Button>
          <Button variant="outline" size="xs" onClick={() => setFollowTarget(row.original)}>
            <MessageSquarePlus className="h-3 w-3" />
            跟进
          </Button>
          <Button variant="ghost" size="xs" onClick={() => dropMut.mutate(row.original.id)}>
            退公海
          </Button>
        </div>
      )
    }
  ];

  // Filter out non-claimable stale items if backend marked them claimed
  const claimablePool = (poolQ.data ?? []).filter((c) => c.claimableByMe !== false);

  const poolCols: ColumnDef<RePoolCard, unknown>[] = [
    {
      accessorKey: "opportunityCode",
      header: "公海客户 / 编号",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.title || row.original.opportunityCode}</div>
          <div className="text-[11px] text-fg-muted">
            {row.original.poolName || "共享公海"} · {row.original.dropReason || row.original.originChannel || "-"}
          </div>
        </div>
      )
    },
    { accessorKey: "budgetBand", header: "预算带", size: 120 },
    {
      accessorKey: "aiScore",
      header: "AI 意向分",
      size: 98,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={(row.original.aiScore ?? 0) >= 75 ? "success" : "primary"}>
          {row.original.aiScore ?? "-"} {row.original.aiTag || ""}
        </StatusBadge>
      )
    },
    {
      id: "ops",
      header: "公海抢客",
      size: 112,
      meta: { align: "right" },
      cell: ({ row }) => (
        <Button variant="primary" size="xs" loading={claimMut.isPending} onClick={() => claimMut.mutate(row.original.opportunityId)}>
          <UserPlus className="h-3.5 w-3.5" />
          立即认领
        </Button>
      )
    }
  ];

  const callCols: ColumnDef<CallRecordDto, unknown>[] = [
    { accessorKey: "customerName", header: "客户", size: 120 },
    { accessorKey: "advisorName", header: "顾问", size: 100 },
    { accessorKey: "direction", header: "方向", size: 88, cell: ({ row }) => <StatusBadge tone="neutral">{row.original.direction}</StatusBadge> },
    { accessorKey: "durationSec", header: "时长(s)", size: 84, meta: { align: "right" } },
    { accessorKey: "aiSummary", header: "AI 通话摘要", cell: ({ row }) => <span className="block max-w-[260px] truncate text-xs">{row.original.aiSummary || row.original.transcriptText || "-"}</span> },
    { accessorKey: "startedAt", header: "时间", size: 150, cell: ({ row }) => <span className="tabular-nums text-xs text-fg-muted">{formatDateTime(row.original.startedAt)}</span> }
  ];

  const wxCols: ColumnDef<WechatMessageDto, unknown>[] = [
    { accessorKey: "customerName", header: "客户", size: 120 },
    { accessorKey: "advisorName", header: "顾问", size: 100 },
    { accessorKey: "contentText", header: "微信消息内容", cell: ({ row }) => <span className="block max-w-[320px] truncate text-xs">{row.original.contentText}</span> },
    { accessorKey: "sentAt", header: "发送时间", size: 150, cell: ({ row }) => <span className="tabular-nums text-xs text-fg-muted">{formatDateTime(row.original.sentAt)}</span> }
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedTabs
          value={view}
          onChange={setView}
          options={[
            { value: "families", label: "我的客户与机会", badge: oppsQ.data?.length ?? 0 },
            { value: "pool", label: "公海抢客池", badge: claimablePool.length },
            { value: "workphone", label: "工作机通话与微信留痕" }
          ]}
        />
        {view === "families" && (
          <Button variant="primary" size="xs" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            新建购房客户
          </Button>
        )}
      </div>

      {view === "families" && (
        <SurfaceCard>
          <ProDataTable
            tableId="re-opportunities"
            data={oppsQ.data ?? []}
            columns={oppCols}
            loading={oppsQ.isLoading}
            searchPlaceholder="搜索客户姓名、编号、手机号或顾问..."
          />
        </SurfaceCard>
      )}

      {view === "pool" && (
        <SurfaceCard>
          <ProDataTable
            tableId="re-pool"
            data={claimablePool}
            columns={poolCols}
            loading={poolQ.isLoading}
            emptyText="当前公海池暂无可认领客户"
          />
        </SurfaceCard>
      )}

      {view === "workphone" && (
        <div className="flex flex-col gap-4">
          <SurfaceCard>
            <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-fg">
              <PhoneCall className="h-4 w-4 text-brand" />
              工作机通话录音与 AI 摘要 ({callsQ.data?.total ?? 0})
            </div>
            <ProDataTable tableId="re-wp-calls" data={callsQ.data?.items ?? []} columns={callCols} loading={callsQ.isLoading} enableColumnToggle={false} />
          </SurfaceCard>
          <SurfaceCard>
            <div className="mb-2 text-sm font-semibold text-fg">企微 / 工作机合规消息留痕 ({wechatQ.data?.total ?? 0})</div>
            <ProDataTable tableId="re-wp-wx" data={wechatQ.data?.items ?? []} columns={wxCols} loading={wechatQ.isLoading} enableColumnToggle={false} />
          </SurfaceCard>
        </div>
      )}

      <ModalDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="录入购房客户与家庭机会"
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>取消</Button>
            <Button variant="primary" loading={createMut.isPending} onClick={() => createMut.mutate()}>建档保存</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Input value={createForm.salutation} onChange={(e) => setCreateForm({ ...createForm, salutation: e.target.value })} placeholder="客户称呼（如 张先生）" />
          <Input value={createForm.mobile} onChange={(e) => setCreateForm({ ...createForm, mobile: e.target.value })} placeholder="联系手机号" />
          <Input value={createForm.title} onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })} placeholder="购房需求标题" />
          <div className="grid grid-cols-2 gap-3">
            <Input type="number" value={createForm.budgetMin} onChange={(e) => setCreateForm({ ...createForm, budgetMin: Number(e.target.value) || 0 })} placeholder="最低预算(元)" />
            <Input type="number" value={createForm.budgetMax} onChange={(e) => setCreateForm({ ...createForm, budgetMax: Number(e.target.value) || 0 })} placeholder="最高预算(元)" />
          </div>
        </div>
      </ModalDialog>

      <WorkspaceDrawer
        open={Boolean(followTarget)}
        onOpenChange={(o) => !o && setFollowTarget(null)}
        title={`跟进时间线 · ${followTarget?.primaryCustomerName || followTarget?.title || ""}`}
        width="540px"
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface-subtle p-3">
            <Select
              value={followMethod}
              onValueChange={setFollowMethod}
              options={[
                { value: "PHONE", label: "电话跟进" },
                { value: "WECHAT", label: "微信沟通" },
                { value: "ONSITE", label: "案场接待" }
              ]}
            />
            <Textarea rows={3} value={followText} onChange={(e) => setFollowText(e.target.value)} placeholder="记录本次沟通要点、客户异议与下一步计划..." />
            <div className="flex justify-end">
              <Button variant="primary" size="xs" loading={followMut.isPending} onClick={() => followMut.mutate()}>
                提交跟进
              </Button>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            {(followupsQ.data ?? []).map((f: { id?: number; contactChannel?: string; summary?: string; createdAt?: string }, i: number) => (
              <div key={f.id ?? i} className="rounded-xl border border-line bg-surface p-3 text-xs">
                <div className="flex items-center justify-between">
                  <StatusBadge tone="primary">{f.contactChannel || "FOLLOW_UP"}</StatusBadge>
                  <span className="tabular-nums text-[11px] text-fg-muted">{formatDateTime(f.createdAt)}</span>
                </div>
                <div className="mt-1.5 text-fg-secondary">{f.summary || "-"}</div>
              </div>
            ))}
          </div>
        </div>
      </WorkspaceDrawer>
    </div>
  );
}
