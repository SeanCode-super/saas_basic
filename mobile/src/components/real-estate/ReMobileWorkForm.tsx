import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Checkbox, CheckboxGroup, Input, Label, Picker, Text, Textarea, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { hasReAction, mobileWorkUrl } from "@/utils/re-navigation";
import { reGet, rePost, type WorkRow } from "@/utils/re-queues";
import { request } from "@/services/request";
import { localWorkDate } from "../../../../shared/real-estate/calendar";
import "./batch-a.scss";

type FieldInput = {
  key: string;
  label: string;
  type?: "number" | "signed" | "date" | "select" | "month" | "multi" | "textarea";
  source?: string;
  choices?: Record<string, string>;
  optional?: boolean;
  when?: [string, string];
};

type FormSpec = {
  label: string;
  path: string;
  permission: string;
  inputs: FieldInput[];
  method?: "PUT";
  defaults?: Record<string, unknown>;
};

const UPSTREAM: Record<string, [string, string, string]> = {
  projects: ["projects", "list", "查看项目台账"],
  opportunities: ["customers", "opportunities", "查看客户机会"],
  orders: ["contracts", "orders", "查看认购与签约"],
  receipts: ["funds", "receipts", "查看收款凭证"],
  "commissions/ledgers": ["commissions", "payments", "查看佣金计提"]
};

export interface ReMobileWorkFormProps {
  pageKey: string;
  selected?: WorkRow;
  directoryPaths?: string[];
  onSaved?: () => void;
}

