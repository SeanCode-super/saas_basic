import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Building2, CalendarCheck, CheckCircle2, Sparkles, UserPlus, X } from "lucide-react";
import { Button, StatusBadge, SurfaceCard } from "@saas-basics/ui";
import { listReOpportunities, listReProjects } from "../../api";
import { PublicCatalogImportDialog } from "../projects/PublicCatalogImportDialog";

export interface QuickStartOnboardingCardProps {
  tenantId?: number;
  userId?: number;
  canEditUnit: boolean;
  onRefreshWorkbench?: () => void;
}

export function QuickStartOnboardingCard({
  tenantId,
  userId,
  canEditUnit,
  onRefreshWorkbench
}: QuickStartOnboardingCardProps) {
  const navigate = useNavigate();
  const storageKey = `re_onboarding_dismissed_v1_${tenantId ?? 0}_${userId ?? 0}`;
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(storageKey) === "1";
    } catch {
      return false;
    }
  });
  const [projectCount, setProjectCount] = useState<number | null>(null);
  const [customerCount, setCustomerCount] = useState<number | null>(null);
  const [catalogOpen, setCatalogOpen] = useState(false);

  const loadProgress = useCallback(async () => {
    try {
      const [projects, opportunities] = await Promise.all([
        listReProjects(),
        listReOpportunities()
      ]);
      setProjectCount(Array.isArray(projects) ? projects.length : 0);
      setCustomerCount(Array.isArray(opportunities) ? opportunities.length : 0);
    } catch {
      // Non-blocking onboarding check
    }
  }, []);

  useEffect(() => {
    if (!dismissed && tenantId && tenantId !== 1) {
      void loadProgress();
    }
  }, [dismissed, tenantId, loadProgress]);

  if (dismissed || !tenantId || tenantId === 1) return null;
  if (projectCount === null || customerCount === null) return null;
  if (projectCount > 0 && customerCount > 0) return null;

  const doneCount = (projectCount > 0 ? 1 : 0) + (customerCount > 0 ? 1 : 0);

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(storageKey, "1");
    } catch {
      // ignore
    }
  };

  const steps = [
    {
      done: projectCount > 0,
      icon: Building2,
      title: "1. 准备在售楼盘",
      desc: projectCount > 0 ? `已就绪 ${projectCount} 个楼盘` : "从平台公共盘库一键引用同城热盘，省去手工录盘",
      actionLabel: canEditUnit ? "一键引用公共盘" : "查看在售项目",
      onAction: () => {
        if (canEditUnit) setCatalogOpen(true);
        else navigate("/apps/real_estate/projects/list");
      }
    },
    {
      done: customerCount > 0,
      icon: UserPlus,
      title: "2. 登记第 1 位客户",
      desc: customerCount > 0 ? `已建档 ${customerCount} 组客户` : "录入购房预算与家庭意向，开启 360° 成交作战",
      actionLabel: "去登记客户",
      onAction: () => navigate("/apps/real_estate/customers/opportunities")
    },
    {
      done: false,
      icon: Sparkles,
      title: "3. 生成家庭选房单",
      desc: "AI 按预算户型匹配好房，一键发给客户微信看盘",
      actionLabel: "去智能选盘",
      onAction: () => navigate("/apps/real_estate/matching/selection")
    },
    {
      done: false,
      icon: CalendarCheck,
      title: "4. 安排带看与复盘",
      desc: "带看后 2 分钟口述复盘，AI 自动沉淀偏好与下次跟进",
      actionLabel: "去带看排班",
      onAction: () => navigate("/apps/real_estate/visits/schedule")
    }
  ];

  return (
    <>
      <SurfaceCard padding="md" className="mb-3.5 border-brand-border bg-gradient-to-r from-brand-soft/45 via-surface to-surface">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 flex flex-wrap items-center gap-2">
            <StatusBadge tone="primary">5 分钟开局引导</StatusBadge>
            <h3 className="m-0 text-sm font-semibold text-fg">
              欢迎来到您的专属房产工作台，完成前两步即可跑通完整选盘成交闭环
            </h3>
            <span className="text-xs text-fg-muted whitespace-nowrap">已完成 {doneCount} / 4</span>
          </div>
          <Button variant="ghost" size="xs" className="shrink-0" onClick={handleDismiss} aria-label="收起开局引导">
            <X className="h-3.5 w-3.5" />
            暂不需要
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          {steps.map((step) => {
            const Icon = step.icon;
            return (
              <div
                key={step.title}
                className="flex flex-col justify-between gap-2.5 rounded-xl border border-line bg-surface p-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-fg">
                      <Icon className="h-3.5 w-3.5 text-brand" />
                      {step.title}
                    </span>
                    {step.done && <CheckCircle2 className="h-4 w-4 text-success shrink-0" />}
                  </div>
                  <p className="mt-1.5 mb-0 text-[11.5px] leading-relaxed text-fg-secondary">{step.desc}</p>
                </div>
                <div>
                  <Button
                    size="xs"
                    variant={step.done ? "outline" : "soft"}
                    onClick={step.onAction}
                  >
                    {step.done ? "查看" : step.actionLabel}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </SurfaceCard>

      <PublicCatalogImportDialog
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        onImported={() => {
          void loadProgress();
          onRefreshWorkbench?.();
        }}
      />
    </>
  );
}
