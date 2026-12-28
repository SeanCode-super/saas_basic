import { lazy, startTransition, type ComponentType, type LazyExoticComponent } from "react";
import type { NavigateFunction, NavigateOptions } from "react-router-dom";
import { queryKeys } from "@saas-basics/core-sdk";
import { pluginRegistry } from "@saas-basics/plugin-sdk";
import { fetchOnlineSessions } from "@saas-basics/core-sdk/api/auth";
import { fetchAuditOverview, fetchOperationLogs, fetchLoginLogs } from "@saas-basics/core-sdk/api/audit";
import { listCrmCustomers, getCrmStatistics, getCrmQuickPhrases } from "@saas-basics/core-sdk/api/crm";
import { fetchErpInventory, fetchErpOptions, fetchErpProducts, fetchErpPurchaseOrders } from "@saas-basics/core-sdk/api/erp";
import { fetchExportDatasets, fetchExportStats, fetchExportTasks } from "@saas-basics/core-sdk/api/export";
import { fetchFileCapability, fetchFileObjects, fetchFileStorages } from "@saas-basics/core-sdk/api/file";
import {
  fetchIamApiResources,
  fetchIamDataPermissionRules,
  fetchIamDepartments,
  fetchIamEmployees,
  fetchIamMenus,
  fetchIamPositions,
  fetchIamRoles,
  fetchIamUsers
} from "@saas-basics/core-sdk/api/iam";
import { fetchOrganizations, fetchOrgUnits } from "@saas-basics/core-sdk/api/organization";
import { fetchDatasources, fetchWebhookSubscriptions } from "@saas-basics/core-sdk/api/integration";
import { fetchKnowledgeBases } from "@saas-basics/core-sdk/api/ai";
import { fetchServerMonitor } from "@saas-basics/core-sdk/api/server-monitor";
import { fetchSchedulerAlarms, fetchSchedulerJobs } from "@saas-basics/core-sdk/api/scheduler";
import {
  fetchSequenceRules,
  fetchSystemConfigs,
  fetchSystemDictTypes
} from "@saas-basics/core-sdk/api/system";
import { fetchTenantPage, fetchTenantPackages, fetchTenantMeteringSummary } from "@saas-basics/core-sdk/api/tenant";
import {
  checkWorkflowHealth,
  fetchMyPendingTasks,
  fetchWorkflowDefinitions,
  fetchWorkflowInstances
} from "@saas-basics/core-sdk/api/workflow";
import { queryClient } from "@/app/queryClient";
import { useMenuStore } from "@/stores/menu";
import { useTenantStore } from "@/stores/tenant";
import { allowedWorkspacePath } from "./workspaceAccess";
import { iamQueryKeys } from "@/views/iam/iamMeta";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyComponent = ComponentType<any>;
type ViewImporter = () => Promise<{ default: AnyComponent }>;

export const VIEW_IMPORTERS = {
  login: () => import("@/views/auth/LoginView"),
  dashboard: () => import("@/views/dashboard/DashboardView"),
  profile: () => import("@/views/profile/ProfileView"),
  notFound: () => import("@/views/error/NotFoundView"),
  knowledgeBase: () => import("@/views/ai/KnowledgeBaseView"),
  aiModels: () => import("@/views/system/AiModelConfigView"),
  agentStudio: () => import("@/views/ai/AgentStudioView"),
  aiDataCopilot: () => import("@/views/ai/AiDataCopilotView"),
  finetuneStudio: () => import("@/views/ai/FinetuneStudioView"),
  organization: () => import("@/views/organization/OrganizationView"),
  iam: () => import("@/views/iam/IamView"),
  tenant: () => import("@/views/tenant/TenantView"),
  workflow: () => import("@/views/workflow/WorkflowView"),
  system: () => import("@/views/system/SystemView"),
  file: () => import("@/views/file/FileCenterView"),
  downloadCenter: () => import("@/views/export/DownloadCenterView"),
  audit: () => import("@/views/audit/AuditView"),
  monitor: () => import("@/views/monitor/ServerMonitorView"),
  scheduler: () => import("@/views/scheduler/SchedulerView"),
  integration: () => import("@/views/integration/IntegrationView"),
  codegen: () => import("@/views/codegen/CodegenView"),
  devops: () => import("@/views/devops/AppServiceView"),
  crm: () => import("@/views/crm/CrmView"),
  erp: () => import("@/views/erp/ErpView"),
  dynamicData: () => import("@/views/dynamic/DynamicDataView"),
  printCenter: () => import("@/views/report/PrintCenterView"),
  industryDirectory: () => import("@/views/industry/IndustryDirectory"),
  industryApplication: () => import("@/views/industry/IndustryApplication"),
  registerIndustry: () => import("@/views/industry/RegisterIndustry"),
  dataScreen: () => import("@/views/screen/DataScreenView")
} as const satisfies Record<string, ViewImporter>;

