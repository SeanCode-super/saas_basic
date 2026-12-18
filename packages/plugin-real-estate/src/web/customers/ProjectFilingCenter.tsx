import { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  Input,
  ModalDialog,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard
} from "@saas-basics/ui";
import {
  createReOpportunityFiling,
  listAllReFilingsPaged,
  listReOpportunities,
  listReProjects,
  markReFilingVisited,
  renewReFiling,
  type ReOpportunitySummary,
  type ReProjectFilingRecord,
  type ReProjectRow
} from "../../api";
import { copyTextWithToast, formatLocalDateTime, maskPhone, ReTablePager } from "./_shared";
import { invalidateReDomain, RE_QUERY_KEYS, type ReFilingsPagedCache } from "../reQueryCache";

type FilingStatusFilter = "ALL" | "ACTIVE" | "EXPIRING_SOON" | "EXPIRED" | "VISITED";

function statusTone(st: string): "success" | "warning" | "danger" | "primary" {
  if (st === "ACTIVE") return "success";
  if (st === "EXPIRING_SOON") return "warning";
  if (st === "EXPIRED") return "danger";
  return "primary";
}

function toApiDateTime(localDt: string): string | undefined {
  if (!localDt) return undefined;
  return localDt.length === 16 ? `${localDt}:00` : localDt;
}

