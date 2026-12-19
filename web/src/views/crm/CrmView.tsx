import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import type { EChartsOption } from "echarts";
import { toast } from "sonner";
import { ArrowRightLeft, Check, Download, Lock, MessageSquarePlus, Plus, Sparkles, Trash2, Unlock } from "lucide-react";
import {
  addCrmFollowUpRecord,
  approveCrmContract,
  approveCrmReceivable,
  claimCrmCustomer,
  convertClueToCustomer,
  createCrmBusiness,
  createCrmClue,
  createCrmContract,
  createCrmCustomer,
  createCrmReceivable,
  deleteCrmBusiness,
  deleteCrmClue,
  deleteCrmContract,
  deleteCrmCustomer,
  deleteCrmReceivable,
  getCrmQuickPhrases,
  getCrmStatistics,
  listCrmBusinesses,
  listCrmClues,
  listCrmContracts,
  listCrmCustomers,
  listCrmFollowUpRecords,
  listCrmReceivables,
  returnCustomerToPool,
  toggleCustomerLock,
  updateCrmBusinessStage,
  updateCrmQuickPhrases,
  type CrmBusinessRow,
  type CrmClueRow,
  type CrmContractRow,
  type CrmCustomerRow,
  type CrmReceivableRow
} from "@saas-basics/core-sdk/api/crm";
import { fetchCrmCopilotSuggestion } from "@saas-basics/core-sdk/api/ai";
import { ExportDialog } from "@/components/platform/ExportDialog";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { formatDateTime } from "@saas-basics/shared-domain";
import {
  Button,
  ControlSurface,
  Input,
  KpiStrip,
  ModalDialog,
  ProDataTable,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard,
  Textarea,
  WorkspaceDrawer,
  gateOpen
} from "@saas-basics/ui";
import { useEChart } from "@/app/useEChart";
import { useAuthStore } from "@/stores/auth";

type CrmTab = "customers" | "clues" | "businesses" | "contracts" | "receivables";

const CRM_SOURCE_LABEL: Record<string, string> = {
  REFERRAL: "转介绍",
  EXHIBITION: "展会活动",
  ONLINE: "线上渠道",
  ONLINE_AD: "线上推广",
  WALK_IN: "自然到访",
  PHONE: "电话咨询",
  WECHAT: "微信获客",
  CHANNEL: "渠道合作",
  OTHER: "其他渠道"
};

const CRM_CLUE_STATUS_LABEL: Record<string, string> = {
  NEW: "新线索",
  FOLLOWING: "跟进中",
  CONVERTED: "已转化",
  INVALID: "无效线索"
};

const CRM_AUDIT_STATUS_LABEL: Record<string, string> = {
  DRAFT: "草稿",
  PENDING: "待审核",
  APPROVED: "已通过",
  REJECTED: "已驳回"
};

const CRM_INDUSTRY_LABEL: Record<string, string> = {
  DEFAULT: "通用行业",
  REAL_ESTATE: "房地产",
  IT: "信息技术",
  INTERNET: "互联网",
  FINANCE: "金融服务",
  MANUFACTURING: "智能制造",
  RETAIL: "新零售",
  EDUCATION: "教育培训",
  HEALTHCARE: "医疗健康",
  ENERGY: "新能源",
  NEW_ENERGY: "新能源",
  LOGISTICS: "物流供应链",
  SUPPLY_CHAIN: "供应链物流",
  GOVERNMENT: "政企服务",
  OTHER: "其他行业"
};

const CRM_FOLLOW_TYPE_LABEL: Record<string, string> = {
  CALL: "电话沟通",
  PHONE: "电话沟通",
  WECHAT: "微信跟进",
  VISIT: "上门拜访",
  SMS: "短信联系",
  EMAIL: "邮件沟通",
  MEETING: "会议洽谈",
  HANDOVER: "交接转派",
  APPOINTMENT: "预约拜访",
  INVITATION: "邀约到访",
  FOLLOW_UP: "跟进记录",
  NOTE: "备忘记录",
  OTHER: "其他跟进"
};

const CRM_RISK_LEVEL_LABEL: Record<string, string> = {
  CRITICAL: "极高风险",
  HIGH: "高风险",
  MEDIUM: "中风险",
  LOW: "低风险"
};

function localizeCrmFollowContent(content?: string | null): string {
  if (!content) return "-";
  return content
    .replace(/\bCANCELLED\b|\bCANCELED\b/gi, "已取消")
    .replace(/\bCOMPLETED\b/gi, "已完成")
    .replace(/\bSCHEDULED\b/gi, "已预约")
    .replace(/\bNO_SHOW\b/gi, "未到访")
    .replace(/\bRESCHEDULED\b/gi, "已改期");
}

function labelCrmEnum(map: Record<string, string>, raw?: string | null): string {
  if (!raw) return "-";
  const key = raw.trim().toUpperCase();
  return map[key] || raw;
}

