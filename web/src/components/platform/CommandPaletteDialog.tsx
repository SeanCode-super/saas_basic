import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowRight,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Briefcase,
  Cpu,
  CreditCard,
  Download,
  FileCode2,
  FileText,
  GitBranch,
  Grid2x2,
  KeyRound,
  LineChart,
  Loader2,
  Lock,
  Monitor,
  Printer,
  Search,
  Settings,
  Sparkles,
  TrendingUp,
  Tv2,
  User,
  Wand2
} from "lucide-react";
import { interpretAiCommand, type AiCommandResponse } from "@saas-basics/core-sdk/api/ai";
import { executeSyncExport } from "@saas-basics/core-sdk/api/export";
import { Button, ModalDialog, StatusBadge, cn } from "@saas-basics/ui";
import { useAuthStore } from "../../stores/auth";
import { useMenuStore } from "../../stores/menu";
import { useTenantStore, isPilotWorkspace } from "../../stores/tenant";
import { buildNavLink, menuPages } from "../../utils/menuNavigation";
import { navigateSmooth } from "../../router/prefetch";

interface CommandItem {
  appCode?: string;
  id: string;
  category: "FAST_ACTION" | "APPS" | "PLATFORM";
  title: string;
  subtitle: string;
  icon: typeof Search;
  action: () => void;
}

interface WorkflowBlueprintNode {
  id: string;
  type: string;
  name: string;
  assigneeRole?: string;
  condition?: string;
}

interface CompoundStepItem {
  step: number;
  action: string;
  title: string;
  status: string;
  route: string;
}

const AI_QUICK_EXAMPLES = [
  "统计各行业 CRM 客户分布",
  "分析销售商机漏斗各阶段预计金额",
  "统计财务回款状态金额占比",
  "帮我建一个设备巡检管理表，包含设备名称、检查人、隐患等级、巡检时间"
];

export interface CommandPaletteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CommandPaletteDialog({ open, onOpenChange }: CommandPaletteDialogProps) {
  const rawNavigate = useNavigate();
  const navigate = useCallback((to: string) => void navigateSmooth(rawNavigate, to, { maxGateMs: 140 }), [rawNavigate]);
  const location = useLocation();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const currentUser = useAuthStore((s) => s.currentUser);
  const currentTenant = useTenantStore((s) => s.currentTenant);
  const navigation = useMenuStore((s) => s.navigation);
  const enabledMenus = useMenuStore((s) => s.enabledMenus);
  const pilot = useTenantStore((s) => isPilotWorkspace(s.current));
  const allowAi = !pilot && enabledMenus.some((m) => m.visible && m.appCode === "ai_center");