export function ProjectFilingCenter() {
  const qc = useQueryClient();
  const cachedFilings = qc.getQueryData<ReFilingsPagedCache>(RE_QUERY_KEYS.filingsDefault());
  const [loading, setLoading] = useState(!cachedFilings);
  const [rows, setRows] = useState<ReProjectFilingRecord[]>(() => cachedFilings?.items ?? []);
  const [keyword, setKeyword] = useState("");
  const [statusFilter, setStatusFilter] = useState<FilingStatusFilter>("ALL");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [total, setTotal] = useState(() => cachedFilings?.total ?? 0);
  const [kpiTotals, setKpiTotals] = useState(() => ({
    total: cachedFilings?.totalAll ?? cachedFilings?.total ?? 0,
    active: cachedFilings?.activeCount ?? 0,
    expiring: cachedFilings?.expiringCount ?? 0,
    expired: cachedFilings?.expiredCount ?? 0,
    visited: cachedFilings?.visitedCount ?? 0
  }));

  const [createVisible, setCreateVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [opportunities, setOpportunities] = useState<ReOpportunitySummary[]>([]);
  const [projects, setProjects] = useState<ReProjectRow[]>([]);

  const [form, setForm] = useState({
    opportunityId: undefined as number | undefined,
    projectId: undefined as number | undefined,
    expectedVisitAt: "",
    protectionDays: 15,
    remark: ""
  });

  const loadData = useCallback(
    async (override?: { page?: number; size?: number; status?: FilingStatusFilter; keyword?: string }) => {
      const nextPage = override?.page ?? page;
      const nextSize = override?.size ?? size;
      const nextStatus = override?.status ?? statusFilter;
      const nextKw = override?.keyword ?? keyword;
      setLoading(true);
      try {
        const res = await listAllReFilingsPaged({
          keyword: nextKw.trim() || undefined,
          status: nextStatus,
          page: nextPage,
          size: nextSize
        });
        if (!nextKw.trim() && nextStatus === "ALL" && nextPage === 1) {
          qc.setQueryData(RE_QUERY_KEYS.filingsDefault(), res);
        }
        setRows(res.items || []);
        setTotal(res.total || 0);
        setKpiTotals({
          total: res.totalAll || 0,
          active: res.activeCount || 0,
          expiring: res.expiringCount || 0,
          expired: res.expiredCount || 0,
          visited: res.visitedCount || 0
        });
      } catch (e) {
        toast.error(extractApiErrorMessage(e, "加载报备台账失败"));
      } finally {
        setLoading(false);
      }
    },
    [page, size, statusFilter, keyword]
  );

  useEffect(() => {
    setPage(1);
    void loadData({ page: 1, status: statusFilter, keyword });
  }, [statusFilter, keyword]);

  const openCreate = async () => {
    setCreateVisible(true);
    try {
      let oppList = opportunities;
      let projList = projects;
      if (!oppList.length || !projList.length) {
        const [opps, projs] = await Promise.all([
          listReOpportunities({ page: 1, size: 100 }),
          listReProjects(false, { size: 100 })
        ]);
        oppList = opps || [];
        projList = [...(projs || [])].sort((a, b) => {
          const ab = String(a.city || "").includes("北京") ? 0 : 1;
          const bb = String(b.city || "").includes("北京") ? 0 : 1;
          return ab - bb;
        });
        setOpportunities(oppList);
        setProjects(projList);
      }
      setForm((prev) => ({
        ...prev,
        projectId: prev.projectId ?? (projList.length ? Number(projList[0].id) : undefined),
        opportunityId: prev.opportunityId ?? (oppList.length ? Number(oppList[0].id) : undefined)
      }));
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "读取客户与楼盘列表失败"));
    }
  };

  const submitCreate = async () => {
    if (!form.opportunityId || !form.projectId) {
      toast.warning("请选择客户与报备楼盘");
      return;
    }
    setSaving(true);
    try {
      const created = await createReOpportunityFiling(form.opportunityId, {
        projectId: form.projectId,
        expectedVisitAt: toApiDateTime(form.expectedVisitAt),
        protectionDays: form.protectionDays,
        remark: form.remark.trim() || undefined
      });
      setCreateVisible(false);
      setForm((prev) => ({ ...prev, remark: "" }));
      void invalidateReDomain(qc, ["filings", { opportunityDetail: form.opportunityId }]);
      await loadData();
      await copyTextWithToast(created.filingText, "报备成功，微信文案已自动复制");
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "保存报备失败"));
    } finally {
      setSaving(false);
    }
  };

  const handleRenew = async (row: ReProjectFilingRecord) => {
    try {
      const updated = await renewReFiling(row.id, row.protectionDays || 15);
      void invalidateReDomain(qc, row.opportunityId ? ["filings", { opportunityDetail: row.opportunityId }] : ["filings"]);
      await loadData();
      await copyTextWithToast(updated.filingText, `已续报备 ${updated.protectionDays} 天并复制文案`);
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "续报备失败"));
    }
  };

  const handleVisited = async (row: ReProjectFilingRecord) => {
    try {
      await markReFilingVisited(row.id);
      void invalidateReDomain(qc, row.opportunityId ? ["filings", { opportunityDetail: row.opportunityId }] : ["filings"]);
      await loadData();
      toast.success("已标记到访确客");
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "标记到访失败"));
    }
  };

  return (
    <SurfaceCard padding="lg" className="rounded-[14px]">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
        <h2 className="m-0 text-xl font-bold text-fg">项目报备与保护期预警中心</h2>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" loading={loading} onClick={() => void loadData()}>
            刷新台账
          </Button>
          <Button variant="primary" size="sm" onClick={() => void openCreate()}>
            + 新建楼盘报备
          </Button>
        </div>
      </div>

      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="w-[260px]">
          <Input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索楼盘 / 客户 / 手机号 / 顾问"
            className="h-8 text-xs"
          />
        </div>
        <SegmentedTabs
          size="sm"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: "ALL", label: `全部 (${kpiTotals.total})` },
            { value: "ACTIVE", label: `保护中 (${kpiTotals.active})` },
            { value: "EXPIRING_SOON", label: `即将到期 (${kpiTotals.expiring})` },
            { value: "EXPIRED", label: `已过期 (${kpiTotals.expired})` },
            { value: "VISITED", label: `已到访 (${kpiTotals.visited})` }
          ]}
        />
      </div>

      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-line bg-surface-subtle text-fg-muted">
              <th className="min-w-[165px] px-3 py-2.5 font-medium">报备楼盘与对接人</th>
              <th className="min-w-[130px] px-3 py-2.5 font-medium">客户信息</th>
              <th className="w-[125px] px-3 py-2.5 font-medium">渠道顾问</th>
              <th className="w-[132px] px-3 py-2.5 font-medium">预计到访</th>
              <th className="w-[168px] px-3 py-2.5 font-medium">保护期状态</th>
              <th className="w-[186px] px-3 py-2.5 text-center font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            {loading && rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="sb-delayed-loading py-10 text-center text-fg-muted">
                  正在加载报备台账…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-fg-muted">
                  暂无符合条件的项目报备记录
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id} className="border-b border-line-subtle last:border-b-0 hover:bg-surface-hover/40">
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-fg">{row.projectName}</div>
                    <div className="text-[11.5px] text-fg-muted">
                      对接：{row.filingContactName || "-"}{" "}
                      {row.filingContactPhone ? maskPhone(row.filingContactPhone) : ""}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-fg">{row.customerName || "-"}</div>
                    <div className="text-[11.5px] tabular-nums text-fg-muted">
                      {row.customerPhoneMasked || "未留号码"}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-fg">{row.advisorName || "-"}</div>
                    <div className="text-[11.5px] tabular-nums text-fg-muted">
                      {row.advisorPhone ? maskPhone(row.advisorPhone) : ""}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 tabular-nums text-fg-secondary whitespace-nowrap">
                    {formatLocalDateTime(row.expectedVisitAt, false)}
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusBadge tone={statusTone(row.effectiveStatus)}>
                      {row.statusLabel} · {row.countdownText}
                    </StatusBadge>
                    <div className="mt-1 text-[11.5px] tabular-nums text-fg-muted">
                      至 {formatLocalDateTime(row.expiresAt, false).slice(5)}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-center whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <Button
                        size="xs"
                        variant="link"
                        onClick={() => void copyTextWithToast(row.filingText, "标准微信报备文案已复制到剪贴板")}
                      >
                        复制文案
                      </Button>
                      {row.effectiveStatus !== "VISITED" && (
                        <>
                          <Button
                            size="xs"
                            variant="link"
                            className="text-amber-600"
                            onClick={() => void handleRenew(row)}
                          >
                            续报
                          </Button>
                          <Button
                            size="xs"
                            variant="link"
                            className="text-emerald-600"
                            onClick={() => void handleVisited(row)}
                          >
                            确客
                          </Button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ReTablePager
        page={page}
        size={size}
        total={total}
        onPageChange={setPage}
        onSizeChange={setSize}
        onChange={({ page: p, size: s }) => void loadData({ page: p, size: s })}
      />

      <ModalDialog
        open={createVisible}
        onOpenChange={setCreateVisible}
        title="新建楼盘报备（自动生成微信报备单）"
        maxWidth="540px"
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateVisible(false)}>
              取消
            </Button>
            <Button variant="primary" loading={saving} onClick={() => void submitCreate()}>
              保存报备并复制发微信
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <div>
            <label className="mb-1 block font-medium text-fg-secondary">选择客户 *</label>
            <Select
              value={form.opportunityId ? String(form.opportunityId) : "__NONE__"}
              onValueChange={(v) => setForm({ ...form, opportunityId: v === "__NONE__" ? undefined : Number(v) })}
              placeholder="搜索客户姓名或需求标题"
              options={[
                { value: "__NONE__", label: "请选择客户" },
                ...opportunities.map((o) => ({
                  value: String(o.id),
                  label: `${o.primaryCustomerName || o.title}（${o.primaryCustomerPhoneMasked || o.title}）`
                }))
              ]}
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">报备楼盘 *</label>
            <Select
              value={form.projectId ? String(form.projectId) : "__NONE__"}
              onValueChange={(v) => setForm({ ...form, projectId: v === "__NONE__" ? undefined : Number(v) })}
              placeholder="搜索北京/秦皇岛在售楼盘"
              options={[
                { value: "__NONE__", label: "请选择在售楼盘" },
                ...projects.map((p) => ({
                  value: String(p.id),
                  label: `${p.projectName}（${p.city || ""}${p.district ? "·" + p.district : ""}）`
                }))
              ]}
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">预计到访</label>
            <Input
              type="datetime-local"
              value={form.expectedVisitAt}
              onChange={(e) => setForm({ ...form, expectedVisitAt: e.target.value })}
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">保护周期</label>
            <SegmentedTabs
              size="sm"
              value={String(form.protectionDays)}
              onChange={(v) => setForm({ ...form, protectionDays: Number(v) })}
              options={[
                { value: "7", label: "7 天" },
                { value: "15", label: "15 天（推荐）" },
                { value: "30", label: "30 天" }
              ]}
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">备注说明</label>
            <Input
              value={form.remark}
              onChange={(e) => setForm({ ...form, remark: e.target.value })}
              placeholder="选填，如：自驾到访 / 需专车接送"
            />
          </div>
        </div>
      </ModalDialog>
    </SurfaceCard>
  );
}

export default ProjectFilingCenter;