const STAGE_LABEL: Record<string, string> = {
  INITIAL: "初步接洽",
  PROPOSAL: "方案报价",
  NEGOTIATION: "商务谈判",
  WON: "赢单成交",
  LOST: "丢单关闭"
};

export default function CrmView() {
  const qc = useQueryClient();
  const canWrite = useAuthStore((s) => s.hasPermission("crm:customer:create"));
  const canClaim = useAuthStore((s) => s.hasPermission("crm:customer:claim"));
  const canReturn = useAuthStore((s) => s.hasPermission("crm:customer:return"));
  const [searchParams] = useSearchParams();
  const poolParam = searchParams.get("pool");
  const customerIdParam = searchParams.get("customerId");
  const handledCustomerParamRef = useRef<string | null>(null);

  const [tab, setTab] = useState<CrmTab>("customers");
  const [poolFilter, setPoolFilter] = useState<number>(() =>
    poolParam === "1" || poolParam === "people" || poolParam === "public" || poolParam === "true" ? 1 : 0
  );

  const targetCustomerId = useMemo(() => {
    if (!customerIdParam) return null;
    const parsed = Number(customerIdParam);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }, [customerIdParam]);

  useEffect(() => {
    if (!poolParam) return;
    setTab("customers");
    if (poolParam === "1" || poolParam === "people" || poolParam === "public" || poolParam === "true") {
      setPoolFilter(1);
    } else if (poolParam === "0" || poolParam === "private" || poolParam === "false") {
      setPoolFilter(0);
    }
  }, [poolParam]);

  const [followTarget, setFollowTarget] = useState<{ bizType: string; bizId: number; title: string } | null>(null);
  const [followForm, setFollowForm] = useState({ followType: "CALL", content: "" });
  const [exportOpen, setExportOpen] = useState(false);
  const [newPhrase, setNewPhrase] = useState("");
  const [copilotRes, setCopilotRes] = useState<{
    riskLevel: string;
    riskSummary: string;
    suggestedPitch: string;
  } | null>(null);

  const quickPhrasesQ = useQuery({
    queryKey: ["crm", "quick-phrases"],
    queryFn: async () => (await getCrmQuickPhrases()).data ?? []
  });

  const savePhrasesMut = useMutation({
    mutationFn: (phrases: string[]) => updateCrmQuickPhrases(phrases),
    onSuccess: () => {
      toast.success("快捷跟进常用语已更新");
      setNewPhrase("");
      void qc.invalidateQueries({ queryKey: ["crm", "quick-phrases"] });
    }
  });

  const copilotMut = useMutation({
    mutationFn: () => {
      if (!followTarget) throw new Error("未选择跟进对象");
      return fetchCrmCopilotSuggestion(followTarget.bizType, followTarget.bizId);
    },
    onSuccess: (res) => {
      setCopilotRes(res);
      toast.success("AI 销售话术建议已生成");
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "AI 销售建议生成失败"))
  });

  const [custModal, setCustModal] = useState(false);
  const [custForm, setCustForm] = useState({ name: "", industry: "企业服务", level: "B", source: "官网获客", mobile: "" });

  const [clueModal, setClueModal] = useState(false);
  const [clueForm, setClueForm] = useState({ name: "", contactName: "", mobile: "", source: "线上渠道" });

  const [bizModal, setBizModal] = useState(false);
  const [bizForm, setBizForm] = useState({ name: "", customerId: 0, totalPrice: 50000, stage: "INITIAL", winRate: 30 });

  const [contractModal, setContractModal] = useState(false);
  const [contractForm, setContractForm] = useState({ name: "", customerId: 0, totalPrice: 50000 });

  const [recvModal, setRecvModal] = useState(false);
  const [recvForm, setRecvForm] = useState({ contractId: 0, price: 20000, payType: "BANK_TRANSFER" });

  const statsQ = useQuery({ queryKey: ["crm", "stats"], queryFn: async () => (await getCrmStatistics()).data });
  const customersQ = useQuery({
    queryKey: ["crm", "customers", poolFilter],
    queryFn: async () => (await listCrmCustomers({ isPool: poolFilter })).data ?? []
  });

  useEffect(() => {
    if (!targetCustomerId) {
      handledCustomerParamRef.current = null;
      return;
    }
    setTab("customers");
    if (customersQ.isLoading) return;
    const key = `${targetCustomerId}:${poolFilter}`;
    if (handledCustomerParamRef.current === key) return;
    const matched = (customersQ.data ?? []).find((c) => c.id === targetCustomerId);
    if (matched) {
      handledCustomerParamRef.current = key;
      setFollowTarget({ bizType: "CUSTOMER", bizId: matched.id, title: matched.name });
    } else if (handledCustomerParamRef.current === null) {
      handledCustomerParamRef.current = key;
      setFollowTarget({ bizType: "CUSTOMER", bizId: targetCustomerId, title: `客户 #${targetCustomerId}` });
    }
  }, [targetCustomerId, poolFilter, customersQ.isLoading, customersQ.data]);
  const cluesQ = useQuery({
    queryKey: ["crm", "clues"],
    queryFn: async () => (await listCrmClues()).data ?? [],
    enabled: tab === "clues"
  });
  const businessesQ = useQuery({
    queryKey: ["crm", "businesses"],
    queryFn: async () => (await listCrmBusinesses()).data ?? [],
    enabled: tab === "businesses"
  });
  const contractsQ = useQuery({
    queryKey: ["crm", "contracts"],
    queryFn: async () => (await listCrmContracts()).data ?? [],
    enabled: tab === "contracts" || tab === "receivables"
  });
  const receivablesQ = useQuery({
    queryKey: ["crm", "receivables"],
    queryFn: async () => (await listCrmReceivables()).data ?? [],
    enabled: tab === "receivables"
  });
  const followQ = useQuery({
    queryKey: ["crm", "followups", followTarget?.bizType ?? "", followTarget?.bizId ?? 0],
    queryFn: async () =>
      (await listCrmFollowUpRecords({ bizType: followTarget!.bizType, bizId: followTarget!.bizId })).data ?? [],
    enabled: Boolean(followTarget),
    placeholderData: undefined
  });

  const invalidateCrm = () => {
    void qc.invalidateQueries({ queryKey: ["crm"] });
  };

  const createCustMut = useMutation({
    mutationFn: () => createCrmCustomer({ ...custForm, isPool: poolFilter }),
    onSuccess: () => {
      toast.success("客户档案已创建");
      setCustModal(false);
      invalidateCrm();
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "新建客户失败"))
  });

  const createClueMut = useMutation({
    mutationFn: () => createCrmClue(clueForm),
    onSuccess: () => {
      toast.success("销售线索已录入");
      setClueModal(false);
      invalidateCrm();
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "录入线索失败"))
  });

  const createBizMut = useMutation({
    mutationFn: () =>
      createCrmBusiness({
        ...bizForm,
        customerId: bizForm.customerId || customersQ.data?.[0]?.id || 1
      }),
    onSuccess: () => {
      toast.success("商机已创建");
      setBizModal(false);
      invalidateCrm();
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "创建商机失败"))
  });

  const createContractMut = useMutation({
    mutationFn: () =>
      createCrmContract({
        ...contractForm,
        customerId: contractForm.customerId || customersQ.data?.[0]?.id || 1
      }),
    onSuccess: () => {
      toast.success("商务合同已登记");
      setContractModal(false);
      invalidateCrm();
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "登记合同失败"))
  });

  const createRecvMut = useMutation({
    mutationFn: () => {
      const c = contractsQ.data?.find((x) => x.id === recvForm.contractId) ?? contractsQ.data?.[0];
      return createCrmReceivable({
        contractId: c?.id ?? 1,
        customerId: c?.customerId ?? 1,
        price: recvForm.price,
        payType: recvForm.payType
      });
    },
    onSuccess: () => {
      toast.success("回款记录已提交");
      setRecvModal(false);
      invalidateCrm();
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "登记回款失败"))
  });

  const addFollowMut = useMutation({
    mutationFn: () =>
      addCrmFollowUpRecord({
        bizType: followTarget!.bizType,
        bizId: followTarget!.bizId,
        followType: followForm.followType,
        content: followForm.content
      }),
    onSuccess: () => {
      toast.success("跟进记录已保存");
      setFollowForm({ ...followForm, content: "" });
      void qc.invalidateQueries({ queryKey: ["crm", "followups"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "提交跟进失败"))
  });

  const funnelOption = useMemo<EChartsOption | null>(() => {
    const list = businessesQ.data ?? [];
    if (list.length === 0) return null;
    const stages = ["INITIAL", "PROPOSAL", "NEGOTIATION", "WON"];
    return {
      tooltip: { trigger: "axis" },
      grid: { top: 20, left: 56, right: 20, bottom: 28 },
      xAxis: { type: "category", data: stages.map((s) => STAGE_LABEL[s]) },
      yAxis: { type: "value" },
      series: [
        {
          name: "商机金额",
          type: "bar",
          barMaxWidth: 34,
          itemStyle: { color: "#1677ff", borderRadius: [4, 4, 0, 0] },
          data: stages.map((s) =>
            list.filter((b) => b.stage === s).reduce((acc, cur) => acc + Number(cur.totalPrice ?? 0), 0)
          )
        }
      ]
    };
  }, [businessesQ.data]);

  const funnelChartRef = useEChart(funnelOption);

  const custCols: ColumnDef<CrmCustomerRow, unknown>[] = [
    {
      accessorKey: "name",
      header: "客户名称 / 编码",
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          <div>
            <div className="font-medium text-fg">{row.original.name}</div>
            <div className="font-mono text-[11px] text-fg-muted">
              {row.original.customerCode} · {labelCrmEnum(CRM_INDUSTRY_LABEL, row.original.industry)}
            </div>
          </div>
          {targetCustomerId === row.original.id && <StatusBadge tone="primary">当前定位</StatusBadge>}
          {row.original.lockStatus === 1 && <StatusBadge tone="danger">锁定</StatusBadge>}
        </div>
      )
    },
    { accessorKey: "level", header: "级别", size: 78, meta: { align: "center" }, cell: ({ row }) => <StatusBadge tone={row.original.level === "A" ? "danger" : "warning"}>{row.original.level}级</StatusBadge> },
    { accessorKey: "mobile", header: "联系电话", size: 126, cell: ({ row }) => <span className="font-mono text-xs">{row.original.mobile || "-"}</span> },
    { accessorKey: "ownerUserName", header: "归属", size: 100, cell: ({ row }) => <span className="text-xs text-fg-secondary">{row.original.ownerUserName || "公海池"}</span> },
    {
      id: "ops",
      header: "操作",
      size: 210,
      meta: { align: "right" },
      cell: ({ row }) => (
        <div className="inline-flex gap-1">
          <Button
            variant="ghost"
            size="xs"
            onMouseEnter={() => {
              const bizId = row.original.id;
              void qc.prefetchQuery({
                queryKey: ["crm", "followups", "CUSTOMER", bizId],
                queryFn: async () => (await listCrmFollowUpRecords({ bizType: "CUSTOMER", bizId })).data ?? []
              });
            }}
            onPointerDown={() => {
              const bizId = row.original.id;
              void qc.prefetchQuery({
                queryKey: ["crm", "followups", "CUSTOMER", bizId],
                queryFn: async () => (await listCrmFollowUpRecords({ bizType: "CUSTOMER", bizId })).data ?? []
              });
            }}
            onClick={() => {
              const bizId = row.original.id;
              void gateOpen(
                () =>
                  qc.prefetchQuery({
                    queryKey: ["crm", "followups", "CUSTOMER", bizId],
                    queryFn: async () => (await listCrmFollowUpRecords({ bizType: "CUSTOMER", bizId })).data ?? []
                  }),
                () => setFollowTarget({ bizType: "CUSTOMER", bizId, title: row.original.name }),
                150
              );
            }}
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            跟进
          </Button>
          {poolFilter === 1 ? (
            canClaim && (
              <Button
                variant="soft"
                size="xs"
                onClick={() =>
                  void claimCrmCustomer(row.original.id).then(() => {
                    toast.success("已成功认领至私海客户");
                    invalidateCrm();
                  })
                }
              >
                认领
              </Button>
            )
          ) : (
            <>
              {canReturn && (
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() =>
                    void returnCustomerToPool(row.original.id).then(() => {
                      toast.success("已退回公海池");
                      invalidateCrm();
                    })
                  }
                >
                  退公海
                </Button>
              )}
              {canWrite && (
                <Button
                  variant="ghost"
                  size="iconSm"
                  onClick={() =>
                    void toggleCustomerLock(row.original.id).then(() => {
                      toast.success("客户锁定状态已更新");
                      invalidateCrm();
                    })
                  }
                  title="锁定/解锁"
                >
                  {row.original.lockStatus === 1 ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                </Button>
              )}
            </>
          )}
          {canWrite && (
            <Button
              variant="ghost"
              size="iconSm"
              title="删除客户"
              aria-label="删除客户"
              onClick={() =>
                void deleteCrmCustomer(row.original.id).then(() => {
                  toast.success("客户已移入回收站");
                  invalidateCrm();
                })
              }
            >
              <Trash2 className="h-3.5 w-3.5 text-danger" />
            </Button>
          )}
        </div>
      )
    }
  ];

  const clueCols: ColumnDef<CrmClueRow, unknown>[] = [
    { accessorKey: "name", header: "线索名称" },
    { accessorKey: "contactName", header: "联系人", size: 96 },
    { accessorKey: "mobile", header: "手机号", size: 125, cell: ({ row }) => <span className="font-mono text-xs">{row.original.mobile}</span> },
    {
      accessorKey: "source",
      header: "渠道",
      size: 96,
      cell: ({ row }) => (
        <span className="text-xs text-fg-secondary">
          {labelCrmEnum(CRM_SOURCE_LABEL, row.original.source)}
        </span>
      )
    },
    {
      accessorKey: "status",
      header: "状态",
      size: 96,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={row.original.status === "CONVERTED" ? "success" : "warning"}>
          {labelCrmEnum(CRM_CLUE_STATUS_LABEL, row.original.status)}
        </StatusBadge>
      )
    },
    {
      id: "ops",
      header: "操作",
      size: 162,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <div className="inline-flex gap-1">
            {row.original.status !== "CONVERTED" && (
              <Button
                variant="soft"
                size="xs"
                onClick={() =>
                  void convertClueToCustomer(row.original.id).then(() => {
                    toast.success("线索已转化为正式客户");
                    invalidateCrm();
                  })
                }
              >
                <ArrowRightLeft className="h-3 w-3" />
                转客户
              </Button>
            )}
            <Button
              variant="ghost"
              size="iconSm"
              title="删除线索"
              aria-label="删除线索"
              onClick={() =>
                void deleteCrmClue(row.original.id).then(() => {
                  toast.success("线索已删除");
                  invalidateCrm();
                })
              }
            >
              <Trash2 className="h-3.5 w-3.5 text-danger" />
            </Button>
          </div>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  const bizCols: ColumnDef<CrmBusinessRow, unknown>[] = [
    {
      accessorKey: "name",
      header: "商机名称 / 客户",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.name}</div>
          <div className="text-[11px] text-fg-muted">{row.original.customerName} · {row.original.businessCode}</div>
        </div>
      )
    },
    { accessorKey: "totalPrice", header: "预估金额", size: 120, meta: { align: "right" }, cell: ({ row }) => <span className="tabular-nums font-medium">¥{Number(row.original.totalPrice ?? 0).toLocaleString()}</span> },
    { accessorKey: "stage", header: "阶段", size: 108, meta: { align: "center" }, cell: ({ row }) => <StatusBadge tone={row.original.stage === "WON" ? "success" : "primary"}>{STAGE_LABEL[row.original.stage] || row.original.stage}</StatusBadge> },
    { accessorKey: "winRate", header: "赢单率", size: 84, meta: { align: "right" }, cell: ({ row }) => <span className="tabular-nums text-xs">{row.original.winRate}%</span> },
    {
      id: "ops",
      header: "操作",
      size: 146,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <div className="inline-flex gap-1">
            {row.original.stage !== "WON" && (
              <Button
                variant="soft"
                size="xs"
                onClick={() =>
                  void updateCrmBusinessStage(row.original.id, { stage: "WON", winRate: 100 }).then(() => {
                    toast.success("商机已标记赢单");
                    invalidateCrm();
                  })
                }
              >
                赢单
              </Button>
            )}
            <Button
              variant="ghost"
              size="iconSm"
              title="删除商机"
              aria-label="删除商机"
              onClick={() =>
                void deleteCrmBusiness(row.original.id).then(() => {
                  toast.success("商机已删除");
                  invalidateCrm();
                })
              }
            >
              <Trash2 className="h-3.5 w-3.5 text-danger" />
            </Button>
          </div>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  const contractCols: ColumnDef<CrmContractRow, unknown>[] = [
    {
      accessorKey: "name",
      header: "合同名称 / 编号",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.name}</div>
          <div className="font-mono text-[11px] text-fg-muted">{row.original.contractNo} · {row.original.customerName}</div>
        </div>
      )
    },
    { accessorKey: "totalPrice", header: "合同金额", size: 120, meta: { align: "right" }, cell: ({ row }) => <span className="tabular-nums font-semibold">¥{Number(row.original.totalPrice ?? 0).toLocaleString()}</span> },
    {
      accessorKey: "status",
      header: "审批态",
      size: 100,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={row.original.status === "APPROVED" ? "success" : "warning"}>
          {labelCrmEnum(CRM_AUDIT_STATUS_LABEL, row.original.status)}
        </StatusBadge>
      )
    },
    {
      id: "ops",
      header: "操作",
      size: 138,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <div className="inline-flex gap-1">
            {row.original.status !== "APPROVED" && (
              <Button
                variant="soft"
                size="xs"
                onClick={() =>
                  void approveCrmContract(row.original.id, true).then(() => {
                    toast.success("合同已审核生效");
                    invalidateCrm();
                  })
                }
              >
                <Check className="h-3 w-3" />
                审核
              </Button>
            )}
            <Button
              variant="ghost"
              size="iconSm"
              title="删除合同"
              aria-label="删除合同"
              onClick={() =>
                void deleteCrmContract(row.original.id).then(() => {
                  toast.success("合同已删除");
                  invalidateCrm();
                })
              }
            >
              <Trash2 className="h-3.5 w-3.5 text-danger" />
            </Button>
          </div>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  const recvCols: ColumnDef<CrmReceivableRow, unknown>[] = [
    { accessorKey: "receivableNo", header: "回款单号", cell: ({ row }) => <span className="font-mono text-xs font-medium">{row.original.receivableNo}</span> },
    { accessorKey: "contractName", header: "关联合同" },
    { accessorKey: "price", header: "回款金额", size: 120, meta: { align: "right" }, cell: ({ row }) => <span className="tabular-nums font-semibold text-success">¥{Number(row.original.price ?? 0).toLocaleString()}</span> },
    {
      accessorKey: "status",
      header: "核销态",
      size: 96,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={row.original.status === "APPROVED" ? "success" : "warning"}>
          {labelCrmEnum(CRM_AUDIT_STATUS_LABEL, row.original.status)}
        </StatusBadge>
      )
    },
    {
      id: "ops",
      header: "操作",
      size: 138,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <div className="inline-flex gap-1">
            {row.original.status !== "APPROVED" && (
              <Button
                variant="soft"
                size="xs"
                onClick={() =>
                  void approveCrmReceivable(row.original.id).then(() => {
                    toast.success("回款已确认到账");
                    invalidateCrm();
                  })
                }
              >
                <Check className="h-3 w-3" />
                核销
              </Button>
            )}
            <Button
              variant="ghost"
              size="iconSm"
              title="删除回款单"
              aria-label="删除回款单"
              onClick={() =>
                void deleteCrmReceivable(row.original.id).then(() => {
                  toast.success("回款单已删除");
                  invalidateCrm();
                })
              }
            >
              <Trash2 className="h-3.5 w-3.5 text-danger" />
            </Button>
          </div>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  const s = statsQ.data;

  return (
    <ControlSurface
      title="客户关系管理 (CRM)"
      actions={
        <SegmentedTabs
          value={tab}
          onChange={setTab}
          options={[
            { value: "customers", label: "客户档案与公海" },
            { value: "clues", label: "销售线索" },
            { value: "businesses", label: "商机漏斗" },
            { value: "contracts", label: "商务合同" },
            { value: "receivables", label: "财务回款" }
          ]}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <KpiStrip
          columns={4}
          items={[
            { label: "客户总数 / 公海池", value: `${s?.totalCustomerCount ?? 0} / ${s?.poolCustomerCount ?? 0}`, tone: "brand" },
            { label: "商机管线总额", value: `¥${Number(s?.totalBusinessAmount ?? 0).toLocaleString()}` },
            { label: "已签合同总额", value: `¥${Number(s?.contractWonAmount ?? 0).toLocaleString()}`, tone: "success" },
            { label: "实收财务回款", value: `¥${Number(s?.receivableReceivedAmount ?? 0).toLocaleString()}`, tone: "success" }
          ]}
        />

        {tab === "customers" && (
          <SurfaceCard>
            <ProDataTable
              tableId="crm-customers"
              data={customersQ.data ?? []}
              columns={custCols}
              loading={customersQ.isLoading}
              searchPlaceholder="搜索客户名称、编码或手机号..."
              toolbarLeft={
                <SegmentedTabs
                  value={String(poolFilter)}
                  onChange={(v) => setPoolFilter(Number(v))}
                  options={[
                    { value: "0", label: "我的私海客户" },
                    { value: "1", label: "公共客户公海池" }
                  ]}
                />
              }
              toolbarRight={
                <>
                  <Button variant="outline" size="xs" onClick={() => setExportOpen(true)}>
                    <Download className="h-3.5 w-3.5" />
                    安全导出
                  </Button>
                  {canWrite && (
                    <Button variant="primary" size="xs" onClick={() => setCustModal(true)}>
                      <Plus className="h-3.5 w-3.5" />
                      新建客户
                    </Button>
                  )}
                </>
              }
            />
          </SurfaceCard>
        )}

        {tab === "clues" && (
          <SurfaceCard>
            <ProDataTable
              tableId="crm-clues"
              data={cluesQ.data ?? []}
              columns={clueCols}
              loading={cluesQ.isLoading}
              toolbarRight={
                canWrite ? (
                  <Button variant="primary" size="xs" onClick={() => setClueModal(true)}>
                    <Plus className="h-3.5 w-3.5" />
                    录入线索
                  </Button>
                ) : undefined
              }
            />
          </SurfaceCard>
        )}

        {tab === "businesses" && (
          <div className="flex flex-col gap-4">
            {funnelOption && (
              <SurfaceCard>
                <div className="mb-2 text-sm font-semibold text-fg">商机阶段金额分布漏斗</div>
                <div ref={funnelChartRef} className="h-[210px] w-full" />
              </SurfaceCard>
            )}
            <SurfaceCard>
              <ProDataTable
                tableId="crm-businesses"
                data={businessesQ.data ?? []}
                columns={bizCols}
                loading={businessesQ.isLoading}
                toolbarRight={
                  canWrite ? (
                    <Button variant="primary" size="xs" onClick={() => setBizModal(true)}>
                      <Plus className="h-3.5 w-3.5" />
                      新建商机
                    </Button>
                  ) : undefined
                }
              />
            </SurfaceCard>
          </div>
        )}

        {tab === "contracts" && (
          <SurfaceCard>
            <ProDataTable
              tableId="crm-contracts"
              data={contractsQ.data ?? []}
              columns={contractCols}
              loading={contractsQ.isLoading}
              toolbarRight={
                canWrite ? (
                  <Button variant="primary" size="xs" onClick={() => setContractModal(true)}>
                    <Plus className="h-3.5 w-3.5" />
                    登记合同
                  </Button>
                ) : undefined
              }
            />
          </SurfaceCard>
        )}

        {tab === "receivables" && (
          <SurfaceCard>
            <ProDataTable
              tableId="crm-receivables"
              data={receivablesQ.data ?? []}
              columns={recvCols}
              loading={receivablesQ.isLoading}
              toolbarRight={
                canWrite ? (
                  <Button variant="primary" size="xs" onClick={() => setRecvModal(true)}>
                    <Plus className="h-3.5 w-3.5" />
                    录入回款
                  </Button>
                ) : undefined
              }
            />
          </SurfaceCard>
        )}
      </div>

      {/* Follow-up Drawer */}
      <WorkspaceDrawer
        open={Boolean(followTarget)}
        onOpenChange={(o) => {
          if (!o) {
            setFollowTarget(null);
            setCopilotRes(null);
          }
        }}
        title={`客户跟进时间线 · ${followTarget?.title || ""}`}
        width="560px"
      >
        <div className="flex flex-col gap-3">
          <div className="rounded-xl border border-brand-border bg-brand-soft/40 p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-brand-text">
                <Sparkles className="h-3.5 w-3.5" />
                AI 销售话术副驾驶
              </span>
              <Button variant="soft" size="xs" loading={copilotMut.isPending} onClick={() => copilotMut.mutate()}>
                生成破冰与促单话术
              </Button>
            </div>
            {copilotRes && (
              <div className="space-y-1.5 rounded-lg bg-surface p-2.5">
                <div className="flex items-center gap-2">
                  <StatusBadge tone={copilotRes.riskLevel === "HIGH" ? "danger" : "warning"}>
                    风险：{labelCrmEnum(CRM_RISK_LEVEL_LABEL, copilotRes.riskLevel)}
                  </StatusBadge>
                  <span className="text-fg-secondary">{copilotRes.riskSummary}</span>
                </div>
                <p className="text-fg leading-relaxed">{copilotRes.suggestedPitch}</p>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => setFollowForm((f) => ({ ...f, content: copilotRes.suggestedPitch }))}
                >
                  填入跟进记录
                </Button>
              </div>
            )}
          </div>

          {canWrite && (
            <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface-subtle p-3">
              <Select
                value={followForm.followType}
                onValueChange={(v) => setFollowForm({ ...followForm, followType: v })}
                options={[
                  { value: "CALL", label: "电话沟通" },
                  { value: "WECHAT", label: "微信跟进" },
                  { value: "VISIT", label: "上门拜访" }
                ]}
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {(quickPhrasesQ.data ?? []).map((p, idx) => (
                  <button
                    key={`phrase-${idx}-${p}`}
                    type="button"
                    onClick={() => setFollowForm((f) => ({ ...f, content: f.content ? `${f.content} ${p}` : p }))}
                    className="rounded-full border border-line bg-surface px-2 py-0.5 text-[11px] text-fg-secondary hover:border-brand hover:text-brand-text cursor-pointer"
                  >
                    {p}
                  </button>
                ))}
                <input
                  value={newPhrase}
                  onChange={(e) => setNewPhrase(e.target.value)}
                  placeholder="+ 新增常用语"
                  className="h-6 w-28 rounded-full border border-dashed border-line bg-surface px-2 text-[11px] text-fg focus:border-brand focus:outline-none"
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && newPhrase.trim()) {
                      savePhrasesMut.mutate([...(quickPhrasesQ.data ?? []), newPhrase.trim()]);
                    }
                  }}
                />
              </div>
              <Textarea
                rows={3}
                value={followForm.content}
                onChange={(e) => setFollowForm({ ...followForm, content: e.target.value })}
                placeholder="记录沟通纪要与下一步推进计划..."
              />
              <div className="flex justify-end">
                <Button variant="primary" size="xs" loading={addFollowMut.isPending} onClick={() => addFollowMut.mutate()}>
                  提交跟进
                </Button>
              </div>
            </div>
          )}
          <div className="flex flex-col gap-2">
            {(followQ.data ?? []).map((rec, idx) => (
              <div key={`${rec.bizType ?? "fu"}-${rec.id}-${idx}`} className="rounded-xl border border-line bg-surface p-3 text-xs">
                <div className="flex items-center justify-between">
                  <StatusBadge tone="primary">{labelCrmEnum(CRM_FOLLOW_TYPE_LABEL, rec.followType)}</StatusBadge>
                  <span className="tabular-nums text-[11px] text-fg-muted">{rec.contactUserName} · {formatDateTime(rec.createdAt)}</span>
                </div>
                <div className="mt-1.5 text-fg-secondary">{localizeCrmFollowContent(rec.content)}</div>
              </div>
            ))}
          </div>
        </div>
      </WorkspaceDrawer>

      {/* Modals */}
      <ModalDialog open={custModal} onOpenChange={setCustModal} title="新建客户档案" footer={<><Button variant="outline" onClick={() => setCustModal(false)}>取消</Button><Button variant="primary" loading={createCustMut.isPending} onClick={() => createCustMut.mutate()}>保存</Button></>}>
        <div className="flex flex-col gap-3">
          <Input value={custForm.name} onChange={(e) => setCustForm({ ...custForm, name: e.target.value })} placeholder="客户名称" />
          <div className="grid grid-cols-2 gap-3">
            <Input value={custForm.industry} onChange={(e) => setCustForm({ ...custForm, industry: e.target.value })} placeholder="所属行业" />
            <Select value={custForm.level} onValueChange={(v) => setCustForm({ ...custForm, level: v })} options={[{ value: "A", label: "A 级重点" }, { value: "B", label: "B 级标准" }, { value: "C", label: "C 级普通" }]} />
          </div>
          <Input value={custForm.mobile} onChange={(e) => setCustForm({ ...custForm, mobile: e.target.value })} placeholder="联系电话" />
        </div>
      </ModalDialog>

      <ModalDialog open={clueModal} onOpenChange={setClueModal} title="录入销售线索" footer={<><Button variant="outline" onClick={() => setClueModal(false)}>取消</Button><Button variant="primary" loading={createClueMut.isPending} onClick={() => createClueMut.mutate()}>保存</Button></>}>
        <div className="flex flex-col gap-3">
          <Input value={clueForm.name} onChange={(e) => setClueForm({ ...clueForm, name: e.target.value })} placeholder="线索标题 / 需求项目" />
          <div className="grid grid-cols-2 gap-3">
            <Input value={clueForm.contactName} onChange={(e) => setClueForm({ ...clueForm, contactName: e.target.value })} placeholder="联系人" />
            <Input value={clueForm.mobile} onChange={(e) => setClueForm({ ...clueForm, mobile: e.target.value })} placeholder="手机号" />
          </div>
        </div>
      </ModalDialog>

      <ModalDialog open={bizModal} onOpenChange={setBizModal} title="新建销售商机" footer={<><Button variant="outline" onClick={() => setBizModal(false)}>取消</Button><Button variant="primary" loading={createBizMut.isPending} onClick={() => createBizMut.mutate()}>保存</Button></>}>
        <div className="flex flex-col gap-3">
          <Input value={bizForm.name} onChange={(e) => setBizForm({ ...bizForm, name: e.target.value })} placeholder="商机名称" />
          <Select value={String(bizForm.customerId || customersQ.data?.[0]?.id || "")} onValueChange={(v) => setBizForm({ ...bizForm, customerId: Number(v) })} options={(customersQ.data ?? []).map((c) => ({ value: String(c.id), label: c.name }))} placeholder="关联客户" />
          <Input type="number" value={bizForm.totalPrice} onChange={(e) => setBizForm({ ...bizForm, totalPrice: Number(e.target.value) || 0 })} placeholder="预估金额 (元)" />
        </div>
      </ModalDialog>

      <ModalDialog open={contractModal} onOpenChange={setContractModal} title="登记商务合同" footer={<><Button variant="outline" onClick={() => setContractModal(false)}>取消</Button><Button variant="primary" loading={createContractMut.isPending} onClick={() => createContractMut.mutate()}>保存</Button></>}>
        <div className="flex flex-col gap-3">
          <Input value={contractForm.name} onChange={(e) => setContractForm({ ...contractForm, name: e.target.value })} placeholder="合同名称" />
          <Select value={String(contractForm.customerId || customersQ.data?.[0]?.id || "")} onValueChange={(v) => setContractForm({ ...contractForm, customerId: Number(v) })} options={(customersQ.data ?? []).map((c) => ({ value: String(c.id), label: c.name }))} placeholder="签约客户" />
          <Input type="number" value={contractForm.totalPrice} onChange={(e) => setContractForm({ ...contractForm, totalPrice: Number(e.target.value) || 0 })} placeholder="合同总额" />
        </div>
      </ModalDialog>

      <ModalDialog open={recvModal} onOpenChange={setRecvModal} title="登记财务回款" footer={<><Button variant="outline" onClick={() => setRecvModal(false)}>取消</Button><Button variant="primary" loading={createRecvMut.isPending} onClick={() => createRecvMut.mutate()}>提交</Button></>}>
        <div className="flex flex-col gap-3">
          <Select value={String(recvForm.contractId || contractsQ.data?.[0]?.id || "")} onValueChange={(v) => setRecvForm({ ...recvForm, contractId: Number(v) })} options={(contractsQ.data ?? []).map((c) => ({ value: String(c.id), label: `${c.name} (${c.contractNo})` }))} placeholder="关联合同" />
          <Input type="number" value={recvForm.price} onChange={(e) => setRecvForm({ ...recvForm, price: Number(e.target.value) || 0 })} placeholder="回款金额" />
        </div>
      </ModalDialog>
      <ExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        sourceCode="crm_customer"
        defaultTitle="CRM客户档案安全导出"
      />
    </ControlSurface>
  );
}
