import { currentMobileWorkspace } from "@/services/workspaces";
import { request } from "@/services/request";
import { getCachedData, setCachedData } from "./warm-cache";
import {
  currentReUser,
  estateAccessDenied,
  estateViewScope,
  workspaceNavigation,
  type ReDomain,
  type ReMenu,
  type WorkspaceRole
} from "./re-navigation";
import { fetchCurrentMobileMenus, parseMobileMeta } from "./mobile-menus";
import { canReadPlatformCustomers } from "./crm-navigation";

export type HomeDirectory = {
  groups: ReDomain[];
  roles: WorkspaceRole[];
  active?: WorkspaceRole;
  mobileMenus: ReMenu[];
  integrated: boolean;
};
export type Metric = "visits" | "plans" | "demands" | "projects" | "people";
type Counts = Partial<Record<Metric, number>>;
type Snapshot<T> = { scope: string; at: number; value: T };

const warmFor = 5 * 60_000;

function cached<T>(key: string, scope: string): T | undefined {
  const entry = getCachedData<Snapshot<T> | null>(key, null);
  return entry?.scope === scope && Math.abs(Date.now() - entry.at) < warmFor ? entry.value : undefined;
}

function save<T>(key: string, scope: string, value: T): void {
  setCachedData(key, { scope, at: Date.now(), value });
}

export const cachedHomeDirectory = () => cached<HomeDirectory>("ESTATE_DIRECTORY", estateViewScope());

const directoryRequests = new Map<string, Promise<HomeDirectory>>();

export function loadHomeDirectory(): Promise<HomeDirectory> {
  const scope = estateViewScope();
  const running = directoryRequests.get(scope);
  if (running) return running;
  const next = (async () => {
    const menus = await fetchCurrentMobileMenus();
    if (scope !== estateViewScope()) throw new Error("岗位已变更");
    const estate = (menus || []).some(
      (m) =>
        m.visible &&
        m.status === "ENABLED" &&
        (m.appCode === "real_estate" || parseMobileMeta(m.metaJson).mobileCategory === "estate")
    );
    const [nav, integrated] = estate
      ? await Promise.all([
          workspaceNavigation(menus),
          ["PERSONAL", "TEAM"].includes(currentMobileWorkspace()?.kind || "") ? false : request<boolean>({ url: "/api/crm/estate-integration", silent: true })
        ])
      : ([{ groups: [], roles: [], active: undefined, mobileMenus: menus }, false] as const);
    const value: HomeDirectory = {
      groups: [...nav.groups],
      roles: [...nav.roles],
      active: nav.active,
      mobileMenus: (nav.mobileMenus || menus).filter((m) => m.clientType !== "PC" && !m.routePath?.startsWith("/apps/")),
      integrated
    };
    if (scope !== estateViewScope()) return loadHomeDirectory();
    save("ESTATE_DIRECTORY", scope, value);
    return value;
  })()
    .catch((error) => {
      if (scope === estateViewScope() && estateAccessDenied(error)) setCachedData("ESTATE_DIRECTORY", null);
      throw error;
    })
    .finally(() => directoryRequests.delete(scope));
  directoryRequests.set(scope, next);
  return next;
}

export function metricQuery(paths: string[], crm: boolean, now = new Date()) {
  const date = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")
  ].join("-");
  const keys: Metric[] = [];
  if (paths.includes("visits/schedule")) keys.push("visits");
  if (paths.includes("work/calendar")) keys.push("plans");
  if (paths.includes("customers/pool")) keys.push("demands");
  if (paths.includes("projects/list")) keys.push("projects");
  else if (crm) keys.push("people");
  const view = estateViewScope();
  return { keys, date, view, scope: JSON.stringify([view, date, keys]) };
}

type Query = ReturnType<typeof metricQuery>;
export const cachedMetrics = (query: Query) => cached<Counts>("ESTATE_METRICS", query.scope);

const metricRequests = new Map<string, Promise<{ counts: Counts; failed: boolean }>>();

export function refreshMetrics(query: Query) {
  const running = metricRequests.get(query.scope);
  if (running) return running;
  const counts: Counts = { ...cachedMetrics(query) };
  const confirmed: Counts = {};
  let failed = false;

  async function read(keys: Metric[], fetcher: () => Promise<Counts>) {
    try {
      const result = await fetcher();
      for (const key of keys) {
        if (!Number.isSafeInteger(result[key]) || result[key]! < 0) throw new Error("指标无效");
        counts[key] = confirmed[key] = result[key];
      }
    } catch (error) {
      failed = true;
      if (estateAccessDenied(error)) for (const key of keys) delete counts[key];
    }
  }

  const agenda = query.keys.filter((key) => key === "visits" || key === "plans");
  const jobs: Promise<void>[] = [];
  if (agenda.length) {
    jobs.push(
      read(agenda, () =>
        request<Counts>({ url: "/api/real-estate/home/agenda-counts", params: { date: query.date }, silent: true })
      )
    );
  }
  if (query.keys.includes("demands")) {
    jobs.push(
      read(["demands"], async () => ({
        demands: await request<number>({ url: "/api/real-estate/pools/opportunities/count", silent: true })
      }))
    );
  }
  if (query.keys.includes("projects")) {
    jobs.push(
      read(["projects"], async () => {
        const list = await request<any[]>({ url: "/api/real-estate/projects", params: { size: 50 }, silent: true });
        return { projects: Array.isArray(list) ? list.length : 0 };
      })
    );
  }
  if (query.keys.includes("people")) {
    jobs.push(
      read(["people"], async () => ({
        people: await request<number>({ url: "/api/crm/customers/pool-count", silent: true })
      }))
    );
  }
  const next = Promise.all(jobs)
    .then(() => {
      if (query.view === estateViewScope()) save("ESTATE_METRICS", query.scope, confirmed);
      return { counts, failed };
    })
    .finally(() => metricRequests.delete(query.scope));
  metricRequests.set(query.scope, next);
  return next;
}

export async function prewarmEstateHome() {
  const user = currentReUser();
  const scope = estateViewScope();
  const directory = await loadHomeDirectory();
  if (!directory.groups.length || scope !== estateViewScope()) return;
  const paths = directory.groups.flatMap((g) => g.pages.map((p) => g.key + "/" + p.key));
  const crm =
    Number(user?.tenantId) === 1 ||
    user?.featureFlags?.some(
      (f: string) => f === "*" || f === "crm" || f === "saas.crm" || f.startsWith("saas.crm.")
    );
  await refreshMetrics(metricQuery(paths, Boolean(crm && canReadPlatformCustomers(user))));
}