export type ViewKey = keyof typeof VIEW_IMPORTERS;

export const LAZY_VIEWS: { [K in ViewKey]: LazyExoticComponent<AnyComponent> } = {
  login: lazy(VIEW_IMPORTERS.login),
  dashboard: lazy(VIEW_IMPORTERS.dashboard),
  profile: lazy(VIEW_IMPORTERS.profile),
  notFound: lazy(VIEW_IMPORTERS.notFound),
  knowledgeBase: lazy(VIEW_IMPORTERS.knowledgeBase),
  aiModels: lazy(VIEW_IMPORTERS.aiModels),
  agentStudio: lazy(VIEW_IMPORTERS.agentStudio),
  aiDataCopilot: lazy(VIEW_IMPORTERS.aiDataCopilot),
  finetuneStudio: lazy(VIEW_IMPORTERS.finetuneStudio),
  organization: lazy(VIEW_IMPORTERS.organization),
  iam: lazy(VIEW_IMPORTERS.iam),
  tenant: lazy(VIEW_IMPORTERS.tenant),
  workflow: lazy(VIEW_IMPORTERS.workflow),
  system: lazy(VIEW_IMPORTERS.system),
  file: lazy(VIEW_IMPORTERS.file),
  downloadCenter: lazy(VIEW_IMPORTERS.downloadCenter),
  audit: lazy(VIEW_IMPORTERS.audit),
  monitor: lazy(VIEW_IMPORTERS.monitor),
  scheduler: lazy(VIEW_IMPORTERS.scheduler),
  integration: lazy(VIEW_IMPORTERS.integration),
  codegen: lazy(VIEW_IMPORTERS.codegen),
  devops: lazy(VIEW_IMPORTERS.devops),
  crm: lazy(VIEW_IMPORTERS.crm),
  erp: lazy(VIEW_IMPORTERS.erp),
  dynamicData: lazy(VIEW_IMPORTERS.dynamicData),
  printCenter: lazy(VIEW_IMPORTERS.printCenter),
  industryDirectory: lazy(VIEW_IMPORTERS.industryDirectory),
  industryApplication: lazy(VIEW_IMPORTERS.industryApplication),
  registerIndustry: lazy(VIEW_IMPORTERS.registerIndustry),
  dataScreen: lazy(VIEW_IMPORTERS.dataScreen)
};

const chunkPromises = new Map<ViewKey, Promise<void>>();
const inflightData = new Map<string, Promise<void>>();
const prefetchedDataAt = new Map<string, number>();
const DATA_PREFETCH_COOLDOWN_MS = 45_000;

