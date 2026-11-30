import catalog from "../../../server/saas-basics-module-real-estate/src/main/resources/real-estate-navigation.json";
import type { LocationQuery, RouteLocationRaw } from "vue-router";

export const estateDomains = catalog.domains;

export function getEstatePage(domain: string, page: string) {
  return estateDomains.find((item) => item.key === domain)?.pages.find((item) => item.key === page);
}

export function redirectLegacyProjectMap(path: string, query: LocationQuery, hash: string): RouteLocationRaw | undefined {
  const match = /^\/apps\/real_estate\/projects\/map(?:\/([^/]+))?\/?$/.exec(path);
  if (!match) return;
  const next = { ...query };
  const candidates = match[1] ? [match[1]] : [query.pin, query.projectId, query.recordId];
  const id = candidates.find(
    (value): value is string => typeof value === "string" && /^[1-9]\d{0,18}$/.test(value)
      && (value.length < 19 || value <= "9223372036854775807")
  );
  delete next.recordId;
  delete next.projectId;
  delete next.pin;
  if (id) {
    next.pin = id;
    next.mapTab = "nearby";
  }
  return { path: "/apps/real_estate/projects/list", query: next, hash, replace: true };
}

/** Old bookmarks retain their query and resolve to the first page the current person is allowed to use. */
export const estateLegacyTargets: Readonly<Record<string, readonly string[]>> = {
  workbench: ["work/today"],
  opportunities: ["customers/families"],
  projects: ["projects/list"],
  match: ["matching/recommendations"],
  trade: ["contracts/orders", "onsite/filings"],
  opening: ["onsite/registrations", "contracts/claims"],
  finance: ["funds/receipts", "funds/invoices", "commissions/payments", "commissions/mine"],
  after_sales: ["aftersales/handover"],
  group: ["team/roster", "aftersales/handover", "analytics/group", "settings/access"]
};
