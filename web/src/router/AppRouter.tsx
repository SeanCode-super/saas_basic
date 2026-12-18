import { lazy, useEffect, useMemo, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import NProgress from "nprogress";
import { toast } from "sonner";
import { pluginRegistry } from "@saas-basics/plugin-sdk";
import { buildPortalLoginQuery } from "@saas-basics/core-sdk";
import { Skeleton } from "@saas-basics/ui";
import { ConsoleLayout } from "@/layouts/ConsoleLayout";
import { useAuthStore } from "@/stores/auth";
import { useMenuStore } from "@/stores/menu";
import { resolveMenuViewComponent } from "./routeResolver";

const LoginView = lazy(() => import("@/views/auth/LoginView"));
const DashboardView = lazy(() => import("@/views/dashboard/DashboardView"));
const ProfileView = lazy(() => import("@/views/profile/ProfileView"));
const NotFoundView = lazy(() => import("@/views/error/NotFoundView"));
const KnowledgeBaseView = lazy(() => import("@/views/ai/KnowledgeBaseView"));
const AiModelConfigView = lazy(() => import("@/views/system/AiModelConfigView"));
const AgentStudioView = lazy(() => import("@/views/ai/AgentStudioView"));
const AiDataCopilotView = lazy(() => import("@/views/ai/AiDataCopilotView"));
const FinetuneStudioView = lazy(() => import("@/views/ai/FinetuneStudioView"));
const OrganizationView = lazy(() => import("@/views/organization/OrganizationView"));
const IamView = lazy(() => import("@/views/iam/IamView"));
const TenantView = lazy(() => import("@/views/tenant/TenantView"));
const WorkflowView = lazy(() => import("@/views/workflow/WorkflowView"));
const SystemView = lazy(() => import("@/views/system/SystemView"));
const FileCenterView = lazy(() => import("@/views/file/FileCenterView"));
const DownloadCenterView = lazy(() => import("@/views/export/DownloadCenterView"));
const AuditView = lazy(() => import("@/views/audit/AuditView"));
const ServerMonitorView = lazy(() => import("@/views/monitor/ServerMonitorView"));
const SchedulerView = lazy(() => import("@/views/scheduler/SchedulerView"));
const IntegrationView = lazy(() => import("@/views/integration/IntegrationView"));
const CodegenView = lazy(() => import("@/views/codegen/CodegenView"));
const AppServiceView = lazy(() => import("@/views/devops/AppServiceView"));
const CrmView = lazy(() => import("@/views/crm/CrmView"));
const ErpView = lazy(() => import("@/views/erp/ErpView"));
const DynamicDataView = lazy(() => import("@/views/dynamic/DynamicDataView"));
const PrintCenterView = lazy(() => import("@/views/report/PrintCenterView"));
const IndustryDirectory = lazy(() => import("@/views/industry/IndustryDirectory"));
const IndustryApplication = lazy(() => import("@/views/industry/IndustryApplication"));
const RegisterIndustry = lazy(() => import("@/views/industry/RegisterIndustry"));
const DataScreenView = lazy(() => import("@/views/screen/DataScreenView"));

NProgress.configure({ showSpinner: false });

function AuthShellGate({ children }: { children: ReactNode }) {
  const location = useLocation();
  const { token, bootstrapped, bootstrap, isPlatformTenant } = useAuthStore();
  const { bootstrapped: menusBootstrapped, bootstrap: bootstrapMenus } = useMenuStore();

  useEffect(() => {
    NProgress.start();
    const timer = window.setTimeout(() => NProgress.done(), 180);
    return () => {
      window.clearTimeout(timer);
      NProgress.done();
    };
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!bootstrapped) {
      void bootstrap();
    }
  }, [bootstrapped, bootstrap]);

  useEffect(() => {
    if (bootstrapped && token && !menusBootstrapped) {
      void bootstrapMenus();
    }
  }, [bootstrapped, token, menusBootstrapped, bootstrapMenus]);

  if (!bootstrapped || (token && !menusBootstrapped)) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-canvas">
        <div className="flex w-64 flex-col items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand text-sm font-bold text-brand-fg">
            天
          </div>
          <Skeleton className="h-2.5 w-40" />
        </div>
      </div>
    );
  }

  if (!token) {
    const query = buildPortalLoginQuery(`${location.pathname}${location.search}`, {});
    const qs = new URLSearchParams(
      Object.entries(query).filter(([, v]) => Boolean(v)) as Array<[string, string]>
    ).toString();
    return <Navigate to={qs ? `/login?${qs}` : "/login"} replace />;
  }

  if (!isPlatformTenant() && (location.pathname === "/tenant" || location.pathname.startsWith("/tenant/"))) {
    toast.warning("当前企业空间无权访问平台运营中心");
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

export function AppRouter() {
  const token = useAuthStore((s) => s.token);
  const enabledMenus = useMenuStore((s) => s.enabledMenus);

  const pluginRoutes = useMemo(() => pluginRegistry.getRoutes(), []);

  const dynamicRoutes = useMemo(() => {
    const seen = new Set<string>(["/dashboard", "/profile", "/ai/knowledge"]);
    const records: Array<{ path: string; Component: ReturnType<typeof resolveMenuViewComponent> }> = [];
    for (const m of enabledMenus) {
      if (!m.routePath || !m.componentPath) continue;
      const cleanPath = m.routePath.split("?")[0].replace(/\/+$/, "");
      if (!cleanPath || seen.has(cleanPath)) continue;
      // Plugin-owned namespaces use parameterized plugin routes (e.g. /apps/real_estate/:domain/:page)
      if (cleanPath === "/apps/real_estate" || cleanPath.startsWith("/apps/real_estate/")) continue;
      const Comp = resolveMenuViewComponent(m.componentPath);
      if (!Comp) continue;
      seen.add(cleanPath);
      records.push({ path: cleanPath.replace(/^\/+/, ""), Component: Comp });
    }
    return records;
  }, [enabledMenus]);

  return (
    <Routes>
      <Route path="/login" element={token ? <Navigate to="/dashboard" replace /> : <LoginView />} />
      <Route
        path="/screen"
        element={
          <AuthShellGate>
            <DataScreenView />
          </AuthShellGate>
        }
      />

      {/* Public / Blank-layout plugin routes */}
      {pluginRoutes
        .filter((r) => r.layout === "blank")
        .map((r) => {
          const Comp = r.component;
          return <Route key={r.path} path={r.path} element={<Comp />} />;
        })}

      <Route
        path="/"
        element={
          <AuthShellGate>
            <ConsoleLayout />
          </AuthShellGate>
        }
      >
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<DashboardView />} />
        <Route path="profile" element={<ProfileView />} />
        <Route path="organization" element={<OrganizationView />} />
        <Route path="organization/*" element={<OrganizationView />} />
        <Route path="iam" element={<IamView />} />
        <Route path="iam/*" element={<IamView />} />
        <Route path="tenant" element={<TenantView />} />
        <Route path="tenant/*" element={<TenantView />} />
        <Route path="workflow" element={<WorkflowView />} />
        <Route path="workflow/*" element={<WorkflowView />} />
        <Route path="ai/knowledge" element={<KnowledgeBaseView />} />
        <Route path="knowledge-base" element={<Navigate to="/ai/knowledge" replace />} />
        <Route path="ai/models" element={<AiModelConfigView />} />
        <Route path="ai-models" element={<Navigate to="/ai/models" replace />} />
        <Route path="system/ai-models" element={<AiModelConfigView />} />
        <Route path="ai/agents" element={<AgentStudioView />} />
        <Route path="agent-studio" element={<Navigate to="/ai/agents" replace />} />
        <Route path="ai/data-copilot" element={<AiDataCopilotView />} />
        <Route path="ai-copilot" element={<Navigate to="/ai/data-copilot" replace />} />
        <Route path="ai/finetune" element={<FinetuneStudioView />} />
        <Route path="finetune-studio" element={<Navigate to="/ai/finetune" replace />} />
        <Route path="system" element={<SystemView />} />
        <Route path="file" element={<FileCenterView />} />
        <Route path="file/download-center" element={<DownloadCenterView />} />
        <Route path="export" element={<DownloadCenterView />} />
        <Route path="audit" element={<AuditView />} />
        <Route path="audit/trail" element={<AuditView initialTab="trail" />} />
        <Route path="monitor" element={<ServerMonitorView />} />
        <Route path="server-monitor" element={<ServerMonitorView />} />
        <Route path="scheduler" element={<SchedulerView />} />
        <Route path="integration" element={<IntegrationView />} />
        <Route path="integration/pay" element={<IntegrationView initialTab="pay" />} />
        <Route path="integration/message" element={<IntegrationView initialTab="message" />} />
        <Route path="integration/callbacks" element={<IntegrationView initialTab="callback" />} />
        <Route path="codegen" element={<CodegenView />} />
        <Route path="codegen/ai-builder" element={<CodegenView initialTab="ai-builder" />} />
        <Route path="devops" element={<AppServiceView />} />
        <Route path="crm" element={<CrmView />} />
        <Route path="crm/*" element={<CrmView />} />
        <Route path="erp" element={<ErpView />} />
        <Route path="erp/*" element={<ErpView />} />
        <Route path="dynamic/:modelCode" element={<DynamicDataView />} />
        <Route path="print" element={<PrintCenterView />} />
        <Route path="report/print" element={<PrintCenterView />} />
        <Route path="print-center" element={<PrintCenterView />} />
        <Route path="industry" element={<IndustryDirectory />} />
        <Route path="industry/register" element={<RegisterIndustry />} />
        <Route path="industry/:appCode" element={<IndustryApplication />} />

        {/* Console-layout plugin routes (matched before DB dynamic fallbacks) */}
        {pluginRoutes
          .filter((r) => r.layout !== "blank")
          .map((r) => {
            const Comp = r.component;
            return <Route key={r.path} path={r.path.replace(/^\/+/, "")} element={<Comp />} />;
          })}

        {/* Dynamic DB-driven menu routes */}
        {dynamicRoutes.map(({ path, Component }) =>
          Component ? (
            <Route key={path} path={path} element={<Component />} />
          ) : null
        )}
        {dynamicRoutes.map(({ path, Component }) =>
          Component && !path.includes(":") && !path.includes("*") ? (
            <Route key={`${path}/*`} path={`${path}/*`} element={<Component />} />
          ) : null
        )}

        <Route path="*" element={<NotFoundView />} />
      </Route>

      <Route path="*" element={<NotFoundView />} />
    </Routes>
  );
}