function matchViewKey(cleanPath: string): ViewKey | null {
  if (cleanPath === "/" || cleanPath === "/dashboard") return "dashboard";
  if (cleanPath === "/profile") return "profile";
  if (cleanPath === "/organization" || cleanPath.startsWith("/organization/")) return "organization";
  if (cleanPath === "/iam" || cleanPath.startsWith("/iam/")) return "iam";
  if (cleanPath === "/tenant" || cleanPath.startsWith("/tenant/")) return "tenant";
  if (cleanPath === "/workflow" || cleanPath.startsWith("/workflow/")) return "workflow";
  if (cleanPath === "/crm" || cleanPath.startsWith("/crm/")) return "crm";
  if (cleanPath === "/erp" || cleanPath.startsWith("/erp/")) return "erp";
  if (cleanPath === "/system") return "system";
  if (cleanPath === "/system/ai-models" || cleanPath === "/ai/models" || cleanPath === "/ai-models") return "aiModels";
  if (cleanPath === "/ai/knowledge" || cleanPath === "/knowledge-base") return "knowledgeBase";
  if (cleanPath === "/ai/agents" || cleanPath === "/agent-studio") return "agentStudio";
  if (cleanPath === "/ai/data-copilot" || cleanPath === "/ai-copilot") return "aiDataCopilot";
  if (cleanPath === "/ai/finetune" || cleanPath === "/finetune-studio") return "finetuneStudio";
  if (cleanPath === "/file/download-center" || cleanPath === "/export") return "downloadCenter";
  if (cleanPath === "/file" || cleanPath.startsWith("/file/")) return "file";
  if (cleanPath === "/audit" || cleanPath.startsWith("/audit/")) return "audit";
  if (cleanPath === "/monitor" || cleanPath === "/server-monitor") return "monitor";
  if (cleanPath === "/scheduler") return "scheduler";
  if (cleanPath === "/integration" || cleanPath.startsWith("/integration/")) return "integration";
  if (cleanPath === "/codegen" || cleanPath.startsWith("/codegen/")) return "codegen";
  if (cleanPath === "/devops") return "devops";
  if (cleanPath.startsWith("/dynamic/")) return "dynamicData";
  if (cleanPath === "/print" || cleanPath === "/report/print" || cleanPath === "/print-center") return "printCenter";
  if (cleanPath === "/industry") return "industryDirectory";
  if (cleanPath === "/industry/register") return "registerIndustry";
  if (cleanPath.startsWith("/industry/")) return "industryApplication";
  return null;
}

function prefetchChunk(key: ViewKey): Promise<void> {
  const existing = chunkPromises.get(key);
  if (existing) return existing;
  const p = VIEW_IMPORTERS[key]()
    .then(() => undefined)
    .catch(() => {
      chunkPromises.delete(key);
    });
  chunkPromises.set(key, p);
  return p;
}

function prefetchQuiet(key: readonly unknown[], fn: () => Promise<unknown>): Promise<void> {
  return queryClient
    .prefetchQuery({
      queryKey: key,
      queryFn: fn,
      staleTime: 3 * 60_000
    })
    .catch(() => undefined);
}