export function ReMobileWorkForm({ pageKey, selected, directoryPaths, onSaved }: ReMobileWorkFormProps) {
  const tasks = useMemo<FormSpec[]>(() => {
    const title: FieldInput = { key: "title", label: "事项名称" };
    const due: FieldInput = { key: "dueDate", label: "完成日期", type: "date" };
    const amount: FieldInput = { key: "amount", label: "金额（元）", type: "number" };
    const date: FieldInput = { key: "date", label: "业务日期", type: "date" };
    const month: FieldInput = { key: "month", label: "月份", type: "month" };
    const staff: FieldInput = { key: "ownerUserId", label: "经办同事", type: "select", source: "team/members" };
    const customer: FieldInput = { key: "opportunityId", label: "购房机会", type: "select", source: "opportunities" };
    const project: FieldInput = { key: "projectId", label: "项目", type: "select", source: "projects" };
    const order: FieldInput = { key: "orderId", label: "成交单", type: "select", source: "orders" };
    const target: FormSpec = {
      label: "设置个人目标",
      path: "team/targets",
      method: "PUT",
      permission: "team",
      inputs: [
        staff,
        month,
        { key: "signedUnits", label: "目标套数", type: "number" },
        { key: "signedAmount", label: "目标签约额（元）", type: "number" }
      ]
    };
    const notice: FieldInput[] = [
      title,
      { key: "body", label: "内容", type: "textarea" },
      due,
      { key: "recipients", label: "接收同事", type: "multi", source: "team/members" }
    ];
    const finance: FieldInput[] = [
      order,
      { key: "reference", label: "业务凭证号" },
      { key: "counterparty", label: "收付对象" },
      amount,
      date,
      { key: "evidence", label: "凭据或单据依据", type: "textarea" }
    ];
    const oa: FieldInput[] = [title, project, amount];
    const directExpense: FormSpec = {
      label: "登记项目直接费用",
      path: "expenses",
      permission: "oa",
      inputs: [
        project,
        { key: "expenseCategory", label: "费用类别" },
        { ...date, key: "expenseDate", label: "发生日期" },
        amount,
        { key: "description", label: "费用说明及凭据", type: "textarea" }
      ]
    };
    const forms: Record<string, FormSpec[]> = {
      "team/coaching": [
        { label: "指派陪访或辅导", path: "team/coaching", permission: "team", inputs: [staff, { ...customer, optional: true }, title, due] }
      ],
      "analytics/targets": [target],
      "team/roster": [target],
      "matching/waitlist": [
        {
          label: "登记购房计划",
          path: "home-plans",
          permission: "followup",
          inputs: [
            customer,
            { key: "kind", label: "计划类型", type: "select", choices: { WAITLIST: "候补", REPLACEMENT: "置换" } },
            title,
            due,
            { key: "oldHomeFundsDate", label: "旧房款预计到账日", type: "date", when: ["kind", "REPLACEMENT"] },
            { key: "holdRequestId", label: "本次已生效锁房", type: "select", source: "holds", when: ["kind", "REPLACEMENT"], optional: true },
            { key: "timelineEvidence", label: "预计到账依据", when: ["kind", "REPLACEMENT"] }
          ]
        }
      ],
      "oa/notices": [{ label: "发布公告", path: "staff-notices", permission: "oa_review", inputs: notice, defaults: { kind: "NOTICE" } }],
      "oa/training": [{ label: "安排培训", path: "staff-notices", permission: "oa_review", inputs: notice, defaults: { kind: "TRAINING" } }],
      "oa/expenses": [
        { label: "申请报销", path: "oa-items", permission: "oa", inputs: oa, defaults: { oaKind: "EXPENSE_REIMBURSE" } },
        directExpense
      ],
      "oa/purchasing": [
        { label: "申请采购", path: "oa-items", permission: "oa", inputs: oa, defaults: { oaKind: "PURCHASE" } },
        { label: "申请用印", path: "oa-items", permission: "oa", inputs: [title, { ...project, optional: true }], defaults: { oaKind: "SEAL_USE" } }
      ],
      "contracts/claims": [
        {
          label: "登记外部成交",
          path: "orphan-deals",
          permission: "unit",
          inputs: [
            project,
            { key: "externalDealRef", label: "外部成交凭据号" },
            { key: "buyerMaskedName", label: "脱敏买方称谓", optional: true },
            { key: "unitLabel", label: "成交房号" },
            { key: "dealAmount", label: "成交金额（元）", type: "number" }
          ]
        }
      ],
      "commissions/schemes": [
        {
          label: "新建分佣方案",
          path: "commission-schemes",
          permission: "commission_rules",
          defaults: { productType: "ANY", developerSplitPct: 30, visitSplitPct: 30, closerSplitPct: 40 },
          inputs: [
            project,
            { key: "schemeName", label: "方案名称" },
            {
              key: "productType",
              label: "适用产品",
              type: "select",
              choices: { ANY: "全部产品", RESIDENTIAL: "住宅", PARKING: "车位", SHOP: "商铺", APARTMENT: "公寓", OFFICE: "写字楼" }
            },
            { key: "commissionRatePct", label: "佣金费率（%）", type: "number" },
            { key: "developerSplitPct", label: "获客人比例（%）", type: "number" },
            { key: "visitSplitPct", label: "带看人比例（%）", type: "number" },
            { key: "closerSplitPct", label: "成交人比例（%）", type: "number" },
            { key: "collectionTriggerPct", label: "收款达多少比例后计提（%）", type: "number", optional: true }
          ]
        }
      ],
      "commissions/adjustments": [
        {
          label: "登记跨期调账",
          path: "commissions/adjust-cross-period",
          permission: "commission_adjust",
          inputs: [
            { key: "originalLedgerId", label: "原佣金明细", type: "select", source: "commissions/ledgers" },
            { key: "deltaAmount", label: "调账金额（增加填正、扣减填负）", type: "signed" },
            { ...month, key: "settlementMonth", label: "入账月份" },
            { key: "reason", label: "调账依据", type: "textarea" }
          ]
        },
        {
          label: "登记退佣冲回",
          path: "commissions/clawback",
          permission: "commission_adjust",
          inputs: [
            order,
            { ...month, key: "settlementMonth", label: "入账月份" },
            { key: "reason", label: "冲回原委和依据", type: "textarea" }
          ]
        }
      ],
      "funds/receipts": [
        {
          label: "登记收款凭证",
          path: "receipts",
          permission: "cashier",
          inputs: [
            order,
            {
              key: "receiptKind",
              label: "收款性质",
              type: "select",
              choices: { HOUSING_CASH: "自销房款", AGENCY_SERVICE_FEE: "代理服务费", DEVELOPER_ESCROW: "购房人付给开发商（备案）" }
            },
            { key: "scheduleId", label: "对应付款期次", source: "schedules", type: "select", optional: true },
            amount,
            { key: "voucherNo", label: "银行流水或凭证号" },
            { key: "settlementChannel", label: "收款渠道", type: "select", choices: { BANK: "银行转账", CASH: "现金" } },
            { key: "payerName", label: "实际付款人", optional: true },
            { key: "payerAccountRef", label: "账户尾号或渠道代号", optional: true }
          ]
        }
      ],
      "funds/invoices": [
        {
          label: "登记开票或退款",
          path: "finance/documents",
          permission: "cashier",
          inputs: [
            ...finance,
            { key: "kind", label: "事项", type: "select", choices: { INVOICE: "开票", REFUND: "退款" } },
            { key: "sourceReceiptId", label: "退款关联实收", type: "select", source: "receipts", when: ["kind", "REFUND"] },
            {
              key: "refundRoute",
              label: "退款路径",
              type: "select",
              choices: { ORIGINAL: "原路退回", AUTHORIZED: "按书面授权退至指定账户" },
              when: ["kind", "REFUND"]
            },
            { key: "recipientAccountRef", label: "收款渠道代号或尾号", optional: true, when: ["kind", "REFUND"] },
            { key: "authorizationRef", label: "书面授权凭据", when: ["refundRoute", "AUTHORIZED"] }
          ]
        }
      ],
      "funds/partners": [
        {
          label: "登记往来凭证",
          path: "finance/documents",
          permission: "cashier",
          inputs: [
            ...finance,
            {
              key: "kind",
              label: "往来类型",
              type: "select",
              choices: { AGENCY_RECEIVABLE: "代理费应收", PARTNER_PAYABLE: "合作方应付", OFFSET: "非现金抵扣" }
            }
          ]
        }
      ],
      "funds/expenses": [
        directExpense,
        { label: "登记月度费用预算", path: "finance/budgets", method: "PUT", permission: "cash_review", inputs: [project, month, amount] }
      ]
    };
    forms["funds/accounts"] = forms["funds/receipts"];
    if (pageKey.startsWith("aftersales/")) {
      const types: Record<string, string> = { handover: "DEED_TRANSFER", delivery: "HANDOVER", tickets: "COMPLAINT" };
      const kind = types[pageKey.split("/")[1]];
      if (kind) {
        forms[pageKey] = [
          {
            label: "创建售后工单",
            path: "after-sales/tickets",
            permission: "service",
            inputs: [order, title, { key: "commitmentText", label: "办理要求与承诺", type: "textarea" }],
            defaults: { ticketType: kind }
          }
        ];
      }
    }
    return (forms[pageKey] || []).filter((f) => hasReAction(f.permission));
  }, [pageKey]);

  const [active, setActive] = useState<FormSpec | undefined>(undefined);
  const [values, setValues] = useState<Record<string, any>>({});
  const [options, setOptions] = useState<Record<string, Array<{ id: any; label: string }>>>({});
  const [sourceRows, setSourceRows] = useState<Record<string, WorkRow[]>>({});
  const [issue, setIssue] = useState("");
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [opened, setOpened] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [optionCount, setOptionCount] = useState(30);
  const [lastProjectQuery, setLastProjectQuery] = useState("");
  const [moreProjects, setMoreProjects] = useState(false);
  const [projectReading, setProjectReading] = useState(false);

  const editorVersionRef = useRef(0);
  const receiptsVersionRef = useRef(0);
  const projectVersionRef = useRef(0);

  const visibleInputs = useMemo(
    () =>
      active?.inputs.filter(
        (f) =>
          (!f.when || values[f.when[0]] === f.when[1]) &&
          (f.key !== "scheduleId" || values.receiptKind !== "AGENCY_SERVICE_FEE") &&
          (f.key !== "authorizationRef" || values.kind === "REFUND")
      ) || [],
    [active, values]
  );

  useEffect(() => {
    const orderId = values.orderId;
    const version = ++receiptsVersionRef.current;
    setOptions((prev) => ({ ...prev, receipts: [] }));
    if (!orderId || !active?.inputs.some((i) => i.source === "receipts")) return;
    void reGet<{ rows: WorkRow[] }>("work-pages/funds/receipts", { owner: orderId, pageNo: 1, size: 100 })
      .then((data) => {
        if (version !== receiptsVersionRef.current) return;
        const opts = (data.rows || [])
          .filter((r) => r.kind !== "DEVELOPER_ESCROW" && (r.refundable == null || Number(r.refundable) > 0))
          .map((r) => ({
            id: r.id,
            label: `${r.voucher} · ${r.amount} ${r.currency || "CNY"}${r.refundable != null ? ` · 可退 ${r.refundable}` : ""}`
          }));
        setOptions((prev) => ({ ...prev, receipts: opts }));
      })
      .catch((e: any) => {
        if (version === receiptsVersionRef.current) setIssue(e?.message || "读取原收款凭证失败");
      });
  }, [values.orderId, active]);

  const listChoices = (input: FieldInput): Array<{ id: any; label: string }> => {
    if (input.source === "orders" && active?.path === "commissions/clawback") {
      return (sourceRows.orders || [])
        .filter((o) => ["CANCELLED", "BREACHED"].includes(o.orderStatus))
        .map((o) => ({ id: o.id, label: o.orderNo }));
    }
    if (input.source === "holds") {
      return (sourceRows.holds || [])
        .filter((r) => r.opportunityId === values.opportunityId && r.requestStatus === "CONFIRMED")
        .map((r) => ({ id: r.id, label: `${r.unitLabel || r.unitId} · ${r.expiresAt}` }));
    }
    if (input.source === "schedules") {
      return (sourceRows.orders?.find((r) => r.id === values.orderId)?.paymentSchedules || [])
        .filter((p: WorkRow) => p.status !== "PAID")
        .map((p: WorkRow) => ({ id: p.id, label: `第 ${p.phaseNo} 期 · ${p.dueAmount} 元` }));
    }
    if (input.key === "receiptKind" && values.orderId) {
      const o = sourceRows.orders?.find((r) => r.id === values.orderId);
      if (o?.saleMode) {
        const agency = o.saleMode === "AGENCY";
        return Object.entries(input.choices || {})
          .filter(([k]) => (agency ? k !== "HOUSING_CASH" : k === "HOUSING_CASH"))
          .map(([id, label]) => ({ id, label }));
      }
    }
    if (input.choices) return Object.entries(input.choices).map(([id, label]) => ({ id, label }));
    return options[input.source || ""] || [];
  };

  const getProjects = async (append = false) => {
    const round = ++projectVersionRef.current;
    const query = searchTerm.trim();
    const last = sourceRows.projects?.[sourceRows.projects.length - 1];
    setProjectReading(true);
    try {
      const list = await reGet<WorkRow[]>("projects", {
        keyword: query || undefined,
        beforeId: append ? last?.id : undefined,
        size: 50
      });
      if (round !== projectVersionRef.current) return;
      setLastProjectQuery(query);
      setMoreProjects(list.length === 50);
      const merged = append ? [...(sourceRows.projects || []), ...list] : list;
      setSourceRows((prev) => ({ ...prev, projects: merged }));
      setOptions((prev) => ({ ...prev, projects: merged.map((r) => ({ id: r.id, label: r.projectName })) }));
    } catch (e: any) {
      if (round === projectVersionRef.current) setIssue(e?.message || "项目读取失败");
    } finally {
      if (round === projectVersionRef.current) setProjectReading(false);
    }
  };

  const openForm = async (form: FormSpec) => {
    const version = ++editorVersionRef.current;
    setOpened("");
    setSearchTerm("");
    setLastProjectQuery("");
    setMoreProjects(false);
    setReading(true);
    setOptions({});
    setSourceRows({});
    setActive(form);
    setIssue("");
    const init: Record<string, any> = { ...(form.defaults || {}) };
    for (const input of form.inputs) {
      if (input.type === "date" && !input.when) init[input.key] = localWorkDate();
      if (input.type === "month") init[input.key] = localWorkDate().slice(0, 7);
      if (input.type === "multi") init[input.key] = [];
    }
    setValues(init);
    try {
      const sources = [
        ...new Set(form.inputs.map((f) => f.source).filter((x): x is string => Boolean(x) && !["receipts", "schedules"].includes(x!)))
      ];
      const nextRows: Record<string, WorkRow[]> = {};
      const nextOpts: Record<string, Array<{ id: any; label: string }>> = {};
      await Promise.all(
        sources.map(async (source) => {
          const data = await reGet<WorkRow[]>(
            source,
            source === "opportunities" ? { page: 1, size: 100 } : source === "projects" ? { size: 50 } : undefined
          );
          if (version !== editorVersionRef.current) return;
          if (source === "projects") setMoreProjects(data.length === 50);
          nextRows[source] = data || [];
          nextOpts[source] = (data || []).map((r) => ({
            id: r.id,
            label: String(
              r.label ||
                r.title ||
                r.projectName ||
                r.orderNo ||
                (source === "commissions/ledgers"
                  ? `明细 #${r.id} · ${r.commissionAmount} ${r.currency} · ${r.settlementMonth}`
                  : r.id)
            )
          }));
        })
      );
      if (version !== editorVersionRef.current) return;
      setSourceRows(nextRows);
      setOptions(nextOpts);
      if (selected?.orderId && nextOpts.orders?.some((r) => r.id === selected.orderId)) {
        setValues((prev) => ({ ...prev, orderId: selected.orderId }));
      }
    } catch (e: any) {
      if (version === editorVersionRef.current) setIssue(e?.message || "读取可选对象失败");
    } finally {
      if (version === editorVersionRef.current) setReading(false);
    }
  };

  const labelFor = (input: FieldInput) => {
    const currency = sourceRows.orders?.find((r) => r.id === values.orderId)?.currency;
    return currency && currency !== "CNY" && /（元）/.test(input.label)
      ? input.label.replace("（元）", `（${currency}）`)
      : input.label;
  };

  const upstreamAllowed = (source?: string) => {
    const to = source ? UPSTREAM[source] : undefined;
    return to && directoryPaths?.includes(`${to[0]}/${to[1]}`) ? to : undefined;
  };

  const save = async () => {
    if (!active || busy) return;
    const body: Record<string, any> = { ...(active.defaults || {}) };
    for (const f of visibleInputs) {
      const val = values[f.key];
      if (val === undefined || val === null || (typeof val === "string" && !val.trim()) || (Array.isArray(val) && !val.length)) {
        if (f.optional) continue;
        setIssue("请填写" + f.label);
        return;
      }
      body[f.key] = f.type === "number" || f.type === "signed" ? Number(val) : val;
      if (f.type === "signed" && (!Number.isFinite(body[f.key]) || body[f.key] === 0)) {
        setIssue(f.label + "须为有效的非零金额");
        return;
      }
      if (f.type === "number" && (!Number.isFinite(body[f.key]) || body[f.key] < 0)) {
        setIssue(f.label + "须是有效的非负数");
        return;
      }
    }
    if (("amount" in body && body.amount <= 0) || ("dealAmount" in body && body.dealAmount <= 0)) {
      setIssue("金额须大于零");
      return;
    }
    if (body.kind === "REFUND" && body.refundRoute === "AUTHORIZED" && !body.recipientAccountRef?.trim()) {
      setIssue("授权退款须填写收款账户标识");
      return;
    }
    if (
      active.path === "commission-schemes" &&
      (Math.abs(body.developerSplitPct + body.visitSplitPct + body.closerSplitPct - 100) > 0.00001 ||
        body.commissionRatePct <= 0 ||
        body.commissionRatePct > 100)
    ) {
      setIssue("角色分配比例之和须为 100%，佣金费率须大于零且不超过 100%");
      return;
    }
    if (body.kind === "REFUND" && !body.sourceReceiptId) {
      setIssue("请选择退款对应的实收凭证");
      return;
    }
    setBusy(true);
    setIssue("");
    try {
      if (active.method === "PUT") {
        await request({ url: `/api/real-estate/${active.path}`, method: "PUT", data: body, silent: true });
      } else {
        await rePost(active.path, body);
      }
      setActive(undefined);
      void Taro.showToast({ title: "已保存", icon: "success" });
      onSaved?.();
    } catch (e: any) {
      setIssue(e?.message || "保存失败，已保留填写内容");
    } finally {
      setBusy(false);
    }
  };

  if (!tasks.length) return null;

  return (
    <View className="work-forms">
      {!active &&
        tasks.map((form) => (
          <Button key={form.label} className="wf-launch-btn" onClick={() => void openForm(form)}>
            {form.label}
          </Button>
        ))}

      {active && (
        <View className="wf-editor">
          <Text className="wf-title">{active.label}</Text>
          {reading && <Text className="wf-source-note">正在读取可办理的业务单据…</Text>}

          {visibleInputs.map((f) => {
            const choices = f.type === "select" || f.type === "multi" ? listChoices(f) : [];
            const shown = choices.filter((r) => !searchTerm.trim() || r.label.includes(searchTerm.trim()));
            const emptyMsg =
              !f.source || reading || choices.length || issue
                ? ""
                : f.source === "receipts"
                  ? values.orderId
                    ? "这张成交单尚无可关联的实收凭证。"
                    : "先选成交单，再选择原收款凭证。"
                  : f.source === "schedules"
                    ? values.orderId
                      ? "没有待收款期次，可留空。"
                      : "先选择成交单。"
                    : f.source === "holds"
                      ? values.opportunityId
                        ? "这个机会暂无已生效锁房。"
                        : "先选择购房机会。"
                      : `当前可办理范围内没有${f.label}。`;
            const up = upstreamAllowed(f.source);

            return (
              <View key={f.key} className="wf-field">
                <Text>
                  {labelFor(f)}
                  {f.optional ? "（选填）" : ""}
                </Text>

                {f.type === "select" ? (
                  <>
                    <Button
                      className="choice"
                      disabled={reading || (!choices.length && f.source !== "projects") ? true : undefined}
                      onClick={() => {
                        if (opened === f.key) {
                          setOpened("");
                          return;
                        }
                        setOpened(f.key);
                        setSearchTerm("");
                        setOptionCount(30);
                        if (f.source === "projects" && lastProjectQuery) void getProjects();
                      }}
                    >
                      {choices.find((x) => x.id === values[f.key])?.label || "请选择"}　›
                    </Button>
                    {opened === f.key && (
                      <View className="wf-option-list">
                        {(f.source === "projects" || choices.length > 15) && (
                          <View className="wf-option-search">
                            <Input
                              value={searchTerm}
                              placeholder={`查找${f.label}`}
                              confirmType="search"
                              onInput={(e) => setSearchTerm(e.detail.value)}
                              onConfirm={() => {
                                if (f.source === "projects") void getProjects();
                              }}
                            />
                            {f.source === "projects" && (
                              <Button size="mini" onClick={() => void getProjects()}>
                                查找
                              </Button>
                            )}
                          </View>
                        )}
                        {shown.slice(0, optionCount).map((o) => (
                          <Button
                            key={String(o.id)}
                            className="wf-form-option"
                            onClick={() => {
                              setValues((prev) => ({
                                ...prev,
                                [f.key]: o.id,
                                ...(f.key === "orderId"
                                  ? { receiptKind: undefined, sourceReceiptId: undefined, scheduleId: undefined }
                                  : {})
                              }));
                              setOpened("");
                            }}
                          >
                            {o.label}
                          </Button>
                        ))}
                        {!shown.length && (
                          <Text className="wf-source-note">{projectReading ? "正在查询…" : "没有匹配选项"}</Text>
                        )}
                        {shown.length > optionCount ? (
                          <Button size="mini" onClick={() => setOptionCount((c) => c + 30)}>
                            显示更多选项
                          </Button>
                        ) : f.source === "projects" && moreProjects && searchTerm.trim() === lastProjectQuery ? (
                          <Button size="mini" disabled={projectReading} onClick={() => void getProjects(true)}>
                            加载更多项目
                          </Button>
                        ) : null}
                      </View>
                    )}
                  </>
                ) : f.type === "multi" ? (
                  <CheckboxGroup
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, [f.key]: (e.detail.value || []).map(Number) }))
                    }
                  >
                    {choices.map((o) => (
                      <Label key={String(o.id)} style={{ display: "inline-flex", marginRight: "10px", marginBottom: "6px" }}>
                        <Checkbox value={String(o.id)} />
                        <Text>{o.label}</Text>
                      </Label>
                    ))}
                  </CheckboxGroup>
                ) : f.type === "date" || f.type === "month" ? (
                  <Picker
                    mode="date"
                    fields={f.type === "month" ? "month" : "day"}
                    value={values[f.key] || ""}
                    onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: String(e.detail.value) }))}
                  >
                    <View className="choice">{values[f.key] || "选择日期"}</View>
                  </Picker>
                ) : f.type === "textarea" ? (
                  <Textarea
                    value={values[f.key] || ""}
                    maxlength={4000}
                    style={{ width: "100%", height: "96px", minHeight: "96px" }}
                    onInput={(e) => setValues((prev) => ({ ...prev, [f.key]: e.detail.value }))}
                  />
                ) : (
                  <Input
                    value={values[f.key] != null ? String(values[f.key]) : ""}
                    type={f.type === "number" ? "digit" : "text"}
                    onInput={(e) => setValues((prev) => ({ ...prev, [f.key]: e.detail.value }))}
                  />
                )}

                {emptyMsg ? (
                  <View className="wf-source-note">
                    <Text>{emptyMsg}</Text>
                    {up && (
                      <Button
                        size="mini"
                        onClick={() =>
                          void Taro.navigateTo({
                            url: mobileWorkUrl(up[0], up[1]) + (f.source === "projects" ? "&view=archive" : "")
                          })
                        }
                      >
                        {up[2]}
                      </Button>
                    )}
                  </View>
                ) : null}
              </View>
            );
          })}

          {issue ? <Text className="wf-error">{issue}</Text> : null}
          <View className="trade-actions wf-actions">
            <Button
              className="wf-cancel-btn"
              disabled={busy ? true : undefined}
              onClick={() => {
                setActive(undefined);
                editorVersionRef.current++;
              }}
            >
              取消
            </Button>
            <Button className="wf-submit-btn" type="primary" loading={busy} disabled={busy ? true : undefined} onClick={() => void save()}>
              确认保存
            </Button>
          </View>
        </View>
      )}
    </View>
  );
}

export default ReMobileWorkForm;