  const [keyword, setKeyword] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiExporting, setAiExporting] = useState(false);
  const [aiResult, setAiResult] = useState<AiCommandResponse | null>(null);

  const isPlatformScope = useMemo(() => {
    const id = currentUser?.tenantId ?? currentTenant?.id ?? 1;
    const code = (currentUser?.tenantCode || currentTenant?.code || "platform").toLowerCase();
    return id <= 1 && code === "platform";
  }, [currentTenant?.code, currentTenant?.id, currentUser?.tenantCode, currentUser?.tenantId]);

  // Global Cmd/Ctrl+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onOpenChange, open]);

  useEffect(() => {
    if (open) {
      setKeyword("");
      setSelectedIndex(0);
      setAiResult(null);
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  const allCommands = useMemo<CommandItem[]>(
    () => [
      {
        id: "action-ai-copilot",
        appCode: "ai_center",
        category: "FAST_ACTION",
        title: "AI 数据问答",
        subtitle: "用自然语言查询业务数据，自动生成图表、脱敏明细与分析报告",
        icon: BarChart3,
        action: () => navigate("/ai/data-copilot")
      },
      {
        id: "action-ai-knowledge",
        appCode: "ai_center",
        category: "FAST_ACTION",
        title: "企业知识库与合同审查",
        subtitle: "文档切分入库、混合检索带页码引用问答及合同合规扫描",
        icon: BookOpen,
        action: () => navigate("/ai/knowledge")
      },
      {
        id: "action-ai-agents",
        appCode: "ai_center",
        category: "FAST_ACTION",
        title: "AI 智能体编排工坊",
        subtitle: "编排专属数字员工人设、挂载知识库与扩展工具及实时沙盒联调",
        icon: Bot,
        action: () => navigate("/ai/agents")
      },
      {
        id: "action-ai-finetune",
        appCode: "ai_center",
        category: "FAST_ACTION",
        title: "AI 模型微调工坊",
        subtitle: "采集脱敏样本、导出标准训练集与准确率对比评估",
        icon: LineChart,
        action: () => navigate("/ai/finetune")
      },
      {
        id: "action-download-center",
        appCode: "file",
        category: "FAST_ACTION",
        title: "数据导出与下载中心",
        subtitle: "SXSSF 流式导出 Excel / CSV / 水印报告、模板管理与大文件异步下载",
        icon: Download,
        action: () => navigate("/file/download-center")
      },
      {
        id: "action-ai-app-builder",
        appCode: "codegen",
        category: "FAST_ACTION",
        title: "AI 智能应用工坊（自然语言建表建页）",
        subtitle: "输入业务场景描述，自动生成实体表结构、后端接口与动态页面",
        icon: Wand2,
        action: () => navigate("/codegen/ai-builder")
      },
      {
        id: "action-profile",
        category: "FAST_ACTION",
        title: "个人中心（Profile / MFA）",
        subtitle: "查看个人账号信息、绑定 TOTP 多因子认证与恢复码",
        icon: User,
        action: () => navigate("/profile")
      },
      {
        id: "action-monitor",
        appCode: "system",
        category: "FAST_ACTION",
        title: "服务与应用监控（Server APM）",
        subtitle: "实时 CPU、JVM 堆、接口 P95/P99 分位延迟、告警规则引擎",
        icon: Monitor,
        action: () => navigate("/server-monitor")
      },
      {
        id: "action-screen",
        appCode: "dashboard",
        category: "FAST_ACTION",
        title: "数字大屏驾驶舱（Data Screen）",
        subtitle: "全屏自适应科技感运营数据大屏",
        icon: Tv2,
        action: () => window.open("/screen", "_blank")
      },
      {
        id: "action-doc",
        appCode: "integration",
        category: "FAST_ACTION",
        title: "Knife4j 在线 API 接口文档",
        subtitle: "SpringDoc OpenAPI 3 交互式接口调试台",
        icon: FileCode2,
        action: () => window.open("/doc.html", "_blank")
      },
      {
        id: "app-crm",
        appCode: "crm",
        category: "APPS",
        title: "客户关系 CRM",
        subtitle: "公海池抢单、销售线索、商机阶段漏斗、合同回款与安全导出",
        icon: TrendingUp,
        action: () => navigate("/crm/customers")
      },
      {
        id: "app-erp",
        appCode: "erp",
        category: "APPS",
        title: "进销存 ERP",
        subtitle: "商品档案 SKU、实时多仓库存、采购履约入库台账",
        icon: Briefcase,
        action: () => navigate("/erp")
      },
      {
        id: "app-workflow",
        appCode: "workflow",
        category: "APPS",
        title: "工作流中心（BPM）",
        subtitle: "流程定义、节点设计器、待办与审批历史",
        icon: GitBranch,
        action: () => navigate("/workflow")
      },
      {
        id: "app-print",
        appCode: "report_print",
        category: "APPS",
        title: "单据套打与报表中心（Print）",
        subtitle: "增值税发票、采购单、物流面单套打，防伪印章与一键打印",
        icon: Printer,
        action: () => navigate("/print")
      },
      {
        id: "app-pay",
        appCode: "integration",
        category: "APPS",
        title: "统一聚合支付中台（Pay Center）",
        subtitle: "微信支付、支付宝签名验真回调、Outbox 自动结算账单",
        icon: CreditCard,
        action: () => navigate("/integration/pay")
      },
      {
        id: "app-message",
        appCode: "integration",
        category: "APPS",
        title: "多渠道消息与通知网关（Notify）",
        subtitle: "企业微信、钉钉、飞书推送，短信与邮件调度审计",
        icon: Bell,
        action: () => navigate("/integration/message")
      },
      {
        id: "plat-tenant",
        appCode: "tenant",
        category: "PLATFORM",
        title: "多租户管控与灾备中心",
        subtitle: "租户开通、应用授权、真 ZIP 快照备份与校验恢复",
        icon: Settings,
        action: () => navigate("/tenant")
      },
      {
        id: "plat-iam",
        appCode: "iam",
        category: "PLATFORM",
        title: "身份与权限中心（IAM）",
        subtitle: "用户账号、角色权限矩阵、数据权限范围、部门组织",
        icon: KeyRound,
        action: () => navigate("/iam")
      },
      {
        id: "plat-audit",
        appCode: "audit",
        category: "PLATFORM",
        title: "审计中心与字段级 Diff",
        subtitle: "全链路操作审计日志、Before/After 字段对照对比",
        icon: Lock,
        action: () => navigate("/audit/trail")
      },
      {
        id: "plat-codegen",
        appCode: "codegen",
        category: "PLATFORM",
        title: "代码生成与 AI 应用引擎（Codegen）",
        subtitle: "元数据 CRUD 生成与自然语言 AI 建模",
        icon: Cpu,
        action: () => navigate("/codegen")
      },
      {
        id: "plat-system",
        appCode: "system",
        category: "PLATFORM",
        title: "系统中心与传输安全策略",
        subtitle: "可控传输加密（X25519+AES-GCM）、安全基线、字典与序列规则",
        icon: Grid2x2,
        action: () => navigate("/system")
      }
    ],
    [navigate]
  );

  const pageCommands = useMemo<CommandItem[]>(
    () =>
      menuPages(navigation).map((trail) => {
        const page = trail[trail.length - 1];
        return {
          id: `menu-${page.code}`,
          category: "APPS",
          title: page.title,
          subtitle: trail.slice(0, -1).map((p) => p.title).join(" / ") || page.path,
          icon: Grid2x2,
          action: () => navigate(buildNavLink(page))
        };
      }),
    [navigation, navigate]
  );

  const filteredCommands = useMemo(() => {
    const enabledApps = new Set(
      enabledMenus.filter((m) => m.visible).flatMap((m) => [m.appCode, m.menuCode])
    );
    const visibleCommands = allCommands.filter(
      (cmd) =>
        (cmd.id !== "plat-tenant" || isPlatformScope) &&
        (!cmd.appCode || (!pilot && enabledApps.has(cmd.appCode)))
    );
    const kw = keyword.trim().toLowerCase();
    if (!kw) return pilot ? [...pageCommands, ...visibleCommands] : visibleCommands;
    return [...pageCommands, ...visibleCommands].filter(
      (c) =>
        c.title.toLowerCase().includes(kw) ||
        c.subtitle.toLowerCase().includes(kw) ||
        c.id.toLowerCase().includes(kw)
    );
  }, [allCommands, enabledMenus, isPlatformScope, keyword, pageCommands, pilot]);

  const workflowBlueprintNodes = useMemo<WorkflowBlueprintNode[]>(() => {
    const bp = aiResult?.actionPayload?.workflowBlueprint as { nodes?: WorkflowBlueprintNode[] } | undefined;
    return Array.isArray(bp?.nodes) ? bp.nodes : [];
  }, [aiResult]);

  const compoundSteps = useMemo<CompoundStepItem[]>(() => {
    const steps = aiResult?.actionPayload?.steps;
    return Array.isArray(steps) ? (steps as CompoundStepItem[]) : [];
  }, [aiResult]);

  const runAiInterpretation = useCallback(
    async (customInput?: string) => {
      const text = (customInput ?? keyword).trim();
      if (!allowAi || !text) return;
      setKeyword(text);
      setAiLoading(true);
      try {
        const res = await interpretAiCommand({
          input: text,
          currentPath: `${location.pathname}${location.search}`,
          executeNow: true
        });
        setAiResult(res);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "AI 指令解析失败");
      } finally {
        setAiLoading(false);
      }
    },
    [allowAi, keyword, location.pathname, location.search]
  );

  const handleExportFromAiResult = useCallback(
    async (format: "XLSX" | "PDF" | "HTML_REPORT") => {
      if (!aiResult) return;
      setAiExporting(true);
      try {
        if (aiResult.nl2sqlResult && aiResult.nl2sqlResult.rows.length > 0) {
          const nl = aiResult.nl2sqlResult;
          const out = await executeSyncExport({
            taskName: nl.chartTitle || nl.question,
            sourceType: "NL2SQL",
            sourceCode: nl.tableNames[0] || "nl2sql",
            exportFormat: format,
            adHocColumns: nl.columns,
            adHocColumnLabels: nl.columnLabels,
            adHocRows: nl.rows,
            insights: nl.insights,
            includeWatermark: true,
            desensitizeEnabled: true,
            async: false
          });
          toast.success(`已导出 ${format}（追溯码 ${out.traceCode}）`);
        } else {
          const sourceCode = String(aiResult.actionPayload?.sourceCode || "crm_customer");
          const out = await executeSyncExport({
            taskName: String(aiResult.actionPayload?.question || sourceCode),
            sourceType: "DATASET",
            sourceCode,
            exportFormat: format,
            includeWatermark: true,
            desensitizeEnabled: true,
            async: false
          });
          toast.success(`已导出 ${format}（追溯码 ${out.traceCode}）`);
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "导出失败");
      } finally {
        setAiExporting(false);
      }
    },
    [aiResult]
  );

  const handleAiFollowAction = useCallback(() => {
    if (!aiResult) return;
    onOpenChange(false);
    if (aiResult.intentCode === "CREATE_ENTITY") {
      const prompt = encodeURIComponent(String(aiResult.actionPayload?.prompt || keyword));
      navigate(`/codegen/ai-builder?prompt=${prompt}&autoDesign=1`);
      return;
    }
    if (aiResult.intentCode === "QUERY_DATA" || aiResult.intentCode === "CHAT") {
      navigate(`/ai/data-copilot?q=${encodeURIComponent(keyword.trim())}`);
      return;
    }
    navigate(aiResult.suggestedRoute || "/file/download-center");
  }, [aiResult, keyword, navigate, onOpenChange]);

  const executeCommand = useCallback(
    (cmd: CommandItem) => {
      onOpenChange(false);
      cmd.action();
    },
    [onOpenChange]
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      void runAiInterpretation();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filteredCommands.length > 0) {
        setSelectedIndex((i) => (i + 1) % filteredCommands.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filteredCommands.length > 0) {
        setSelectedIndex((i) => (i - 1 + filteredCommands.length) % filteredCommands.length);
      }
    } else if (e.key === "Enter") {
      if ((e.target as HTMLElement)?.closest("button")) return;
      e.preventDefault();
      if (aiResult) {
        handleAiFollowAction();
      } else if (filteredCommands[selectedIndex]) {
        executeCommand(filteredCommands[selectedIndex]);
      } else if (keyword.trim()) {
        void runAiInterpretation();
      }
    }
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      maxWidth="720px"
      title={allowAi ? "全局命令与 AI 指令中枢" : "搜索工作区功能"}
    >
      <div onKeyDown={handleKeyDown} className="-mx-5 -my-4 flex flex-col overflow-hidden">

          {/* Search input bar */}
          <div className="flex items-center gap-2.5 border-b border-line-subtle px-4 py-3">
            <Search className="h-4 w-4 shrink-0 text-fg-muted" />
            <input
              ref={inputRef}
              value={keyword}
              onChange={(e) => {
                setKeyword(e.target.value);
                setSelectedIndex(0);
                if (aiResult) setAiResult(null);
              }}
              placeholder={allowAi ? "搜索页面/功能，或直接用自然语言提问、建表、导出报表..." : "输入功能名称"}
              className="flex-1 bg-transparent text-sm text-fg placeholder:text-fg-muted focus:outline-none"
            />
            {allowAi && keyword.trim() && (
              <Button
                variant="primary"
                size="xs"
                loading={aiLoading}
                onClick={() => void runAiInterpretation()}
              >
                <Sparkles className="h-3.5 w-3.5" />
                AI 执行
              </Button>
            )}
            <kbd className="rounded border border-line bg-surface-subtle px-1.5 py-0.5 text-[10px] font-mono text-fg-muted">
              ESC
            </kbd>
          </div>

          {/* Natural language example pills */}
          {allowAi && !keyword.trim() && !aiResult && (
            <div className="flex flex-wrap items-center gap-1.5 border-b border-line-subtle bg-surface-subtle/50 px-4 py-2 text-xs">
              <span className="text-[11.5px] font-medium text-fg-muted">试试自然语言指令：</span>
              {AI_QUICK_EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => void runAiInterpretation(ex)}
                  className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] text-fg-secondary transition-colors hover:border-brand-border hover:bg-brand-soft hover:text-brand-text cursor-pointer"
                >
                  {ex}
                </button>
              ))}
            </div>
          )}

          {/* Inline AI interpretation & NL2SQL preview */}
          {(aiLoading || aiResult) ? (
            <div className="max-h-[60vh] overflow-y-auto p-4 space-y-3">
              {aiLoading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-xs text-fg-muted">
                  <Loader2 className="h-4 w-4 animate-spin text-brand" />
                  正在解析自然语言指令并执行实时检索…
                </div>
              ) : aiResult ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <StatusBadge tone="primary">{aiResult.intentLabel}</StatusBadge>
                      <span className="text-xs text-fg-muted tabular-nums">
                        置信度 {Math.round(aiResult.confidence * 100)}%
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(aiResult.nl2sqlResult ||
                        aiResult.intentCode === "EXPORT_DATA" ||
                        aiResult.intentCode === "COMPOUND_PLAN") && (
                        <>
                          <Button
                            variant="secondary"
                            size="xs"
                            loading={aiExporting}
                            onClick={() => void handleExportFromAiResult("XLSX")}
                          >
                            <Download className="h-3 w-3" />
                            导出 Excel
                          </Button>
                          <Button
                            variant="secondary"
                            size="xs"
                            loading={aiExporting}
                            onClick={() => void handleExportFromAiResult("PDF")}
                          >
                            <FileText className="h-3 w-3" />
                            生成 PDF
                          </Button>
                          <Button
                            variant="secondary"
                            size="xs"
                            loading={aiExporting}
                            onClick={() => void handleExportFromAiResult("HTML_REPORT")}
                          >
                            分析报告
                          </Button>
                        </>
                      )}
                      <Button variant="primary" size="xs" onClick={handleAiFollowAction}>
                        {aiResult.intentCode === "CREATE_ENTITY" ? "前往 AI 应用工坊建模" : "在工作台展开"}
                        <ArrowRight className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>

                  <p className="text-[13px] leading-relaxed text-fg">{aiResult.explanation}</p>

                  {compoundSteps.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {compoundSteps.map((s) => (
                        <StatusBadge key={s.step} tone={s.status === "DONE" ? "success" : "primary"}>
                          Step {s.step}: {s.title}
                        </StatusBadge>
                      ))}
                    </div>
                  )}

                  {workflowBlueprintNodes.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {workflowBlueprintNodes.map((node, idx) => (
                        <span key={node.id} className="inline-flex items-center gap-1.5">
                          <StatusBadge
                            tone={
                              node.type === "GATEWAY"
                                ? "warning"
                                : node.type === "APPROVAL"
                                  ? "primary"
                                  : "success"
                            }
                          >
                            {node.name}
                          </StatusBadge>
                          {idx < workflowBlueprintNodes.length - 1 && (
                            <span className="text-xs text-fg-muted">/</span>
                          )}
                        </span>
                      ))}
                    </div>
                  )}

                  {aiResult.nl2sqlResult && (
                    <div className="space-y-2 rounded-xl border border-line-subtle bg-surface-subtle/50 p-3">
                      {aiResult.nl2sqlResult.insights.length > 0 && (
                        <div className="text-xs font-medium text-brand-text">
                          {aiResult.nl2sqlResult.insights[0]}
                        </div>
                      )}
                      {aiResult.nl2sqlResult.rows.length > 0 && (
                        <div className="max-h-52 overflow-auto rounded-lg border border-line bg-surface">
                          <table className="w-full border-collapse text-left text-xs">
                            <thead className="sticky top-0 bg-surface-subtle">
                              <tr>
                                {aiResult.nl2sqlResult.columns.slice(0, 6).map((col) => (
                                  <th
                                    key={col}
                                    className="border-b border-line-subtle px-2.5 py-1.5 font-medium text-fg-secondary whitespace-nowrap"
                                  >
                                    {aiResult.nl2sqlResult?.columnLabels[col] || col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-line-subtle">
                              {aiResult.nl2sqlResult.rows.slice(0, 6).map((row, rIdx) => (
                                <tr key={rIdx}>
                                  {aiResult.nl2sqlResult?.columns.slice(0, 6).map((col) => (
                                    <td key={col} className="px-2.5 py-1.5 text-fg whitespace-nowrap">
                                      {String(row[col] ?? "-")}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                      {aiResult.nl2sqlResult.sql && (
                        <pre className="overflow-x-auto rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-200">
                          <code>{aiResult.nl2sqlResult.sql}</code>
                        </pre>
                      )}
                    </div>
                  )}
                </>
              ) : null}
            </div>
          ) : filteredCommands.length > 0 ? (
            <div className="max-h-[380px] overflow-y-auto p-2">
              {filteredCommands.slice(0, 40).map((cmd, idx) => {
                const Icon = cmd.icon;
                const active = idx === selectedIndex;
                return (
                  <button
                    key={cmd.id}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => executeCommand(cmd)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors cursor-pointer",
                      active ? "bg-brand-soft text-brand-text" : "text-fg hover:bg-surface-hover"
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                        active ? "bg-brand text-brand-fg" : "bg-surface-subtle text-fg-muted"
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[13px] font-medium">{cmd.title}</span>
                        <span className="rounded bg-surface-subtle px-1.5 py-0.5 text-[10px] font-medium text-fg-muted">
                          {cmd.category === "FAST_ACTION" ? "指令" : cmd.category === "APPS" ? "应用" : "底座"}
                        </span>
                      </div>
                      <div className="truncate text-[11.5px] text-fg-muted">{cmd.subtitle}</div>
                    </div>
                    {active && (
                      <kbd className="shrink-0 rounded border border-brand-border bg-surface px-1.5 py-0.5 text-[10px] font-mono text-brand-text">
                        ↵ Enter
                      </kbd>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 py-12 text-center">
              <Wand2 className="h-7 w-7 text-brand" />
              <p className="text-xs text-fg-muted">
                {allowAi ? <>没有匹配的固定菜单，按 <strong className="text-fg">Enter</strong> 让 AI 执行「{keyword}」</> : "此工作区没有匹配的功能"}
              </p>
            </div>
          )}

          {/* Footer shortcuts */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle bg-surface-subtle/60 px-4 py-2 text-[11px] text-fg-muted">
            <div className="flex items-center gap-3">
              <span>↑ ↓ 导航</span>
              <span>↵ 执行 / 跳转</span>
              {allowAi && <span>⌘/Ctrl+↵ 强制 AI 解析</span>}
              <span>ESC 关闭</span>
            </div>
            <span>⌘K 全局中枢</span>
          </div>
      </div>
    </ModalDialog>
  );
}