function prefetchRouteData(cleanPath: string): Promise<void> {
  const inflight = inflightData.get(cleanPath);
  if (inflight) return inflight;

  const now = Date.now();
  const last = prefetchedDataAt.get(cleanPath) ?? 0;
  if (now - last < DATA_PREFETCH_COOLDOWN_MS) {
    return Promise.resolve();
  }
  prefetchedDataAt.set(cleanPath, now);

  const tasks: Array<Promise<void>> = [];

  if (cleanPath === "/organization" || cleanPath.startsWith("/organization/")) {
    tasks.push(
      prefetchQuiet(queryKeys.organization.tree(), fetchIamDepartments),
      prefetchQuiet(queryKeys.organization.employees(), fetchIamEmployees),
      prefetchQuiet(queryKeys.organization.positions(), fetchIamPositions),
      prefetchQuiet(queryKeys.iam.users(), fetchIamUsers),
      prefetchQuiet(queryKeys.iam.roles(), fetchIamRoles),
      prefetchQuiet(["organization", "entities", {}], () => fetchOrganizations(1, 200)),
      prefetchQuiet(["organization", "org-units"], () => fetchOrgUnits())
    );
  } else if (cleanPath === "/iam" || cleanPath.startsWith("/iam/")) {
    if (cleanPath.includes("/role")) {
      tasks.push(
        prefetchQuiet(iamQueryKeys.roles(), fetchIamRoles),
        prefetchQuiet(iamQueryKeys.menus(), () => fetchIamMenus()),
        prefetchQuiet(iamQueryKeys.apiResources(), fetchIamApiResources),
        prefetchQuiet(iamQueryKeys.dataPermissionRules(), fetchIamDataPermissionRules)
      );
    } else if (cleanPath.includes("/menu")) {
      tasks.push(prefetchQuiet(iamQueryKeys.menus(), () => fetchIamMenus()));
    } else if (cleanPath.includes("/permission")) {
      tasks.push(prefetchQuiet(iamQueryKeys.apiResources(), fetchIamApiResources));
    } else {
      tasks.push(
        prefetchQuiet(iamQueryKeys.users(), fetchIamUsers),
        prefetchQuiet(iamQueryKeys.employees(), fetchIamEmployees),
        prefetchQuiet(iamQueryKeys.roles(), fetchIamRoles)
      );
    }
  } else if (cleanPath === "/tenant" || cleanPath.startsWith("/tenant/")) {
    tasks.push(
      prefetchQuiet(queryKeys.tenants.list(), fetchTenantPage),
      prefetchQuiet(queryKeys.tenants.packages(), fetchTenantPackages),
      prefetchQuiet(["tenants", "metering"], fetchTenantMeteringSummary)
    );
  } else if (cleanPath === "/workflow" || cleanPath.startsWith("/workflow/")) {
    tasks.push(
      prefetchQuiet(["workflow", "health"], checkWorkflowHealth),
      prefetchQuiet(queryKeys.workflow.tasks({ scope: "pending" }), fetchMyPendingTasks),
      prefetchQuiet(queryKeys.workflow.definitions({}), () => fetchWorkflowDefinitions()),
      prefetchQuiet(queryKeys.workflow.instances({ status: "ALL", onlyMine: false }), () =>
        fetchWorkflowInstances({})
      )
    );
  } else if (cleanPath === "/crm" || cleanPath.startsWith("/crm/")) {
    tasks.push(
      prefetchQuiet(["crm", "stats"], async () => (await getCrmStatistics()).data),
      prefetchQuiet(["crm", "customers", 0], async () => (await listCrmCustomers({ isPool: 0 })).data ?? []),
      prefetchQuiet(["crm", "quick-phrases"], async () => (await getCrmQuickPhrases()).data ?? [])
    );
  } else if (cleanPath === "/erp" || cleanPath.startsWith("/erp/")) {
    tasks.push(
      prefetchQuiet(["erp", "inventory"], fetchErpInventory),
      prefetchQuiet(["erp", "products"], fetchErpProducts),
      prefetchQuiet(["erp", "purchase-orders"], fetchErpPurchaseOrders),
      prefetchQuiet(["erp", "suppliers"], () => fetchErpOptions("suppliers")),
      prefetchQuiet(["erp", "warehouses"], () => fetchErpOptions("warehouses"))
    );
  } else if (cleanPath === "/audit" || cleanPath.startsWith("/audit/")) {
    tasks.push(
      prefetchQuiet(["audit", "overview"], fetchAuditOverview),
      prefetchQuiet(["audit", "op-logs"], () => fetchOperationLogs()),
      prefetchQuiet(["audit", "login-logs"], () => fetchLoginLogs())
    );
  } else if (cleanPath === "/system") {
    tasks.push(
      prefetchQuiet(["system", "configs"], fetchSystemConfigs),
      prefetchQuiet(["system", "dict-types"], fetchSystemDictTypes),
      prefetchQuiet(["system", "sequences"], fetchSequenceRules),
      prefetchQuiet(["system", "online-sessions"], fetchOnlineSessions)
    );
  } else if (cleanPath === "/file") {
    tasks.push(
      prefetchQuiet(["file", "capability"], fetchFileCapability),
      prefetchQuiet(["file", "storages"], fetchFileStorages),
      prefetchQuiet(["file", "objects"], fetchFileObjects)
    );
  } else if (cleanPath === "/file/download-center" || cleanPath === "/export") {
    tasks.push(
      prefetchQuiet(["export", "stats"], fetchExportStats),
      prefetchQuiet(["export", "datasets"], fetchExportDatasets),
      prefetchQuiet(["export", "tasks"], fetchExportTasks)
    );
  } else if (cleanPath === "/scheduler" || cleanPath.startsWith("/scheduler/")) {
    tasks.push(
      prefetchQuiet(["scheduler", "jobs"], fetchSchedulerJobs),
      prefetchQuiet(["scheduler", "alarms"], fetchSchedulerAlarms)
    );
  } else if (cleanPath === "/monitor" || cleanPath === "/server-monitor") {
    tasks.push(prefetchQuiet(["monitor", "server"], fetchServerMonitor));
  } else if (cleanPath === "/integration" || cleanPath.startsWith("/integration/")) {
    tasks.push(
      prefetchQuiet(["integration", "datasources"], fetchDatasources),
      prefetchQuiet(["integration", "wh-subs"], fetchWebhookSubscriptions)
    );
  } else if (cleanPath === "/ai/knowledge" || cleanPath === "/knowledge-base") {
    tasks.push(prefetchQuiet(queryKeys.ai.knowledgeBases(), fetchKnowledgeBases));
  } else if (cleanPath.startsWith("/apps/")) {
    tasks.push(pluginRegistry.prefetchRoute(cleanPath, queryClient));
  }

  if (tasks.length === 0) return Promise.resolve();

  const combined = Promise.all(tasks)
    .then(() => undefined)
    .finally(() => {
      inflightData.delete(cleanPath);
    });
  inflightData.set(cleanPath, combined);
  return combined;
}

