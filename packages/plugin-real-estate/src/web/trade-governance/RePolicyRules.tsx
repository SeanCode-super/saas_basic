import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Button,
  EmptyState,
  InlineAlert,
  Input,
  ModalDialog,
  Select,
  StatusBadge,
  SurfaceCard,
  Textarea
} from "@saas-basics/ui";
import { postReview, readReview, type PolicyRow } from "../../api";
import {
  DataTableShell,
  ReTablePager,
  SENTINEL_NONE,
  TD_CLS,
  TH_CLS,
  errMsg,
  formatEnumLabel,
  localDay,
  useClientPagination
} from "./_shared";

const SCOPE_NAMES: Record<string, string> = {
  HEADQUARTERS: "集团",
  CITY_REGION: "区域",
  STORE: "门店",
  PROJECT: "项目"
};

const POLICY_STATUS: Record<string, { label: string; tone: "success" | "warning" | "danger" | "neutral" }> = {
  PUBLISHED: { label: "已核准", tone: "success" },
  PENDING: { label: "待复核", tone: "warning" },
  REJECTED: { label: "已退回", tone: "danger" }
};

export function RePolicyRules() {
  const today = useMemo(() => localDay(), []);
  const [entries, setEntries] = useState<PolicyRow[]>([]);
  const [nodes, setNodes] = useState<Array<{ id: number; name: string }>>([]);
  const [nodeSearch, setNodeSearch] = useState("");
  const [scopeId, setScopeId] = useState<number | undefined>(undefined);
  const [scope, setScope] = useState("HEADQUARTERS");
  const [date, setDate] = useState(today);
  const [result, setResult] = useState<PolicyRow | undefined>(undefined);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [policyKey, setPolicyKey] = useState("FILING_PROTECTION_DAYS");
  const [customPolicyKey, setCustomPolicyKey] = useState("");
  const [policyJson, setPolicyJson] = useState('{"days":7}');
  const [effectiveFrom, setEffectiveFrom] = useState(today);
  const [effectiveUntil, setEffectiveUntil] = useState("");
  const [reason, setReason] = useState("");
  const [parentPolicyId, setParentPolicyId] = useState<number | undefined>(undefined);
  const [days, setDays] = useState(7);

  const generationRef = useRef(0);

  const effectivePolicyKey = policyKey === "__CUSTOM__" ? customPolicyKey.trim() : policyKey;
  const dayRule = effectivePolicyKey === "FILING_PROTECTION_DAYS";
  const isException = scope !== "HEADQUARTERS";

  const {
    page: policyPage,
    setPage: setPolicyPage,
    size: policySize,
    setSize: setPolicySize,
    total: policyTotal,
    pagedRows: pagedEntries
  } = useClientPagination(entries, 20);

  const loadNodes = useCallback(
    async (targetScope: string, query = "") => {
      const mine = ++generationRef.current;
      if (targetScope === "HEADQUARTERS") {
        setNodes([]);
        return;
      }
      try {
        const list = await readReview<Array<{ id: number; name: string }>>("group/policies/scopes", {
          scope: targetScope,
          search: query
        });
        if (mine === generationRef.current) {
          setNodes(Array.isArray(list) ? list : []);
        }
      } catch {
        if (mine === generationRef.current) setNodes([]);
      }
    },
    []
  );

  useEffect(() => {
    setScopeId(undefined);
    setResult(undefined);
    setNodeSearch("");
    void loadNodes(scope, "");
  }, [scope, loadNodes]);

  const load = useCallback(async (append = false, beforeId?: number) => {
    setLoading(true);
    try {
      const page = await readReview<PolicyRow[]>("group/policies", {
        size: 50,
        before: append ? beforeId : undefined
      });
      const list = Array.isArray(page) ? page : [];
      setMore(list.length === 50);
      setEntries((prev) => (append ? [...prev, ...list] : list));
    } catch (e) {
      setError(errMsg(e, "读取政策记录失败"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  const lookup = async () => {
    setResult(undefined);
    setError("");
    if (!effectivePolicyKey) {
      setError("请选择或输入政策标识");
      return;
    }
    try {
      const res = await readReview<PolicyRow>("group/policies/effective", {
        policyKey: effectivePolicyKey,
        asOf: date,
        storeNodeId: scope === "STORE" ? scopeId : undefined,
        cityRegionNodeId: scope === "CITY_REGION" ? scopeId : undefined,
        projectId: scope === "PROJECT" ? scopeId : undefined
      });
      setResult(res);
    } catch (e) {
      setError(errMsg(e, "查询当日有效规则失败"));
    }
  };

  const save = async () => {
    setError("");
    if (!effectivePolicyKey) {
      setError("请选择或输入政策标识");
      return;
    }
    setSaving(true);
    try {
      await postReview("group/policies", {
        policyKey: effectivePolicyKey,
        policyJson: dayRule ? JSON.stringify({ days }) : policyJson,
        effectiveFrom,
        effectiveUntil: effectiveUntil || null,
        reason,
        parentPolicyId,
        scopeLevel: scope,
        orgNodeId: scopeId
      });
      setOpen(false);
      await load(false);
      toast.success(isException ? "已提交例外申请" : "集团政策已登记");
    } catch (e) {
      setError(errMsg(e, "提交政策失败"));
    } finally {
      setSaving(false);
    }
  };

  const decide = async (row: PolicyRow, approve: boolean) => {
    try {
      await postReview(`group/policies/${row.id}/review`, undefined, { approve });
      await load(false);
      toast.success("已记录复核结果");
    } catch (e) {
      setError(errMsg(e, "记录复核结果失败"));
    }
  };

  const dynamicPolicyKeys = useMemo(() => {
    const uniq = Array.from(new Set(entries.map((r) => r.policyKey)));
    return uniq.filter((k) => k && !["FILING_PROTECTION_DAYS", "POOL_RECLAIM_DAYS"].includes(k));
  }, [entries]);

  const policyOptions = useMemo(
    () => [
      { value: "FILING_PROTECTION_DAYS", label: "报备保护期" },
      { value: "POOL_RECLAIM_DAYS", label: "客户回收天数" },
      ...dynamicPolicyKeys.map((k) => ({ value: k, label: formatEnumLabel(k) })),
      { value: "__CUSTOM__", label: "自定义政策键..." }
    ],
    [dynamicPolicyKeys]
  );

  const parentPolicyOptions = useMemo(
    () => [
      { value: SENTINEL_NONE, label: "不指定上级政策" },
      ...entries
        .filter((r) => r.policyKey === effectivePolicyKey && r.status === "PUBLISHED" && r.scopeLevel !== scope)
        .map((r) => ({
          value: String(r.id),
          label: `${SCOPE_NAMES[r.scopeLevel] || r.scopeLevel} #${r.id} ${r.effectiveFrom}`
        }))
    ],
    [entries, effectivePolicyKey, scope]
  );

  return (
    <section className="space-y-4">
      <SurfaceCard className="p-4">
        <h2 className="mb-3 text-base font-semibold text-fg">组织政策与项目规则</h2>

        <div className="mb-3 flex flex-wrap items-end gap-3">
          <div className="w-[140px] space-y-1">
            <label className="block text-xs font-medium text-fg-secondary">适用范围</label>
            <Select
              size="sm"
              value={scope}
              onValueChange={setScope}
              options={Object.entries(SCOPE_NAMES).map(([k, label]) => ({ value: k, label }))}
            />
          </div>

          {isException && (
            <div className="flex items-end gap-2">
              <div className="w-[160px] space-y-1">
                <label className="block text-xs font-medium text-fg-secondary">搜索{SCOPE_NAMES[scope]}</label>
                <Input
                  value={nodeSearch}
                  onChange={(e) => {
                    const q = e.target.value;
                    setNodeSearch(q);
                    void loadNodes(scope, q);
                  }}
                  placeholder="输入名称查找"
                  className="h-8 text-xs"
                />
              </div>
              <div className="w-[210px] space-y-1">
                <label className="block text-xs font-medium text-fg-secondary">选择{SCOPE_NAMES[scope]}</label>
                <Select
                  size="sm"
                  value={scopeId ? String(scopeId) : SENTINEL_NONE}
                  onValueChange={(v) => setScopeId(v === SENTINEL_NONE ? undefined : Number(v))}
                  options={[
                    { value: SENTINEL_NONE, label: `请选择${SCOPE_NAMES[scope]}` },
                    ...nodes.map((n) => ({ value: String(n.id), label: n.name }))
                  ]}
                />
              </div>
            </div>
          )}

          <div className="w-[220px] space-y-1">
            <label className="block text-xs font-medium text-fg-secondary">政策</label>
            <Select size="sm" value={policyKey} onValueChange={setPolicyKey} options={policyOptions} />
          </div>

          {policyKey === "__CUSTOM__" && (
            <div className="w-[190px] space-y-1">
              <label className="block text-xs font-medium text-fg-secondary">自定义政策键</label>
              <Input
                value={customPolicyKey}
                onChange={(e) => setCustomPolicyKey(e.target.value)}
                placeholder="如 CUSTOM_POLICY_KEY"
                className="h-8 text-xs"
              />
            </div>
          )}

          <div className="w-[160px] space-y-1">
            <label className="block text-xs font-medium text-fg-secondary">查询业务日期</label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-8 text-xs" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={!date || (isException && !scopeId)}
            onClick={() => void lookup()}
          >
            查询当日有效规则
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={isException && !scopeId}
            onClick={() => {
              setError("");
              setOpen(true);
            }}
          >
            {isException ? "申请例外" : "新增集团政策"}
          </Button>
        </div>

        {error && (
          <div className="mt-3">
            <InlineAlert tone="danger" title={error} closable onClose={() => setError("")} />
          </div>
        )}

        {result && (
          <div className="mt-3 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-xs text-fg">
            当日采用 <strong>{SCOPE_NAMES[result.scopeLevel] || result.scopeLevel}</strong> 规则，版本{" "}
            <strong className="tabular-nums">#{result.id}</strong>，内容{" "}
            <code className="rounded bg-surface px-1.5 py-0.5 text-[11px]">{result.policyJson}</code>
          </div>
        )}
      </SurfaceCard>

      <SurfaceCard className="p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-fg">政策版本与审批记录</h3>
          <Button size="xs" variant="outline" loading={loading} onClick={() => void load(false)}>
            刷新
          </Button>
        </div>

        {pagedEntries.length === 0 ? (
          <EmptyState title="尚未登记政策" />
        ) : (
          <DataTableShell>
            <thead>
              <tr>
                <th className={TH_CLS}>版本号</th>
                <th className={TH_CLS}>政策</th>
                <th className={TH_CLS}>范围</th>
                <th className={TH_CLS}>有效期</th>
                <th className={TH_CLS}>状态</th>
                <th className={TH_CLS}>审批依据</th>
                <th className={TH_CLS}>办理</th>
              </tr>
            </thead>
            <tbody>
              {pagedEntries.map((row) => {
                const st = POLICY_STATUS[row.status];
                return (
                  <tr key={row.id} className="hover:bg-surface-subtle/50">
                    <td className={`${TD_CLS} tabular-nums`}>#{row.id}</td>
                    <td className={TD_CLS}>{formatEnumLabel(row.policyKey)}</td>
                    <td className={TD_CLS}>
                      {SCOPE_NAMES[row.scopeLevel] || row.scopeLevel} {row.orgNodeId || ""}
                    </td>
                    <td className={`${TD_CLS} whitespace-nowrap tabular-nums`}>
                      {row.effectiveFrom} 至 {row.effectiveUntil || "长期"}
                    </td>
                    <td className={TD_CLS}>
                      <StatusBadge tone={st?.tone || "neutral"}>{st?.label || row.status}</StatusBadge>
                    </td>
                    <td className={TD_CLS}>{row.reason || "-"}</td>
                    <td className={TD_CLS}>
                      {row.status === "PENDING" ? (
                        <div className="flex items-center gap-2">
                          <Button size="xs" variant="link" onClick={() => void decide(row, true)}>
                            核准
                          </Button>
                          <Button size="xs" variant="ghost" onClick={() => void decide(row, false)}>
                            退回
                          </Button>
                        </div>
                      ) : (
                        <span className="text-fg-muted">-</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </DataTableShell>
        )}

        <ReTablePager
          page={policyPage}
          size={policySize}
          total={policyTotal}
          onPageChange={setPolicyPage}
          onSizeChange={setPolicySize}
        />

        {more && (
          <div className="mt-2">
            <Button
              size="xs"
              variant="outline"
              loading={loading}
              onClick={() => void load(true, entries[entries.length - 1]?.id)}
            >
              加载更多历史版本
            </Button>
          </div>
        )}
      </SurfaceCard>

      <ModalDialog
        open={open}
        onOpenChange={setOpen}
        title={isException ? "提交例外申请" : "登记集团政策"}
        maxWidth="460px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
              取消
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={saving}
              disabled={!effectiveFrom || (isException && !reason.trim())}
              onClick={() => void save()}
            >
              提交
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-fg-secondary">生效日</label>
            <Input type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-fg-secondary">截止日（长期可留空）</label>
            <Input type="date" value={effectiveUntil} onChange={(e) => setEffectiveUntil(e.target.value)} />
          </div>
          {dayRule ? (
            <div className="space-y-1">
              <label className="block text-xs font-medium text-fg-secondary">到访核销后的保护天数</label>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={1}
                  max={365}
                  step={1}
                  value={days}
                  onChange={(e) => setDays(Math.max(1, Math.min(365, Math.round(Number(e.target.value) || 1))))}
                  className="w-32"
                />
                <span className="text-xs text-fg-muted">天</span>
              </div>
            </div>
          ) : (
            <div className="space-y-1">
              <label className="block text-xs font-medium text-fg-secondary">规则内容（JSON）</label>
              <Textarea rows={3} value={policyJson} onChange={(e) => setPolicyJson(e.target.value)} />
            </div>
          )}
          {isException && (
            <div className="space-y-1">
              <label className="block text-xs font-medium text-fg-secondary">所依据的上级政策</label>
              <Select
                size="sm"
                value={parentPolicyId ? String(parentPolicyId) : SENTINEL_NONE}
                onValueChange={(v) => setParentPolicyId(v === SENTINEL_NONE ? undefined : Number(v))}
                options={parentPolicyOptions}
              />
            </div>
          )}
          <div className="space-y-1">
            <label className="block text-xs font-medium text-fg-secondary">变更或例外依据</label>
            <Input
              value={reason}
              maxLength={300}
              onChange={(e) => setReason(e.target.value)}
              placeholder="请填写政策调整或例外申请依据"
            />
          </div>
          {error && <InlineAlert tone="danger" title={error} />}
        </div>
      </ModalDialog>
    </section>
  );
}
