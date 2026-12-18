import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { Button, Input, ModalDialog, SegmentedTabs, Select, StatusBadge } from "@saas-basics/ui";
import {
  createReOpportunityFiling,
  listReOpportunityFilings,
  listReProjects,
  markReFilingVisited,
  renewReFiling,
  type ReProjectFilingRecord,
  type ReProjectRow
} from "../../api";
import { copyTextWithToast } from "./_shared";
import { invalidateReDomain } from "../reQueryCache";

export interface ReProjectFilingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  opportunityId?: number;
  customerName?: string;
  customerPhoneMasked?: string;
  advisorName?: string;
  onUpdated?: () => void;
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function defaultVisitInputValue() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(10, 0, 0, 0);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
}

function toApiDateTime(localDt: string): string {
  if (!localDt) return `${defaultVisitInputValue()}:00`;
  return localDt.length === 16 ? `${localDt}:00` : localDt;
}

function statusTone(st: string): "success" | "warning" | "danger" | "primary" {
  if (st === "ACTIVE") return "success";
  if (st === "EXPIRING_SOON") return "warning";
  if (st === "EXPIRED") return "danger";
  return "primary";
}

export function ReProjectFilingDialog({
  open,
  onOpenChange,
  opportunityId,
  customerName,
  customerPhoneMasked,
  advisorName,
  onUpdated
}: ReProjectFilingDialogProps) {
  const qc = useQueryClient();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filings, setFilings] = useState<ReProjectFilingRecord[]>([]);
  const [projects, setProjects] = useState<ReProjectRow[]>([]);

  const [projectId, setProjectId] = useState<number | undefined>();
  const [expectedVisitAt, setExpectedVisitAt] = useState("");
  const [protectionDays, setProtectionDays] = useState<number>(15);
  const [remark, setRemark] = useState("");

  const selectedProject = useMemo(
    () => projects.find((p) => Number(p.id) === Number(projectId)) || null,
    [projects, projectId]
  );

  const previewText = useMemo(() => {
    const p = selectedProject;
    if (!p) return "请选择要报备的在售项目";
    const visitDisplay = toApiDateTime(expectedVisitAt).replace("T", " ").slice(0, 16);
    const exp = new Date(Date.now() + protectionDays * 86400 * 1000);
    const expDate = `${exp.getFullYear()}-${pad(exp.getMonth() + 1)}-${pad(exp.getDate())}`;
    return [
      `【新房报备】${p.projectName}`,
      `客户称呼：${customerName || "意向客户"}`,
      `客户电话：${customerPhoneMasked || "到访现场补录"}`,
      `预计到访：${visitDisplay}`,
      `渠道顾问：${advisorName || "-"}`,
      p.filingContactName || p.filingContactPhone
        ? `报备对接：${p.filingContactName || "-"}${p.filingContactPhone ? `（${p.filingContactPhone}）` : ""}`
        : "",
      `保护周期：${protectionDays}天（至 ${expDate}）`,
      remark.trim() ? `备注说明：${remark.trim()}` : ""
    ]
      .filter(Boolean)
      .join("\n");
  }, [selectedProject, expectedVisitAt, protectionDays, customerName, customerPhoneMasked, advisorName, remark]);

  const loadAll = async () => {
    if (!opportunityId) return;
    setLoading(true);
    try {
      const [fl, ps] = await Promise.all([
        listReOpportunityFilings(opportunityId),
        projects.length ? Promise.resolve(projects) : listReProjects(false, { size: 100 })
      ]);
      setFilings(fl);
      const sorted = [...(ps || [])].sort((a, b) => {
        const ab = String(a.city || "").includes("北京") ? 0 : 1;
        const bb = String(b.city || "").includes("北京") ? 0 : 1;
        return ab - bb;
      });
      setProjects(sorted);
      setProjectId((prev) => prev ?? (sorted.length ? Number(sorted[0].id) : undefined));
      setExpectedVisitAt((prev) => prev || defaultVisitInputValue());
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "加载报备信息失败"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && opportunityId) {
      void loadAll();
    }
  }, [open, opportunityId]);

  const submitFiling = async () => {
    if (!opportunityId || !projectId) {
      toast.warning("请先选择报备楼盘");
      return;
    }
    setSaving(true);
    try {
      const created = await createReOpportunityFiling(opportunityId, {
        projectId,
        expectedVisitAt: toApiDateTime(expectedVisitAt),
        protectionDays,
        remark: remark.trim() || undefined
      });
      setRemark("");
      void invalidateReDomain(qc, ["filings", { opportunityDetail: opportunityId }]);
      await loadAll();
      onUpdated?.();
      await copyTextWithToast(created.filingText || previewText, "报备成功，文案已复制到剪贴板");
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "保存报备失败"));
    } finally {
      setSaving(false);
    }
  };

  const handleRenew = async (row: ReProjectFilingRecord) => {
    try {
      const updated = await renewReFiling(row.id, row.protectionDays || 15);
      void invalidateReDomain(qc, opportunityId ? ["filings", { opportunityDetail: opportunityId }] : ["filings"]);
      await loadAll();
      onUpdated?.();
      await copyTextWithToast(updated.filingText, `已续报备 ${updated.protectionDays} 天并复制文案`);
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "续报备失败"));
    }
  };

  const handleVisited = async (row: ReProjectFilingRecord) => {
    try {
      await markReFilingVisited(row.id);
      void invalidateReDomain(qc, opportunityId ? ["filings", { opportunityDetail: opportunityId }] : ["filings"]);
      await loadAll();
      onUpdated?.();
      toast.success("已标记到访确客");
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "确客操作失败"));
    }
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title="一键生成楼盘报备单 · 保护期追踪"
      maxWidth="680px"
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
          <Button variant="primary" loading={saving} onClick={() => void submitFiling()}>
            保存报备并复制发微信
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 text-xs">
        {loading && filings.length === 0 && projects.length === 0 && (
          <div className="sb-delayed-loading py-6 text-center text-fg-muted">正在加载报备数据…</div>
        )}

        {filings.length > 0 && (
          <div className="flex flex-col gap-2">
            <div className="text-sm font-bold text-fg">已报备楼盘与保护期倒计时（{filings.length}）</div>
            {filings.map((item) => (
              <div key={item.id} className="rounded-xl border border-line bg-surface-subtle p-3">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-fg">{item.projectName}</span>
                  <StatusBadge tone={statusTone(item.effectiveStatus)}>
                    {item.statusLabel} · {item.countdownText}
                  </StatusBadge>
                </div>
                <div className="mb-2 flex flex-wrap justify-between gap-2 text-xs text-fg-muted">
                  <span>
                    报备对接：{item.filingContactName || "-"} {item.filingContactPhone || ""}
                  </span>
                  <span className="tabular-nums">到期时间：{item.expiresAt}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="xs"
                    variant="soft"
                    onClick={() => void copyTextWithToast(item.filingText, "标准报备文案已复制，可直接发微信")}
                  >
                    复制微信文案
                  </Button>
                  {item.effectiveStatus !== "VISITED" && (
                    <>
                      <Button size="xs" variant="outline" onClick={() => void handleRenew(item)}>
                        续报备
                      </Button>
                      <Button size="xs" variant="outline" onClick={() => void handleVisited(item)}>
                        确认到访
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-3">
          <div className="text-sm font-bold text-fg">发起新报备</div>

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">报备楼盘 *</label>
            <Select
              value={projectId ? String(projectId) : "__NONE__"}
              onValueChange={(v) => setProjectId(v === "__NONE__" ? undefined : Number(v))}
              placeholder="搜索并选择在售楼盘"
              options={[
                { value: "__NONE__", label: "请选择在售楼盘" },
                ...projects.map((p) => ({
                  value: String(p.id),
                  label: `${p.projectName}（${p.city || ""}${p.district ? "·" + p.district : ""}）`
                }))
              ]}
            />
          </div>

          {selectedProject && (selectedProject.filingContactName || selectedProject.filingContactPhone) && (
            <div className="flex items-center gap-2">
              <span className="font-medium text-fg-secondary">案场报备人</span>
              <StatusBadge tone="neutral">
                {selectedProject.filingContactName || "-"} · {selectedProject.filingContactPhone || "-"}
              </StatusBadge>
            </div>
          )}

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">预计到访</label>
            <Input
              type="datetime-local"
              value={expectedVisitAt}
              onChange={(e) => setExpectedVisitAt(e.target.value)}
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">保护周期</label>
            <SegmentedTabs
              size="sm"
              value={String(protectionDays)}
              onChange={(v) => setProtectionDays(Number(v))}
              options={[
                { value: "7", label: "7 天" },
                { value: "15", label: "15 天（推荐）" },
                { value: "30", label: "30 天" }
              ]}
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">报备备注</label>
            <Input
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              placeholder="选填，如：自驾到访 / 需专车接送"
            />
          </div>

          <div className="rounded-xl border border-dashed border-blue-300 bg-blue-50/50 p-3">
            <div className="mb-1.5 text-xs font-semibold text-blue-700">标准微信报备文案预览</div>
            <pre className="m-0 whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-fg">
              {previewText}
            </pre>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}

export default ReProjectFilingDialog;
