import { useEffect, useLayoutEffect, useMemo, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { toast } from "sonner";
import { pluginRegistry } from "@saas-basics/plugin-sdk";
import { buildPortalLoginQuery } from "@saas-basics/core-sdk";
import { Button, Skeleton } from "@saas-basics/ui";
import { ConsoleLayout } from "@/layouts/ConsoleLayout";
import { useAuthStore } from "@/stores/auth";
import { useMenuStore } from "@/stores/menu";
import { isPilotWorkspace, useTenantStore } from "@/stores/tenant";
import { allowedWorkspacePath, pilotLanding } from "./workspaceAccess";
import { WorkspaceButton } from "@/components/workspaces/WorkspaceButton";
import { LAZY_VIEWS } from "./prefetch";
import { resolveMenuViewComponent } from "./routeResolver";

const LoginView = LAZY_VIEWS.login;
const DashboardView = LAZY_VIEWS.dashboard;
const ProfileView = LAZY_VIEWS.profile;
const NotFoundView = LAZY_VIEWS.notFound;
const KnowledgeBaseView = LAZY_VIEWS.knowledgeBase;
const AiModelConfigView = LAZY_VIEWS.aiModels;
const AgentStudioView = LAZY_VIEWS.agentStudio;
const AiDataCopilotView = LAZY_VIEWS.aiDataCopilot;
const FinetuneStudioView = LAZY_VIEWS.finetuneStudio;
const OrganizationView = LAZY_VIEWS.organization;
const IamView = LAZY_VIEWS.iam;
const TenantView = LAZY_VIEWS.tenant;
const WorkflowView = LAZY_VIEWS.workflow;
const SystemView = LAZY_VIEWS.system;
const FileCenterView = LAZY_VIEWS.file;
const DownloadCenterView = LAZY_VIEWS.downloadCenter;
const AuditView = LAZY_VIEWS.audit;
const ServerMonitorView = LAZY_VIEWS.monitor;
const SchedulerView = LAZY_VIEWS.scheduler;
const IntegrationView = LAZY_VIEWS.integration;
const CodegenView = LAZY_VIEWS.codegen;
const AppServiceView = LAZY_VIEWS.devops;
const CrmView = LAZY_VIEWS.crm;
const ErpView = LAZY_VIEWS.erp;
const DynamicDataView = LAZY_VIEWS.dynamicData;
const PrintCenterView = LAZY_VIEWS.printCenter;
const IndustryDirectory = LAZY_VIEWS.industryDirectory;
const IndustryApplication = LAZY_VIEWS.industryApplication;
const RegisterIndustry = LAZY_VIEWS.registerIndustry;
const DataScreenView = LAZY_VIEWS.dataScreen;

function AuthShellGate({ children }: { children: ReactNode }) {
  const location = useLocation();
  const { token, bootstrapped, bootstrap, bootstrapError, logout, retiring, currentUser } = useAuthStore();
  const { current } = useTenantStore();
  const { bootstrapped: menusBootstrapped, bootstrap: bootstrapMenus, enabledMenus, error } = useMenuStore();

  useEffect(() => {
    if (!retiring && !bootstrapped) void bootstrap();
  }, [bootstrapped, bootstrap, retiring]);

  useEffect(() => {
    if (!retiring && bootstrapped && !bootstrapError && token && !menusBootstrapped) void bootstrapMenus();
  }, [bootstrapped, bootstrapError, token, retiring, menusBootstrapped, bootstrapMenus]);

  const workspaceId = current?.workspacePublicId;
  useEffect(() => {
    if (!token || retiring || !bootstrapped || bootstrapError || !workspaceId || current?.kind === "PLATFORM") return;
    let checking = false;
    const recheck = () => {
      const auth = useAuthStore.getState();
      if (checking || document.hidden || auth.retiring || auth.switching || !navigator.onLine) return;
      checking = true;
      // Authentication failures retire the document in the HTTP bridge. A transient network
      // failure alone does not authorize another workspace or discard unsaved work.
      void auth.refreshWorkspaces().catch(() => undefined).finally(() => { checking = false; });
    };
    const timer = window.setInterval(recheck, 60_000);
    document.addEventListener("visibilitychange", recheck);
    window.addEventListener("online", recheck);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", recheck);
      window.removeEventListener("online", recheck);
    };
  }, [token, retiring, bootstrapped, bootstrapError, workspaceId, current?.kind]);

  // Mark each protected browser history entry with the session which opened it.
  const scope = current && currentUser ? JSON.stringify([
    current.workspacePublicId, currentUser.sessionPublicId || currentUser.sessionId, current.version
  ]) : "";
  const previousScope = window.history.state?.sbWorkspace;
  const foreignEntry = Boolean(scope && previousScope && scope !== previousScope);
  const denied = Boolean(current && menusBootstrapped && !allowedWorkspacePath(current, enabledMenus, location.pathname));
  useLayoutEffect(() => {
    if (scope && !foreignEntry && menusBootstrapped && !denied) {
      window.history.replaceState({ ...window.history.state, sbWorkspace: scope }, "");
    }
  }, [scope, foreignEntry, location.key, menusBootstrapped, denied]);

  useEffect(() => {
    if (denied) toast.warning("当前工作区无权打开该页面");
  }, [denied]);

  useEffect(() => {
    if (location.pathname !== "/login") {
      const matched = enabledMenus.find((m) => m.routePath && location.pathname.startsWith(m.routePath.split("?")[0]));
      const brand = location.pathname.startsWith("/apps/real_estate") ? "天枢房产销售平台" : "天枢协同云平台";
      document.title = matched?.menuName ? `${matched.menuName} | ${brand}` : brand;
    }
  }, [location.pathname, enabledMenus]);

  if (!retiring && (bootstrapError || (token && menusBootstrapped && error))) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 bg-canvas text-sm text-fg">
        <p role="alert">{bootstrapError || "暂时无法读取授权菜单，请检查网络后重试。"}</p>
        <div className="flex gap-2">
          <Button onClick={() => void (bootstrapError ? bootstrap() : bootstrapMenus(true))}>重试</Button>
          <Button variant="outline" onClick={() => void logout()}>退出登录</Button>
        </div>
      </div>
    );
  }

  if (retiring || !bootstrapped || (token && !menusBootstrapped)) {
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

  if (foreignEntry || denied) {
    return <Navigate to="/dashboard" replace />;
  }

  if (isPilotWorkspace(current) && ["/", "/dashboard", "/dashboard/"].includes(location.pathname)) {
    const landing = pilotLanding(enabledMenus);
    if (landing) return <Navigate to={landing} replace />;
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 bg-canvas text-sm text-fg">
        <p>暂未获得房产业务菜单权限，可重新加载或切换工作区。</p>
        <div className="flex gap-2">
          <WorkspaceButton />
          <Button variant="outline" onClick={() => void bootstrapMenus(true)}>重新加载</Button>
          <Button variant="ghost" onClick={() => void logout()}>退出登录</Button>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}

function LoginRedirect() {
  const { search } = useLocation();
  const redirect = new URLSearchParams(search).get("redirect") ?? "";
  const safe = redirect.startsWith("/") && !redirect.startsWith("//") && !redirect.includes("\\") &&
    !/^\/login(?:[?/#]|$)/i.test(redirect);
  return <Navigate to={safe ? redirect : "/dashboard"} replace />;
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
      <Route path="/login" element={token ? <LoginRedirect /> : <LoginView />} />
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
          return <Route key={r.path} path={r.path} element={r.public ? <Comp /> : <AuthShellGate><Comp /></AuthShellGate>} />;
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
        <Route path="file/*" element={<FileCenterView />} />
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
