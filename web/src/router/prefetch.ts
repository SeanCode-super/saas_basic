import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import { queryKeys } from "@saas-basics/core-sdk";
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
import { fetchSchedulerAlarms, fetchSchedulerJobs, fetchSchedulerLogs } from "@saas-basics/core-sdk/api/scheduler";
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

const prefetchedChunks = new Set<string>();
const prefetchedDataAt = new Map<string, number>();
const DATA_PREFETCH_COOLDOWN_MS = 60_000;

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

function prefetchChunk(key: ViewKey) {
  if (prefetchedChunks.has(key)) return;
  prefetchedChunks.add(key);
  void VIEW_IMPORTERS[key]().catch(() => {
    prefetchedChunks.delete(key);
  });
}

function prefetchQuiet(key: readonly unknown[], fn: () => Promise<unknown>) {
  void queryClient
    .prefetchQuery({
      queryKey: key,
      queryFn: fn,
      staleTime: 3 * 60_000
    })
    .catch(() => {
      // ignore prefetch errors silently
    });
}

function prefetchRouteData(cleanPath: string) {
  const now = Date.now();
  const last = prefetchedDataAt.get(cleanPath) ?? 0;
  if (now - last < DATA_PREFETCH_COOLDOWN_MS) return;
  prefetchedDataAt.set(cleanPath, now);

  if (cleanPath === "/organization" || cleanPath.startsWith("/organization/")) {
    prefetchQuiet(queryKeys.organization.tree(), fetchIamDepartments);
    prefetchQuiet(queryKeys.organization.employees(), fetchIamEmployees);
    prefetchQuiet(queryKeys.organization.positions(), fetchIamPositions);
    prefetchQuiet(queryKeys.iam.users(), fetchIamUsers);
    prefetchQuiet(queryKeys.iam.roles(), fetchIamRoles);
    prefetchQuiet(["organization", "entities", {}], () => fetchOrganizations(1, 200));
    prefetchQuiet(["organization", "org-units"], () => fetchOrgUnits());
    return;
  }

  if (cleanPath === "/iam" || cleanPath.startsWith("/iam/")) {
    if (cleanPath.includes("/role")) {
      prefetchQuiet(iamQueryKeys.roles(), fetchIamRoles);
      prefetchQuiet(iamQueryKeys.menus(), () => fetchIamMenus());
      prefetchQuiet(iamQueryKeys.apiResources(), fetchIamApiResources);
      prefetchQuiet(iamQueryKeys.dataPermissionRules(), fetchIamDataPermissionRules);
    } else if (cleanPath.includes("/menu")) {
      prefetchQuiet(iamQueryKeys.menus(), () => fetchIamMenus());
    } else if (cleanPath.includes("/permission")) {
      prefetchQuiet(iamQueryKeys.apiResources(), fetchIamApiResources);
    } else {
      prefetchQuiet(iamQueryKeys.users(), fetchIamUsers);
      prefetchQuiet(iamQueryKeys.employees(), fetchIamEmployees);
      prefetchQuiet(iamQueryKeys.roles(), fetchIamRoles);
    }
    return;
  }

  if (cleanPath === "/tenant" || cleanPath.startsWith("/tenant/")) {
    prefetchQuiet(queryKeys.tenants.list(), fetchTenantPage);
    prefetchQuiet(queryKeys.tenants.packages(), fetchTenantPackages);
    prefetchQuiet(["tenants", "metering"], fetchTenantMeteringSummary);
    return;
  }

  if (cleanPath === "/workflow" || cleanPath.startsWith("/workflow/")) {
    prefetchQuiet(["workflow", "health"], checkWorkflowHealth);
    prefetchQuiet(queryKeys.workflow.tasks({ scope: "pending" }), fetchMyPendingTasks);
    prefetchQuiet(queryKeys.workflow.definitions({}), () => fetchWorkflowDefinitions());
    prefetchQuiet(queryKeys.workflow.instances({ status: "ALL", onlyMine: false }), () =>
      fetchWorkflowInstances({})
    );
    return;
  }

  if (cleanPath === "/crm" || cleanPath.startsWith("/crm/")) {
    prefetchQuiet(["crm", "stats"], async () => (await getCrmStatistics()).data);
    prefetchQuiet(["crm", "customers", 0], async () => (await listCrmCustomers({ isPool: 0 })).data ?? []);
    prefetchQuiet(["crm", "quick-phrases"], async () => (await getCrmQuickPhrases()).data ?? []);
    return;
  }

  if (cleanPath === "/erp" || cleanPath.startsWith("/erp/")) {
    prefetchQuiet(["erp", "inventory"], fetchErpInventory);
    prefetchQuiet(["erp", "products"], fetchErpProducts);
    prefetchQuiet(["erp", "purchase-orders"], fetchErpPurchaseOrders);
    prefetchQuiet(["erp", "suppliers"], () => fetchErpOptions("suppliers"));
    prefetchQuiet(["erp", "warehouses"], () => fetchErpOptions("warehouses"));
    return;
  }

  if (cleanPath === "/audit" || cleanPath.startsWith("/audit/")) {
    prefetchQuiet(["audit", "overview"], fetchAuditOverview);
    prefetchQuiet(["audit", "op-logs"], () => fetchOperationLogs());
    prefetchQuiet(["audit", "login-logs"], () => fetchLoginLogs());
    return;
  }

  if (cleanPath === "/system") {
    prefetchQuiet(["system", "configs"], fetchSystemConfigs);
    prefetchQuiet(["system", "dict-types"], fetchSystemDictTypes);
    prefetchQuiet(["system", "sequences"], fetchSequenceRules);
    prefetchQuiet(["system", "online-sessions"], fetchOnlineSessions);
    return;
  }

  if (cleanPath === "/file") {
    prefetchQuiet(["file", "capability"], fetchFileCapability);
    prefetchQuiet(["file", "storages"], fetchFileStorages);
    prefetchQuiet(["file", "objects"], fetchFileObjects);
    return;
  }

  if (cleanPath === "/file/download-center" || cleanPath === "/export") {
    prefetchQuiet(["export", "stats"], fetchExportStats);
    prefetchQuiet(["export", "datasets"], fetchExportDatasets);
    prefetchQuiet(["export", "tasks"], fetchExportTasks);
    return;
  }

  if (cleanPath === "/scheduler") {
    prefetchQuiet(["scheduler", "jobs"], fetchSchedulerJobs);
    prefetchQuiet(["scheduler", "logs"], fetchSchedulerLogs);
    prefetchQuiet(["scheduler", "alarms"], fetchSchedulerAlarms);
    return;
  }

  if (cleanPath === "/monitor" || cleanPath === "/server-monitor") {
    prefetchQuiet(["monitor", "server"], fetchServerMonitor);
    return;
  }

  if (cleanPath === "/integration" || cleanPath.startsWith("/integration/")) {
    prefetchQuiet(["integration", "datasources"], fetchDatasources);
    prefetchQuiet(["integration", "wh-subs"], fetchWebhookSubscriptions);
    return;
  }

  if (cleanPath === "/ai/knowledge" || cleanPath === "/knowledge-base") {
    prefetchQuiet(queryKeys.ai.knowledgeBases(), fetchKnowledgeBases);
  }
}

/**
 * Prefetches both the lazy JS chunk and the primary TanStack Query data for a route.
 * Called on sidebar/tab/popover hover & focus so clicking renders populated UI on frame 1.
 */
export function prefetchRoute(rawPath?: string | null) {
  if (!rawPath) return;
  const cleanPath = rawPath.split("?")[0].replace(/\/+$/, "") || "/";
  const key = matchViewKey(cleanPath);
  if (key) {
    prefetchChunk(key);
  }
  prefetchRouteData(cleanPath);
}

let warmedCore = false;

/**
 * Gently warms the most frequently visited lazy JS chunks during browser idle time
 * after the console shell finishes rendering.
 */
export function warmCoreRouteChunks() {
  if (warmedCore || typeof window === "undefined") return;
  warmedCore = true;
  const run = () => {
    const coreKeys: ViewKey[] = ["dashboard", "organization", "iam", "crm", "workflow", "tenant"];
    for (const k of coreKeys) {
      prefetchChunk(k);
    }
  };
  const idleWin = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof idleWin.requestIdleCallback === "function") {
    idleWin.requestIdleCallback(run, { timeout: 1500 });
  } else {
    globalThis.setTimeout(run, 650);
  }
}
