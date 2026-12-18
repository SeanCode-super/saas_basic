import type { QueryClient } from "@tanstack/react-query";
import {
  getReLeadDispatchLedger,
  getReOpportunityDetail,
  listAllReFilingsPaged,
  listReCityProjects,
  listReOpportunitiesPaged,
  listReProjectCities,
  listReProjects,
  type ReLeadDispatchLedgerResponse,
  type ReOpportunityDetail,
  type ReProjectFilingRecord,
  type ReOpportunitySummary
} from "../api/real-estate";
import { workPageRows, type WorkplaceRow } from "../api/real-estate-operations";
import { DEFAULT_PROJECT_CITY } from "../../../../shared/real-estate/map-location";

export interface ReOpportunitiesPagedCache {
  items: ReOpportunitySummary[];
  total?: number;
  allCount?: number;
  companyCount?: number;
  selfCount?: number;
  overdueCount?: number;
}

export interface ReFilingsPagedCache {
  items: ReProjectFilingRecord[];
  total: number;
  totalAll?: number;
  activeCount?: number;
  expiringCount?: number;
  expiredCount?: number;
  visitedCount?: number;
}

export interface ReQueuePageCache {
  rows: WorkplaceRow[];
  total?: number;
  hasMore?: boolean;
}

export const RE_QUERY_KEYS = {
  opportunitiesDefault: () => ["re", "opportunities", "default"] as const,
  opportunityDetail: (id: number) => ["re", "opportunity-detail", id] as const,
  projectsList: () => ["re", "projects", "list"] as const,
  projectCities: () => ["re", "projects", "cities"] as const,
  cityProjects: (city: string) => ["re", "projects", "city", city] as const,
  filingsDefault: () => ["re", "filings", "default"] as const,
  dispatchLedger: () => ["re", "dispatch", "ledger"] as const,
  queue: (handle: string) => ["re", "queue", handle] as const
};

const QUEUE_PREFETCH_HANDLES = new Set([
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

function prefetchOne(qc: QueryClient, key: readonly unknown[], fn: () => Promise<unknown>): Promise<void> {
  return qc
    .prefetchQuery({
      queryKey: key,
      queryFn: fn,
      staleTime: 3 * 60_000
    })
    .catch(() => undefined);
}

export type ReCacheScope =
  | "all"
  | "opportunities"
  | "projects"
  | "filings"
  | "dispatch"
  | "queues"
  | { opportunityDetail: number }
  | { queue: string }
  | { cityProjects: string };

export function invalidateReDomain(qc: QueryClient, scopes: ReCacheScope[] = ["all"]): Promise<void> {
  const tasks: Array<Promise<void>> = [];
  for (const scope of scopes) {
    if (scope === "all") {
      tasks.push(qc.invalidateQueries({ queryKey: ["re"] }));
    } else if (scope === "opportunities") {
      tasks.push(qc.invalidateQueries({ queryKey: RE_QUERY_KEYS.opportunitiesDefault() }));
    } else if (scope === "projects") {
      tasks.push(
        qc.invalidateQueries({ queryKey: RE_QUERY_KEYS.projectsList() }),
        qc.invalidateQueries({ queryKey: RE_QUERY_KEYS.projectCities() }),
        qc.invalidateQueries({ queryKey: ["re", "projects", "city"] })
      );
    } else if (scope === "filings") {
      tasks.push(qc.invalidateQueries({ queryKey: RE_QUERY_KEYS.filingsDefault() }));
    } else if (scope === "dispatch") {
      tasks.push(qc.invalidateQueries({ queryKey: RE_QUERY_KEYS.dispatchLedger() }));
    } else if (scope === "queues") {
      tasks.push(qc.invalidateQueries({ queryKey: ["re", "queue"] }));
    } else if ("opportunityDetail" in scope) {
      tasks.push(qc.invalidateQueries({ queryKey: RE_QUERY_KEYS.opportunityDetail(scope.opportunityDetail) }));
    } else if ("queue" in scope) {
      tasks.push(qc.invalidateQueries({ queryKey: RE_QUERY_KEYS.queue(scope.queue) }));
    } else if ("cityProjects" in scope) {
      tasks.push(qc.invalidateQueries({ queryKey: RE_QUERY_KEYS.cityProjects(scope.cityProjects) }));
    }
  }
  return Promise.all(tasks).then(() => undefined);
}

export function prefetchOpportunityDetail(qc: QueryClient, id: number): Promise<void> {
  if (!id || id <= 0) return Promise.resolve();
  return prefetchOne(qc, RE_QUERY_KEYS.opportunityDetail(id), () => getReOpportunityDetail(id));
}

export async function prefetchRealEstateRoute(rawPath: string, qc: QueryClient): Promise<void> {
  const clean = (rawPath || "").split("?")[0].replace(/\/+$/, "");
  if (!clean.startsWith("/apps/real_estate")) return;
  const rel = clean.replace(/^\/apps\/real_estate\/?/, "");
  const segments = rel.split("/").filter(Boolean);
  const handle = segments.length >= 2 ? `${segments[0]}/${segments[1]}` : rel;

  const tasks: Array<Promise<void>> = [];

  if (handle === "customers/opportunities" || handle === "customers/pool" || handle === "customers") {
    tasks.push(
      prefetchOne(qc, RE_QUERY_KEYS.opportunitiesDefault(), () =>
        listReOpportunitiesPaged({ resourceType: "ALL", page: 1, size: 20 })
      )
    );
  } else if (handle === "projects/list" || handle === "projects" || handle.startsWith("projects/")) {
    tasks.push(
      prefetchOne(qc, RE_QUERY_KEYS.projectCities(), () => listReProjectCities()),
      prefetchOne(qc, RE_QUERY_KEYS.cityProjects(DEFAULT_PROJECT_CITY), () =>
        listReCityProjects(DEFAULT_PROJECT_CITY)
      ),
      prefetchOne(qc, RE_QUERY_KEYS.projectsList(), () => listReProjects(false, { size: 100 }))
    );
  } else if (handle === "onsite/filings") {
    tasks.push(
      prefetchOne(qc, RE_QUERY_KEYS.filingsDefault(), () =>
        listAllReFilingsPaged({ status: "ALL", page: 1, size: 20 })
      )
    );
  } else if (handle === "customers/dispatch") {
    tasks.push(
      prefetchOne(qc, RE_QUERY_KEYS.dispatchLedger(), () => getReLeadDispatchLedger())
    );
  } else if (QUEUE_PREFETCH_HANDLES.has(handle)) {
    tasks.push(
      prefetchOne(qc, RE_QUERY_KEYS.queue(handle), () => workPageRows(handle, { pageNo: 1, size: 20 }))
    );
  }

  if (tasks.length > 0) {
    await Promise.all(tasks);
  }
}

export type { ReLeadDispatchLedgerResponse, ReOpportunityDetail };
