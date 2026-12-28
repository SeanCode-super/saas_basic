import { startTransition, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { X } from "lucide-react";
import { getAuthBridge } from "@saas-basics/core-sdk";
import { Button } from "@saas-basics/ui";
import { DesktopSelection } from "./selection/DesktopSelection";
import { EstateJobContext } from "./EstateJobContext";
import {
  ReBusinessQueue,
  WorkbenchSection,
  useWorkbenchDataStore
} from "./workbench";
import {
  LeadDispatchCenter,
  OpportunitiesSection,
  ProjectFilingCenter,
  WorkphoneAndEcCenter
} from "./customers";
import { ProjectsSection } from "./projects";
import { useProjectsWorkspaceStore } from "./projects/_projectsHelpers";
import {
  AfterSalesSection,
  FinanceSection,
  GroupSection,
  MatchSection,
  OpeningSection,
  ReConversionReview,
  RePolicyRules,
  SalesLeaderboardView,
  TeamCommandCenter,
  TradeSection,
  useCurrentAuth,
  useTradeGovernanceStore,
  type RePendingIntent
} from "./trade-governance";
import {
  RePaneRouteProvider,
  parseRealEstateRoute,
  type RePaneRouteSnapshot
} from "./RePaneRouteContext";
import "./RealEstateView.css";

export type ReSection =
  | "workbench"
  | "opportunities"
  | "projects"
  | "match"
  | "trade"
  | "opening"
  | "finance"
  | "after_sales"
  | "group";

const SECTION_KEYS: ReSection[] = [
  "workbench",
  "opportunities",
  "projects",
  "match",
  "trade",
  "opening",
  "finance",
  "after_sales",
  "group"
];

const QUEUE_HANDLES = new Set([
  "customers/assignments",
  "visits/invitations",
  "visits/records",
  "funds/accounts",
  "funds/invoices",
  "funds/partners",
  "commissions/contributions",
  "commissions/payments",
  "team/pipeline",
  "team/coaching",
  "team/transfers",
  "oa/notices",
  "oa/training",
  "analytics/inventory",
  "analytics/revenue",
  "settings/access",
  "settings/privacy",
  "settings/offline"
]);

const DOMAIN_SECTIONS: Record<string, ReSection> = {
  work: "workbench",
  customers: "opportunities",
  visits: "opportunities",
  projects: "projects",
  matching: "match",
  onsite: "trade",
  contracts: "trade",
  funds: "finance",
  commissions: "finance",
  aftersales: "after_sales",
  "after-sales": "after_sales",
  opening: "opening",
  team: "group",
  oa: "group",
  analytics: "group",
  settings: "group"
};

const SPECIALIZED_SECTIONS: Record<string, ReSection> = {
  "onsite/registrations": "opening",
  "onsite/opening": "opening",
  "opening/sessions": "opening",
  "contracts/claims": "opening",
  "after-sales/cases": "after_sales",
  "commissions/ledger": "finance",
  "visits/schedule": "workbench",
  "oa/leave": "workbench",
  "funds/reconciliation": "group"
};

const LEGACY_DESTINATIONS: Record<ReSection, string> = {
  workbench: "work/today",
  opportunities: "customers/opportunities",
  projects: "projects/list",
  match: "matching/recommendations",
  trade: "contracts/orders",
  opening: "onsite/filings",
  finance: "funds/receipts",
  after_sales: "aftersales/tickets",
  group: "team/cooperation"
};

const STANDALONE_HANDLES = new Set([
  "analytics/rankings",
  "team/roster",
  "analytics/targets",
  "analytics/group",
  "customers/dispatch",
  "onsite/filings",
  "visits/recordings",
  "settings/integrations",
  "analytics/conversion",
  "settings/policies"
]);

function resolveSectionFromPath(path: string): ReSection | null {
  const clean = path.split("?")[0].replace(/\/+$/, "");
  const seg = clean.split("/").pop() as ReSection | undefined;
  return seg && SECTION_KEYS.includes(seg) ? seg : null;
}

export interface RealEstateViewProps {
  initialSection?: ReSection;
}

export function RealEstateView({ initialSection }: RealEstateViewProps = {}) {
  const location = useLocation();
  const navigate = useNavigate();
  const params = useParams<{ section?: string }>();
  const { user, hasPermission } = useCurrentAuth();
  const kind = getAuthBridge().getWorkspaceContext?.()?.kind;
  const pilot = kind === "PERSONAL" || kind === "TEAM";
  const canTrade = !pilot && hasPermission("biz_real_estate:trade");
  const isOnRealEstateRoute = location.pathname.startsWith("/apps/real_estate");
  const lastReRouteRef = useRef<RePaneRouteSnapshot>(
    parseRealEstateRoute(location.pathname, location.search, isOnRealEstateRoute)
  );
  if (isOnRealEstateRoute) {
    lastReRouteRef.current = parseRealEstateRoute(location.pathname, location.search, true);
  }
  const activeRouteSnapshot: RePaneRouteSnapshot = isOnRealEstateRoute
    ? lastReRouteRef.current
    : { ...lastReRouteRef.current, isActive: false };

  const { handle, domain, recordId } = activeRouteSnapshot;
  const pilotShares = pilot && handle === "matching/shares";
  const selectionBoard = handle === "matching/selection" || pilotShares;

  // Synchronized context across all sub-domain Zustand stores
  const tgOpportunities = useTradeGovernanceStore((s) => s.opportunities);
  const tgSelectedOppId = useTradeGovernanceStore((s) => s.selectedOpportunityId);
  const tgEnsureOpportunities = useTradeGovernanceStore((s) => s.ensureOpportunities);
  const tgSetOppId = useTradeGovernanceStore((s) => s.setSelectedOpportunityId);
  const tgSetProjId = useTradeGovernanceStore((s) => s.setSelectedProjectId);
  const tgSetOrderId = useTradeGovernanceStore((s) => s.setSelectedOrderId);
  const tgSetPendingIntent = useTradeGovernanceStore((s) => s.setPendingIntent);

  const wbSetOppId = useWorkbenchDataStore((s) => s.setSelectedOpportunityId);
  const wbSetProjId = useWorkbenchDataStore((s) => s.setSelectedProjectId);
  const wbSetPendingIntent = useWorkbenchDataStore((s) => s.setPendingIntent);

  const projSetOppId = useProjectsWorkspaceStore((s) => s.setSelectedOpportunityId);
  const projSetProjId = useProjectsWorkspaceStore((s) => s.setSelectedProjectId);

  const setSyncedOppId = useCallback(
    (id?: number) => {
      tgSetOppId(id);
      wbSetOppId(id);
      projSetOppId(id);
    },
    [tgSetOppId, wbSetOppId, projSetOppId]
  );

  const setSyncedProjId = useCallback(
    (id?: number) => {
      tgSetProjId(id);
      wbSetProjId(id);
      projSetProjId(id);
    },
    [tgSetProjId, wbSetProjId, projSetProjId]
  );

  const setSyncedPendingIntent = useCallback(
    (intent: RePendingIntent) => {
      tgSetPendingIntent(intent);
      wbSetPendingIntent(intent);
    },
    [tgSetPendingIntent, wbSetPendingIntent]
  );

  // Redirect legacy/alias direct URLs cleanly to their canonical routes
  useEffect(() => {
    if (!isOnRealEstateRoute) return;
    const ALIAS_REDIRECTS: Record<string, string> = {
      "analytics/screen": "/real-estate-screen",
      "analytics/depletion": "/real-estate-screen",
      "commissions/ledger": "/apps/real_estate/commissions/mine",
      "opening/sessions": "/apps/real_estate/onsite/opening",
      "after-sales/cases": "/apps/real_estate/aftersales/tickets"
    };
    const target = ALIAS_REDIRECTS[handle];
    if (target) {
      navigate(target, { replace: true });
    }
  }, [isOnRealEstateRoute, handle, navigate]);

  const cityMapHome =
    handle === "projects/list" &&
    !recordId &&
    new URLSearchParams(activeRouteSnapshot.search).get("view") !== "ledger";

  const activeSection: ReSection = useMemo(() => {
    const legacySection = params.section && SECTION_KEYS.includes(params.section as ReSection)
      ? (params.section as ReSection)
      : null;
    return (
      SPECIALIZED_SECTIONS[handle] ||
      DOMAIN_SECTIONS[domain] ||
      legacySection ||
      initialSection ||
      resolveSectionFromPath(activeRouteSnapshot.pathname) ||
      "opportunities"
    );
  }, [handle, domain, params.section, initialSection, activeRouteSnapshot.pathname]);

  const isQueue = QUEUE_HANDLES.has(handle);

  // Sync URL params / route IDs into all stores — ONLY while on a real-estate route,
  // and ONLY for handles whose /:recordId is genuinely an opportunityId (never projects/leads/recordings).
  useEffect(() => {
    if (!isOnRealEstateRoute) return;
    const sp = new URLSearchParams(location.search);
    const qOppId = Number(sp.get("opportunityId") || 0);
    const qProjId = Number(sp.get("projectId") || 0);
    const qOrderId = Number(sp.get("orderId") || 0);

    const oppRecordHandles = new Set([
      "customers/opportunities",
      "customers/families",
      "customers/dedup",
      "customers/needs",
      "visits/followups",
      "matching/needs",
      "matching/recommendations",
      "matching/selection",
      "matching/compare",
      "matching/shares"
    ]);
    if (oppRecordHandles.has(handle) && recordId) {
      setSyncedOppId(recordId);
    }
    if (domain === "projects" && recordId) {
      setSyncedProjId(recordId);
    }
    if (qOppId > 0) setSyncedOppId(qOppId);
    if (qProjId > 0) setSyncedProjId(qProjId);
    if (qOrderId > 0) tgSetOrderId(qOrderId);
  }, [isOnRealEstateRoute, location.pathname, location.search, domain, handle, recordId, setSyncedOppId, setSyncedProjId, tgSetOrderId]);

  useEffect(() => {
    if (tgSelectedOppId && tgOpportunities.length === 0) {
      void tgEnsureOpportunities().catch(() => {});
    }
  }, [tgSelectedOppId, tgOpportunities.length, tgEnsureOpportunities]);

  const selectedOpportunity = useMemo(
    () => tgOpportunities.find((o) => o.id === tgSelectedOppId) ?? null,
    [tgOpportunities, tgSelectedOppId]
  );

  const go = useCallback(
    (destination: string, query: Record<string, string | number | undefined> = {}) => {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && String(v) !== "") {
          qs.set(k, String(v));
        }
      }
      const search = qs.toString();
      const targetUrl = `/apps/real_estate/${destination}${search ? `?${search}` : ""}`;
      startTransition(() => navigate(targetUrl));
    },
    [navigate]
  );

  const navigateSection = useCallback(
    (section: ReSection) => {
      go(LEGACY_DESTINATIONS[section]);
    },
    [go]
  );

  const handleOpenCustomer = useCallback(
    (oppId: number) => {
      setSyncedOppId(oppId);
      go(`customers/opportunities/${oppId}`);
    },
    [go, setSyncedOppId]
  );

  const handleGoMatch = useCallback(
    (oppId?: number) => {
      if (oppId) setSyncedOppId(oppId);
      go(`matching/recommendations${oppId ? `/${oppId}` : ""}`);
    },
    [go, setSyncedOppId]
  );

  const handleScheduleVisit = useCallback(
    (oppId: number, projectCode?: string, unitLabel?: string, shareId?: number) => {
      setSyncedOppId(oppId);
      setSyncedPendingIntent({ type: "SCHEDULE_VISIT", opportunityId: oppId, projectCode, unitLabel });
      go("visits/schedule", { opportunityId: oppId, projectCode, unitLabel, shareId });
    },
    [go, setSyncedOppId, setSyncedPendingIntent]
  );

  const handleGoQuoteTrade = useCallback(
    (oppId?: number, projectId?: number, unitId?: number) => {
      if (oppId) {
        setSyncedOppId(oppId);
        setSyncedPendingIntent({ type: "CREATE_QUOTE", opportunityId: oppId, projectId, unitId });
      }
      if (projectId) setSyncedProjId(projectId);
      go("contracts/quotes", { opportunityId: oppId, projectId, unitId });
    },
    [go, setSyncedOppId, setSyncedProjId, setSyncedPendingIntent]
  );

  const handleGoFinanceReceipt = useCallback(
    (orderId: number, projectId?: number) => {
      tgSetOrderId(orderId);
      if (projectId) setSyncedProjId(projectId);
      setSyncedPendingIntent({ type: "RECORD_RECEIPT", orderId, projectId });
      go("funds/receipts", { orderId, projectId });
    },
    [go, tgSetOrderId, setSyncedProjId, setSyncedPendingIntent]
  );

  const handleGoAfterSales = useCallback(
    (orderId: number, projectId?: number) => {
      tgSetOrderId(orderId);
      if (projectId) setSyncedProjId(projectId);
      setSyncedPendingIntent({ type: "CREATE_TICKET", orderId, projectId });
      go("aftersales/tickets", { orderId, projectId });
    },
    [go, tgSetOrderId, setSyncedProjId, setSyncedPendingIntent]
  );

  const handleCreateReferralCustomer = useCallback(
    (salutation?: string, mobile?: string) => {
      setSyncedPendingIntent({ type: "CREATE_REFERRAL", salutation, mobile });
      go("customers/opportunities");
    },
    [go, setSyncedPendingIntent]
  );

  const operatorDisplay = user?.nickname || user?.username || "置业顾问";

  const innerViewKey = useMemo(() => {
    if (activeSection === "projects" && !isQueue && !STANDALONE_HANDLES.has(handle)) {
      return "section::projects";
    }
    return handle || activeSection;
  }, [activeSection, isQueue, handle]);

  const renderContent = () => {
    if (handle === "analytics/rankings") {
      return <SalesLeaderboardView />;
    }
    if (handle === "team/roster" || handle === "analytics/targets" || handle === "analytics/group") {
      return <TeamCommandCenter />;
    }
    if (handle === "customers/dispatch") {
      return <LeadDispatchCenter />;
    }
    if (handle === "onsite/filings") {
      return <ProjectFilingCenter />;
    }
    if (handle === "visits/recordings" || handle === "settings/integrations") {
      return <WorkphoneAndEcCenter />;
    }
    if (handle === "analytics/conversion") {
      return <ReConversionReview />;
    }
    if (handle === "settings/policies") {
      return <RePolicyRules />;
    }
    if (isQueue) {
      return <ReBusinessQueue />;
    }
    if (activeSection === "workbench") {
      return <WorkbenchSection onOpenCustomer={handleOpenCustomer} onGoMatch={handleGoMatch} />;
    }
    if (activeSection === "opportunities") {
      return (
        <OpportunitiesSection
          workPageHandle={handle}
          initialSubView={handle === "customers/pool" ? "pool" : "list"}
          onGoMatch={handleGoMatch}
          onScheduleVisit={handleScheduleVisit}
          onGoTrade={canTrade ? handleGoQuoteTrade : undefined}
          onSelectOpportunity={setSyncedOppId}
        />
      );
    }
    if (activeSection === "projects") {
      return (
        <ProjectsSection
          onGoMatch={handleGoMatch}
          onScheduleVisit={handleScheduleVisit}
          onGoQuote={canTrade ? handleGoQuoteTrade : undefined}
        />
      );
    }
    if (selectionBoard) {
      const query = new URLSearchParams(activeRouteSnapshot.search);
      const initialId = recordId || Number(query.get("opportunityId")) || undefined;
      return (
        <DesktopSelection key={(initialId || "trial")+activeRouteSnapshot.search} initialId={initialId}
          panel={pilotShares ? "family" : query.get("panel") || undefined}
          opportunities={!pilotShares && query.get("panel") === "opportunities"}
          canShare={hasPermission("biz_real_estate:share")}
          canTrade={canTrade} canVisit={hasPermission("biz_real_estate:visit")}
          canSave={hasPermission("biz_real_estate:followup")} canCreate={hasPermission("biz_real_estate:create")}
          visit={handleScheduleVisit} quote={handleGoQuoteTrade} customer={handleOpenCustomer}
          project={(id) => go((pilot ? "projects/list/" : "projects/materials/") + id)} studio={() => go("work/today")}
          shareHistory={(id) => go("matching/shares", { opportunityId: id })} />
      );
    }
    if (activeSection === "match") {
      return (
        <MatchSection
          onGoQuote={canTrade ? handleGoQuoteTrade : undefined}
          onScheduleVisit={handleScheduleVisit}
          onOpenCustomer={handleOpenCustomer}
        />
      );
    }
    if (activeSection === "trade") {
      return (
        <TradeSection
          onGoFinanceReceipt={handleGoFinanceReceipt}
          onGoAfterSales={handleGoAfterSales}
          onGoOpening={() => navigateSection("opening")}
        />
      );
    }
    if (activeSection === "opening") {
      return (
        <OpeningSection
          onGoTrade={() => navigateSection("trade")}
          onOpenCustomer={handleOpenCustomer}
        />
      );
    }
    if (activeSection === "finance") {
      return <FinanceSection />;
    }
    if (activeSection === "after_sales") {
      return <AfterSalesSection onCreateReferral={handleCreateReferralCustomer} />;
    }
    return <GroupSection />;
  };

  const currentSectionNode = renderContent();

  // Keep up to 8 visited real-estate sections mounted so switching sidebar pages is 0ms instant,
  // while freezing each inactive pane's route snapshot so hidden sections NEVER react to another page's recordId.
  const [sectionCache, setSectionCache] = useState<
    Array<{ key: string; node: ReactNode; route: RePaneRouteSnapshot; lastUsed: number }>
  >(() => [
    { key: innerViewKey, node: currentSectionNode, route: activeRouteSnapshot, lastUsed: Date.now() }
  ]);

  useEffect(() => {
    if (!isOnRealEstateRoute) return;
    setSectionCache((prev) => {
      const now = Date.now();
      const idx = prev.findIndex((item) => item.key === innerViewKey);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { key: innerViewKey, node: currentSectionNode, route: activeRouteSnapshot, lastUsed: now };
        return next;
      }
      const next = [...prev, { key: innerViewKey, node: currentSectionNode, route: activeRouteSnapshot, lastUsed: now }];
      if (next.length > 8) {
        let evictIdx = -1;
        let oldest = Infinity;
        for (let i = 0; i < next.length; i++) {
          if (next[i].key !== innerViewKey && next[i].lastUsed < oldest) {
            oldest = next[i].lastUsed;
            evictIdx = i;
          }
        }
        if (evictIdx >= 0) next.splice(evictIdx, 1);
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnRealEstateRoute, innerViewKey, handle, activeSection, location.pathname, location.search]);

  const renderedSections = useMemo(() => {
    const idx = sectionCache.findIndex((item) => item.key === innerViewKey);
    if (idx >= 0) {
      return sectionCache.map((item, i) =>
        i === idx
          ? { ...item, node: currentSectionNode, route: activeRouteSnapshot }
          : { ...item, route: { ...item.route, isActive: false } }
      );
    }
    return [
      ...sectionCache.map((item) => ({ ...item, route: { ...item.route, isActive: false } })),
      { key: innerViewKey, node: currentSectionNode, route: activeRouteSnapshot, lastUsed: Date.now() }
    ];
  }, [sectionCache, innerViewKey, currentSectionNode, activeRouteSnapshot]);

  return (
    <div
      className={`re-shell${cityMapHome ? " re-shell--city-map" : ""}`}
      data-re-watermark={`${operatorDisplay} · 天枢房产工作台`}
    >
      {!pilot && <EstateJobContext />}

      {!isQueue && !selectionBoard &&
        (activeSection === "match" || activeSection === "trade" || activeSection === "opening") &&
        selectedOpportunity && (
          <div className="re-context-strip">
            <div className="re-ctx-items">
              <span className="re-ctx-pill">
                <span>
                  服务客户：{selectedOpportunity.title} ({selectedOpportunity.opportunityCode})
                </span>
                <button
                  type="button"
                  className="re-ctx-pill__close"
                  aria-label="清除当前服务客户"
                  onClick={() => setSyncedOppId(undefined)}
                >
                  <X size={11} />
                </button>
              </span>
            </div>
            <div className="re-ctx-actions">
              {activeSection !== "match" && (
                <Button size="xs" variant="link" onClick={() => handleGoMatch(selectedOpportunity.id)}>
                  帮该客户选房
                </Button>
              )}
              {activeSection !== "trade" && canTrade && (
                <Button size="xs" variant="link" onClick={() => handleGoQuoteTrade(selectedOpportunity.id)}>
                  查看/发起交易
                </Button>
              )}
            </div>
          </div>
        )}

      {renderedSections.map((item) => {
        const isActive = item.key === innerViewKey && isOnRealEstateRoute;
        return (
          <div
            key={item.key}
            className="re-content-body"
            style={{ display: isActive ? "block" : "none" }}
            aria-hidden={!isActive || undefined}
          >
            <RePaneRouteProvider value={item.route}>
              {item.node}
            </RePaneRouteProvider>
          </div>
        );
      })}
    </div>
  );
}

export default RealEstateView;