/**
 * Prefetches both the lazy JS chunk and the primary TanStack Query data for a route.
 * Called on hover, focus, and pointerdown so clicking renders populated UI on frame 1.
 */
export function prefetchRoute(rawPath?: string | null): Promise<void> {
  if (!rawPath) return Promise.resolve();
  const cleanPath = rawPath.split("?")[0].replace(/\/+$/, "") || "/";
  if (!allowedWorkspacePath(useTenantStore.getState().current, useMenuStore.getState().enabledMenus, cleanPath)) return Promise.resolve();
  const key = matchViewKey(cleanPath);
  const tasks: Array<Promise<void>> = [];
  if (key) {
    tasks.push(prefetchChunk(key));
  }
  tasks.push(prefetchRouteData(cleanPath));
  return Promise.all(tasks).then(() => undefined);
}

let activeNavSeq = 0;

/**
 * Atomic route navigation gate (Linear/Stripe pattern):
 * Preloads the target JS chunk + primary data and waits up to `maxGateMs` (default 170ms)
 * before switching screens, so fast loads appear 100% populated in a single atomic frame
 * instead of flashing an empty shell + 0 KPIs + popping rows.
 */
export async function navigateSmooth(
  navigate: NavigateFunction,
  rawPath: string,
  options?: NavigateOptions & { maxGateMs?: number }
): Promise<void> {
  const seq = ++activeNavSeq;
  const maxGateMs = options?.maxGateMs ?? 170;
  const targetClean = rawPath.split("?")[0].replace(/\/+$/, "") || "/";
  const currentClean =
    typeof window !== "undefined" ? window.location.pathname.replace(/\/+$/, "") || "/" : "";

  if (targetClean !== currentClean) {
    try {
      await Promise.race([
        prefetchRoute(rawPath),
        new Promise<void>((resolve) => globalThis.setTimeout(resolve, maxGateMs))
      ]);
    } catch {
      // navigate cleanly even if prefetch fails
    }
  }

  if (seq !== activeNavSeq) return;
  const navOpts: NavigateOptions | undefined = options
    ? { replace: options.replace, state: options.state }
    : undefined;
  startTransition(() => {
    navigate(rawPath, navOpts);
  });
}

let warmedCore = false;

/**
 * Gently warms ALL console lazy JS chunks in staggered idle batches + shared lookup data
 * after login so subsequent route switches and modals have 0ms JS compilation/download latency.
 */
export function warmCoreRouteChunks() {
  if (warmedCore || typeof window === "undefined") return;
  warmedCore = true;

  const batches: ViewKey[][] = [
    ["dashboard", "organization", "iam", "crm"],
    ["workflow", "tenant", "erp", "audit"],
    ["system", "file", "downloadCenter", "knowledgeBase"],
    ["aiModels", "agentStudio", "aiDataCopilot", "scheduler"],
    ["monitor", "integration", "codegen", "devops"],
    ["profile", "printCenter", "dynamicData", "finetuneStudio"]
  ];

  const scheduleIdle = (cb: () => void, timeout: number) => {
    const idleWin = window as Window & {
      requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => number;
    };
    if (typeof idleWin.requestIdleCallback === "function") {
      idleWin.requestIdleCallback(cb, { timeout });
    } else {
      globalThis.setTimeout(cb, Math.min(timeout, 400));
    }
  };

  batches.forEach((batch, idx) => {
    globalThis.setTimeout(() => {
      scheduleIdle(() => {
        for (const k of batch) {
          void prefetchChunk(k);
        }
      }, 1200);
    }, 350 + idx * 320);
  });

  // Gently pre-warm shared master lookups used across modals/drawers/popovers
  globalThis.setTimeout(() => {
    scheduleIdle(() => {
      void prefetchQuiet(queryKeys.organization.tree(), fetchIamDepartments);
      void prefetchQuiet(queryKeys.iam.roles(), fetchIamRoles);
      void prefetchQuiet(iamQueryKeys.menus(), () => fetchIamMenus());
      void prefetchQuiet(["export", "datasets"], fetchExportDatasets);
    }, 2000);
  }, 600);
}
