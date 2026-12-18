import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Monitor, Sparkles } from "lucide-react";
import { Button, ControlSurface, Select, StatusBadge, cn } from "@saas-basics/ui";
import { estateDomains, estateLegacyTargets, getEstateDomain, getEstatePage } from "../navigation";
import { useEstateJobStore } from "../stores/estateJob";
import { ReAdvisorAiToolkitDrawer } from "./ReAdvisorAiToolkitDrawer";
import { ReWorkbenchSection } from "./sections/ReWorkbenchSection";
import { ReCustomersSection } from "./sections/ReCustomersSection";
import { ReProjectsSection } from "./sections/ReProjectsSection";
import { ReTradeFinanceSection } from "./sections/ReTradeFinanceSection";
import { ReTeamAnalyticsSection } from "./sections/ReTeamAnalyticsSection";

export function RealEstateView() {
  const location = useLocation();
  const navigate = useNavigate();
  const params = useParams<{ domain?: string; page?: string; section?: string }>();
  const { roles, selectedId, load, select } = useEstateJobStore();
  const [aiOpen, setAiOpen] = useState(false);
  const [aiCtx, setAiCtx] = useState<{ oppId?: number; label?: string }>({});

  useEffect(() => {
    void load("current-user");
  }, [load]);

  // Resolve domain & page from route params first, then pathname fallback
  // (guarantees exact resolution even when matched via literal DB-menu routes)
  const pathMatch = /^\/apps\/real_estate\/([^/]+)(?:\/([^/]+))?/.exec(location.pathname);
  let domain = params.domain || "";
  let page = params.page || "";
  let section = params.section || "";

  if (!domain && !section && pathMatch) {
    const seg1 = pathMatch[1];
    const seg2 = pathMatch[2];
    if (seg2) {
      domain = seg1;
      page = seg2;
    } else if (getEstateDomain(seg1)) {
      domain = seg1;
    } else {
      section = seg1;
    }
  }

  if (!domain && section) {
    const legacy = estateLegacyTargets[section]?.[0];
    if (legacy) {
      const [d, p] = legacy.split("/");
      domain = d;
      page = p;
    } else if (getEstateDomain(section)) {
      domain = section;
    }
  }
  if (!domain) domain = "work";
  const domainDef = getEstateDomain(domain) ?? estateDomains[0];
  if (!page) page = domainDef.pages[0]?.key || "today";
  const pageDef = getEstatePage(domainDef.key, page) ?? domainDef.pages[0];

  const openAi = (oppId?: number, label?: string) => {
    setAiCtx({ oppId, label });
    setAiOpen(true);
  };

  const renderSection = () => {
    if (domainDef.key === "work") {
      return <ReWorkbenchSection onOpenAi={openAi} />;
    }
    if (domainDef.key === "customers" || domainDef.key === "visits") {
      const initialView =
        pageDef.key === "pool" ? "pool" : pageDef.key === "recordings" ? "workphone" : "families";
      return <ReCustomersSection key={initialView} initialView={initialView} onOpenAi={openAi} />;
    }
    if (domainDef.key === "projects" || domainDef.key === "matching") {
      const initialSubTab =
        domainDef.key === "matching"
          ? "match"
          : pageDef.key === "inventory" || pageDef.key === "pricing" || pageDef.key === "checks"
            ? "units"
            : "floorplans";
      return <ReProjectsSection key={`${domainDef.key}-${initialSubTab}`} initialSubTab={initialSubTab} />;
    }
    if (
      domainDef.key === "onsite" ||
      domainDef.key === "contracts" ||
      domainDef.key === "funds" ||
      domainDef.key === "commissions" ||
      domainDef.key === "aftersales"
    ) {
      const initialView =
        domainDef.key === "funds"
          ? "finance"
          : domainDef.key === "commissions"
            ? "commissions"
            : domainDef.key === "aftersales"
              ? "aftersales"
              : pageDef.key === "holds"
                ? "holds"
                : "orders";
      return <ReTradeFinanceSection key={initialView} initialView={initialView} />;
    }
    return <ReTeamAnalyticsSection key={`${domainDef.key}-${pageDef.key}`} domain={domainDef.key} page={pageDef.key} />;
  };

  return (
    <ControlSurface
      title={`${domainDef.label} · ${pageDef.label}`}
      badge={<StatusBadge tone="primary">房地产销售云</StatusBadge>}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {roles.length > 0 && (
            <Select
              className="w-44"
              size="sm"
              value={String(selectedId)}
              onValueChange={(v) => select(Number(v))}
              options={[
                { value: "0", label: "全部授权岗位视角" },
                ...roles.map((r) => ({ value: String(r.id), label: r.name }))
              ]}
            />
          )}
          <Button variant="outline" size="xs" onClick={() => navigate("/real-estate-screen")}>
            <Monitor className="h-3.5 w-3.5" />
            战情大屏
          </Button>
          <Button variant="primary" size="xs" onClick={() => openAi()}>
            <Sparkles className="h-3.5 w-3.5" />
            AI 顾问赋能
          </Button>
        </div>
      }
    >
      {/* Domain Sub-Pages Pill Bar */}
      <div className="mb-4 flex flex-wrap gap-1.5">
        {domainDef.pages.map((p) => {
          const active = p.key === pageDef.key;
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => navigate(`/apps/real_estate/${domainDef.key}/${p.key}`)}
              className={cn(
                "rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                active
                  ? "border-brand-border bg-brand-soft text-brand-text"
                  : "border-line bg-surface text-fg-secondary hover:bg-surface-hover"
              )}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {renderSection()}

      <ReAdvisorAiToolkitDrawer
        open={aiOpen}
        onOpenChange={setAiOpen}
        opportunityId={aiCtx.oppId}
        customerLabel={aiCtx.label}
      />
    </ControlSurface>
  );
}

export default RealEstateView;
