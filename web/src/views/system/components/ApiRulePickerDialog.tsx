import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckSquare, RefreshCw, Search, Shield } from "lucide-react";
import {
  fetchTransportApiCatalog,
  type ApiEndpointStatView
} from "@saas-basics/core-sdk/api/system";
import { Button, Input, KpiStrip, ModalDialog, StatusBadge, cn } from "@saas-basics/ui";

export type RuleTargetKind = "include" | "exclude" | "sensitive";

export interface ApiRulePickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetKind: RuleTargetKind;
  existingRules: string[];
  onConfirm: (selectedPatterns: string[]) => void;
}

const TARGET_META: Record<RuleTargetKind, { title: string; hint: string }> = {
  include: {
    title: "从接口目录选择 · 加密白名单路径 (Include)",
    hint: "选中路径将在 CUSTOM 模式下纳入全链路传输加密范围"
  },
  exclude: {
    title: "从接口目录选择 · 豁免明文路径 (Exclude)",
    hint: "选中路径将跳过传输加密（如健康检查、公开回调或流式接口）"
  },
  sensitive: {
    title: "从接口目录选择 · 敏感强加密路径 (Sensitive)",
    hint: "选中路径在 SENSITIVE_ONLY 模式下强制触发国密/AEAD 加密保护"
  }
};

export function ApiRulePickerDialog({
  open,
  onOpenChange,
  targetKind,
  existingRules,
  onConfirm
}: ApiRulePickerDialogProps) {
  const [keyword, setKeyword] = useState("");
  const [selectedModule, setSelectedModule] = useState("ALL");
  const [viewMode, setViewMode] = useState<"endpoints" | "groups">("endpoints");
  const [selectedPatterns, setSelectedPatterns] = useState<string[]>(() => [...existingRules]);
  const existingRulesKey = existingRules.join("\n");

  useEffect(() => {
    if (!open) return;
    setSelectedPatterns(existingRulesKey ? existingRulesKey.split("\n") : []);
    setKeyword("");
    setSelectedModule("ALL");
    setViewMode("endpoints");
  }, [open, targetKind, existingRulesKey]);

  const catalogQ = useQuery({
    queryKey: ["system", "transport-api-catalog"],
    queryFn: fetchTransportApiCatalog
  });

  const snapshot = catalogQ.data;
  const modules = snapshot?.modules ?? [];

  const filteredEndpoints = useMemo<ApiEndpointStatView[]>(() => {
    const all = snapshot?.endpoints ?? [];
    const kw = keyword.trim().toLowerCase();
    return all.filter((ep) => {
      if (selectedModule !== "ALL" && ep.moduleCode !== selectedModule) return false;
      if (!kw) return true;
      return (
        ep.pathPattern.toLowerCase().includes(kw) ||
        ep.antPattern.toLowerCase().includes(kw) ||
        ep.controllerName.toLowerCase().includes(kw) ||
        ep.moduleName.toLowerCase().includes(kw)
      );
    });
  }, [keyword, selectedModule, snapshot?.endpoints]);

  const filteredGroups = useMemo(() => {
    const pathGroups = snapshot?.pathGroups ?? [];
    const kw = keyword.trim().toLowerCase();
    if (!kw) return pathGroups;
    return pathGroups.filter(
      (g) => g.pattern.toLowerCase().includes(kw) || g.label.toLowerCase().includes(kw)
    );
  }, [keyword, snapshot?.pathGroups]);

  const togglePattern = (pattern: string) => {
    setSelectedPatterns((prev) =>
      prev.includes(pattern) ? prev.filter((p) => p !== pattern) : [...prev, pattern]
    );
  };

  const meta = TARGET_META[targetKind];

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      maxWidth="920px"
      title={meta.title}
      description={meta.hint}
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <span className="text-xs text-fg-muted">
            已选 <strong className="text-fg">{selectedPatterns.length}</strong> 条 Ant Pattern 规则
          </span>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                onConfirm(Array.from(new Set(selectedPatterns)));
                onOpenChange(false);
              }}
            >
              <CheckSquare className="h-3.5 w-3.5" />
              应用所选规则 ({selectedPatterns.length})
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-3.5 text-xs">
        {snapshot?.summary && (
          <KpiStrip
            columns={4}
            items={[
              { label: "探测接口总数", value: snapshot.summary.totalEndpoints, tone: "brand" },
              { label: "业务模块数", value: snapshot.summary.totalModules },
              { label: "加密调用累计", value: snapshot.summary.encryptedCalls.toLocaleString(), tone: "success" },
              { label: "拦截/明文调用", value: (snapshot.summary.rejectedCalls + snapshot.summary.plaintextCalls).toLocaleString(), tone: "warning" }
            ]}
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-muted" />
              <Input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜索路径、Controller 或模块..."
                className="w-64 pl-8"
              />
            </div>
            <select
              value={selectedModule}
              onChange={(e) => setSelectedModule(e.target.value)}
              className="h-8 rounded-lg border border-line bg-surface px-2.5 text-xs text-fg"
            >
              <option value="ALL">全部模块 ({modules.length})</option>
              {modules.map((m) => (
                <option key={m.moduleCode} value={m.moduleCode}>
                  {m.moduleName} ({m.endpointCount})
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="flex rounded-lg border border-line-subtle bg-surface-subtle p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("endpoints")}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer",
                  viewMode === "endpoints" ? "bg-surface text-brand-text shadow-2xs" : "text-fg-muted"
                )}
              >
                接口明细 ({filteredEndpoints.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode("groups")}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer",
                  viewMode === "groups" ? "bg-surface text-brand-text shadow-2xs" : "text-fg-muted"
                )}
              >
                前缀分组 ({filteredGroups.length})
              </button>
            </div>
            <Button variant="ghost" size="xs" onClick={() => void catalogQ.refetch()}>
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <div className="max-h-[380px] overflow-auto rounded-xl border border-line-subtle">
          {catalogQ.isLoading && !catalogQ.data ? (
            <div className="sb-delayed-loading py-12 text-center text-fg-muted">正在拉取后端 Spring MVC 接口目录...</div>
          ) : viewMode === "groups" ? (
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 bg-surface-subtle">
                <tr>
                  <th className="w-10 border-b border-line-subtle px-3 py-2" />
                  <th className="border-b border-line-subtle px-3 py-2 font-medium text-fg-secondary">路径前缀模式</th>
                  <th className="border-b border-line-subtle px-3 py-2 font-medium text-fg-secondary">接口数</th>
                  <th className="border-b border-line-subtle px-3 py-2 font-medium text-fg-secondary">加密/总调用</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle">
                {filteredGroups.map((g) => {
                  const checked = selectedPatterns.includes(g.pattern);
                  return (
                    <tr
                      key={g.pattern}
                      onClick={() => togglePattern(g.pattern)}
                      className={cn("cursor-pointer hover:bg-surface-hover/60", checked && "bg-brand-soft/40")}
                    >
                      <td className="px-3 py-2">
                        <input type="checkbox" checked={checked} readOnly className="rounded border-line text-brand" />
                      </td>
                      <td className="px-3 py-2 font-mono font-medium text-fg">{g.pattern}</td>
                      <td className="px-3 py-2 tabular-nums text-fg-secondary">{g.endpointCount}</td>
                      <td className="px-3 py-2 tabular-nums text-fg-muted">
                        {g.encryptedCalls} / {g.totalCalls}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 bg-surface-subtle">
                <tr>
                  <th className="w-10 border-b border-line-subtle px-3 py-2" />
                  <th className="border-b border-line-subtle px-3 py-2 font-medium text-fg-secondary">方法 / Ant 路径</th>
                  <th className="border-b border-line-subtle px-3 py-2 font-medium text-fg-secondary">所属模块</th>
                  <th className="border-b border-line-subtle px-3 py-2 font-medium text-fg-secondary">当前生效策略</th>
                  <th className="border-b border-line-subtle px-3 py-2 font-medium text-fg-secondary">P95 延迟</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle">
                {filteredEndpoints.slice(0, 150).map((ep) => {
                  const checked = selectedPatterns.includes(ep.antPattern);
                  return (
                    <tr
                      key={ep.endpointKey}
                      onClick={() => togglePattern(ep.antPattern)}
                      className={cn("cursor-pointer hover:bg-surface-hover/60", checked && "bg-brand-soft/40")}
                    >
                      <td className="px-3 py-2">
                        <input type="checkbox" checked={checked} readOnly className="rounded border-line text-brand" />
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <StatusBadge tone="neutral">{ep.httpMethod}</StatusBadge>
                          <span className="font-mono font-medium text-fg">{ep.antPattern}</span>
                        </div>
                        <div className="mt-0.5 text-[10.5px] text-fg-muted">
                          {ep.controllerName}#{ep.handlerMethod}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-fg-secondary">{ep.moduleName}</td>
                      <td className="px-3 py-2">
                        <StatusBadge
                          tone={
                            ep.effectiveAction === "REQUIRED"
                              ? "success"
                              : ep.effectiveAction === "OPTIONAL"
                                ? "primary"
                                : "neutral"
                          }
                        >
                          <Shield className="mr-1 inline h-3 w-3" />
                          {ep.effectiveAction}
                        </StatusBadge>
                      </td>
                      <td className="px-3 py-2 tabular-nums text-fg-muted">
                        {ep.p95LatencyMs ? `${ep.p95LatencyMs.toFixed(0)}ms` : "-"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
