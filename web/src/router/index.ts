import NProgress from "nprogress";
import { createRouter, createWebHistory } from "vue-router";
import { ElMessage } from "element-plus";
import { APP_TITLE } from "@/constants/app";
import ConsoleLayout from "@/layouts/ConsoleLayout.vue";
import { useAuthStore } from "@/stores/modules/auth";
import { useDictStore } from "@/stores/modules/dict";
import { useEstateJobStore } from "@/stores/modules/estate-job";
import { useMenuStore } from "@/stores/modules/menu";
import { useTenantStore } from "@/stores/modules/tenant";
import { buildPortalLoginQuery } from "@/utils/portal-context";
import { estateDomains, estateLegacyTargets, getEstatePage, redirectLegacyProjectMap } from "@/config/real-estate-navigation";
import { buildMenuRoutes } from "./menu-registry";
import { http } from "@/api/http";
import { estateAccessIssue, type EstateAccessIssue } from "../../../shared/real-estate/workspace-access";

const LoginView = () => import("@/views/auth/LoginView.vue");
const NotFoundView = () => import("@/views/error/NotFoundView.vue");

const dynamicRouteDisposers: Array<() => void> = [];

const REAL_ESTATE_ACCESS_TTL_MS = 60_000;
let realEstateAccessCache: { key: string; expiresAt: number } | null = null;

export function clearRealEstateAccessCache() {
  realEstateAccessCache = null;
}

function normalizeScrollBasePath(path: string): string {
  const clean = (path || "").replace(/\/+$/, "");
  const reMatch = clean.match(/^(\/apps\/real_estate\/[^/]+\/[^/]+)(?:\/\d+)?$/);
  return reMatch ? reMatch[1] : clean;
}

export const router = createRouter({
  history: createWebHistory(import.meta.env.VITE_PUBLIC_PATH),
  routes: [
    {
      path: "/login",
      name: "login",
      component: LoginView,
      meta: {
        title: "登录",
        hidden: true
      }
    },
    {
      path: "/screen",
      name: "screen",
      component: () => import("@/views/screen/DataScreenView.vue"),
      meta: {
        title: "数字驾驶舱大屏",
        hidden: true
      }
    },
    {
      path: "/real-estate-screen",
      name: "real-estate-screen",
      component: () => import("@/views/real_estate/RealEstateDataScreenView.vue"),
      meta: {
        title: "房地产经营战略大屏",
        permissionCode: "biz_real_estate:analytics",
        hidden: true
      }
    },
    {
      path: "/public/re-share/:token",
      name: "public-re-share",
      component: () => import("@/views/real_estate/PublicShareView.vue"),
      meta: {
        title: "家庭选房单",
        public: true,
        hidden: true
      }
    },
    {
      path: "/public/re-floor-plan/:floorPlanId",
      name: "public-re-floor-plan",
      component: () => import("@/views/real_estate/PublicFloorPlanView.vue"),
      meta: {
        title: "精选户型鉴赏与预约看房",
        public: true,
        hidden: true
      }
    },
    {
      path: "/wecom-sidebar",
      name: "re-wecom-sidebar",
      component: () => import("@/views/real_estate/ReWecomSidebarView.vue"),
      meta: {
        title: "天枢 · 企微聊天侧边栏",
        hidden: true
      }
    },
    {
      path: "/",
      name: "console",
      component: ConsoleLayout,
      meta: {
        hidden: true
      },
      children: [
        {
          path: "industry",
          name: "industry-directory",
          component: () => import("@/views/industry/IndustryDirectory.vue"),
          meta: { title: "我的应用", hidden: true }
        },
        {
          path: "industry/:appCode",
          name: "industry-app",
          component: () => import("@/views/industry/IndustryApplication.vue"),
          meta: { title: "行业应用", hidden: true }
        },
        {
          path: "real-estate-unavailable",
          name: "real-estate-unavailable",
          component: () => import("@/views/real_estate/RealEstateAccessIssue.vue"),
          meta: { title: "房产工作台", hidden: true }
        },
        {
          path: "apps/real_estate/:domain/:page/:recordId?",
          name: "real-estate-page",
          component: () => import("@/views/real_estate/RealEstateView.vue"),
          meta: { title: "房地产销售平台", hidden: true }
        },
        {
          path: "navigation-unavailable",
          name: "navigation-unavailable",
          component: () => import("@/views/error/NavigationUnavailable.vue"),
          meta: { title: "重新加载菜单", hidden: true }
        },
        {
          path: "apps/real_estate/:section?",
          name: "real-estate-workbench",
          component: () => import("@/views/real_estate/RealEstateView.vue"),
          meta: { title: "房地产销售平台", permissionCode: "biz_real_estate:query", hidden: true }
        },
        {
          path: "ai/data-copilot",
          name: "ai-data-copilot",
          component: () => import("@/views/ai/AiDataCopilotView.vue"),
          meta: {
            title: "AI 数据副驾驶",
            hidden: true
          }
        },
        {
          path: "ai/knowledge",
          name: "ai-knowledge-base",
          component: () => import("@/views/ai/KnowledgeBaseView.vue"),
          meta: {
            title: "AI 企业知识库",
            hidden: true
          }
        },
        {
          path: "ai/agents",
          name: "ai-agent-studio",
          component: () => import("@/views/ai/AgentStudioView.vue"),
          meta: {
            title: "智能体工坊",
            hidden: true
          }
        },
        {
          path: "ai/finetune",
          name: "ai-finetune-studio",
          component: () => import("@/views/ai/FinetuneStudioView.vue"),
          meta: {
            title: "模型微调与评测",
            hidden: true
          }
        },
        {
          path: "file/download-center",
          name: "file-download-center",
          component: () => import("@/views/export/DownloadCenterView.vue"),
          meta: {
            title: "导出与下载中心",
            hidden: true
          }
        },
        {
          path: "system/trash",
          name: "system-trash",
          component: () => import("@/views/system/SystemView.vue"),
          props: { section: "trash" },
          meta: {
            title: "数据回收站",
            hidden: true
          }
        },
        { path: "agent-studio", redirect: "/ai/agents" },
        { path: "ai-copilot", redirect: "/ai/data-copilot" },
        { path: "knowledge-base", redirect: "/ai/knowledge" },
        { path: "finetune-studio", redirect: "/ai/finetune" },
        { path: "ai-models", redirect: "/system/ai-models" },
        { path: "monitor", redirect: "/server-monitor" },
        { path: "tenant", redirect: "/tenant/ledger" },
        { path: "system", redirect: "/system/security" },
        { path: "file", redirect: "/file/storage" },
        { path: "integration", redirect: "/integration/pay" },
        { path: "scheduler", redirect: "/scheduler/strategy" },
        { path: "codegen", redirect: "/codegen/ai-builder" },
        { path: "audit", redirect: "/audit/trail" },
        { path: "crm", redirect: "/crm/customer" },
        { path: "erp", redirect: "/erp/product" }
      ]
    },
    {
      path: "/:pathMatch(.*)*",
      name: "not-found",
      component: NotFoundView,
      meta: {
        title: "页面不存在",
        hidden: true
      }
    }
  ]
});

router.beforeEach(async (to) => {
  NProgress.start();
  const projectMap = redirectLegacyProjectMap(to.path, to.query, to.hash);
  if (projectMap) return projectMap;
  const authStore = useAuthStore();
  const menuStore = useMenuStore();
  const tenantStore = useTenantStore();

  if (!authStore.bootstrapped) {
    try {
      await authStore.bootstrap();
    } catch {
      if (to.meta.public || to.path === "/login" || to.name === "navigation-unavailable") return true;
      if (authStore.isAuthenticated) return { name: "navigation-unavailable", query: { redirect: to.fullPath }, replace: true };
    }
  }

  if (authStore.currentUser) {
    tenantStore.syncWithUser(authStore.currentUser);
  } else if (!tenantStore.currentTenant) {
    tenantStore.bootstrap();
  }

  if (to.meta.public) return true;
  if (to.path === "/login" && to.query.switchSpace === "1") return true;
  if (to.path === "/login" && authStore.isAuthenticated) {
    if (!menuStore.bootstrapped) {
      await menuStore.bootstrap();
    }
    if (menuStore.lastError) return { name: "navigation-unavailable" };
    return toDefaultRoute(menuStore);
  }

  if (to.path !== "/login" && !to.meta?.public && !authStore.isAuthenticated) {
    clearRealEstateAccessCache();
    menuStore.clear();
    return { path: "/login", query: buildPortalLoginQuery(to.fullPath, to.query) };
  }

  if (to.name === "navigation-unavailable") return true;

  if (authStore.isAuthenticated && !menuStore.bootstrapped) {
    await menuStore.bootstrap();
    if (menuStore.lastError) return { name: "navigation-unavailable", query: { redirect: to.fullPath }, replace: true };
    void useDictStore().bootstrap();
  }

  if (authStore.isAuthenticated && !menuStore.routesReady) {
    dynamicRouteDisposers.splice(0).forEach((remove) => remove());
    const dynamicRoutes = buildMenuRoutes(menuStore.enabledMenus);
    dynamicRoutes.forEach((route) => {
      const absolutePath = `/${String(route.path).replace(/^\/+/, "")}`;
      const routeExists = router.hasRoute(String(route.name)) || router.getRoutes().some((item) => item.path === absolutePath);
      if (!routeExists) {
        dynamicRouteDisposers.push(router.addRoute("console", route));
      }
    });
    menuStore.markRoutesReady();
    return {
      path: to.path,
      query: to.query,
      hash: to.hash,
      replace: true
    };
  }

  if (authStore.isAuthenticated && to.path === "/") {
    return toDefaultRoute(menuStore);
  }

  const isPlatformTenant =
    (authStore.currentUser?.tenantId ?? 1) <= 1 &&
    (authStore.currentUser?.tenantCode || "platform").toLowerCase() === "platform";

  if (
    authStore.isAuthenticated &&
    !isPlatformTenant &&
    (to.path === "/tenant" || to.path.startsWith("/tenant/"))
  ) {
    ElMessage.warning("当前企业空间无权访问平台运营中心");
    return toDefaultRoute(menuStore);
  }

  if (to.name === "real-estate-page" || to.name === "real-estate-workbench") {
    const blocked = (reason: EstateAccessIssue) => {
      clearRealEstateAccessCache();
      return {
        name: "real-estate-unavailable", query: { reason, returnTo: to.fullPath }, replace: true
      };
    };
    const accessKey = `${authStore.currentUser?.tenantId ?? 0}:${authStore.currentUser?.userId ?? 0}:${authStore.currentUser?.subjectBindingPublicId ?? ""}`;
    const hasFreshAccess = Boolean(
      realEstateAccessCache &&
      realEstateAccessCache.key === accessKey &&
      Date.now() < realEstateAccessCache.expiresAt
    );
    if (!hasFreshAccess) {
      try {
        const response = await http.get("/real-estate/access");
        if (response.data?.data !== true) return blocked("service");
        realEstateAccessCache = { key: accessKey, expiresAt: Date.now() + REAL_ESTATE_ACCESS_TTL_MS };
      } catch (error) {
        const failure = error as { response?: { status?: number; data?: { code?: string } } };
        return blocked(estateAccessIssue(failure.response?.data?.code, failure.response?.status));
      }
    }
    const jobs = useEstateJobStore();
    if (authStore.currentUser && jobs.needsSelection(authStore.currentUser)) {
      await jobs.load(authStore.currentUser);
      if (jobs.error) return { name: "navigation-unavailable", query: { redirect: to.fullPath }, replace: true };
    }
    const prefix = "/apps/real_estate/";
    const pages = menuStore.enabledMenus.filter((m) => m.appCode === "real_estate" && m.visible && m.menuType === "MENU");
    const allowed = new Set(pages.map((m) => m.routePath));
    if (to.name === "real-estate-page") {
      const domain = String(to.params.domain);
      const page = String(to.params.page);
      const entry = getEstatePage(domain, page);
      if (entry && allowed.has(prefix + domain + "/" + page) && authStore.hasPermission("biz_real_estate:" + entry.action)) {
        to.meta.title = entry.label;
      } else {
        ElMessage.warning("当前岗位未获此房产业务的访问权限");
        return toDefaultRoute(menuStore);
      }
    } else {
      const section = String(to.params.section || "");
      const group = estateDomains.find(item => item.key === section);
      const candidates = section
        ? [...(estateLegacyTargets[section] || []), ...(group?.pages.map(page => section + "/" + page.key) || [])]
        : ["work/today"];
      const target = candidates.map((path) => prefix + path).find((path) => allowed.has(path))
        || (!section ? pages.find((m) => m.routePath?.startsWith(prefix))?.routePath : undefined);
      if (target) return { path: target, query: to.query, hash: to.hash, replace: true };
      // A client may briefly precede the database rollout. Honor its server-issued legacy link only.
      if (!allowed.has(to.path)) {
        ElMessage.warning("当前岗位未开通该房产页面");
        return toDefaultRoute(menuStore);
      }
    }
  }

  if (authStore.isAuthenticated && to.meta?.permissionCode && !authStore.hasPermission(String(to.meta.permissionCode))) {
    ElMessage.warning("当前账号没有访问该页面的权限");
    return toDefaultRoute(menuStore);
  }

  if (authStore.isAuthenticated && to.name === "not-found") {
    return toDefaultRoute(menuStore);
  }

  if (to.meta?.title) {
    document.title = `${String(to.meta.title)} | ${APP_TITLE}`;
  } else {
    document.title = APP_TITLE;
  }

  return true;
});

router.afterEach((to, from) => {
  NProgress.done();
  if (typeof window !== "undefined" && normalizeScrollBasePath(to.path) !== normalizeScrollBasePath(from.path)) {
    window.requestAnimationFrame(() => {
      const workspace = document.querySelector<HTMLElement>(".console-shell__workspace");
      if (workspace) workspace.scrollTop = 0;
      const stage = document.getElementById("sb-workspace-stage");
      if (stage) stage.scrollTop = 0;
      window.scrollTo({ top: 0, behavior: "auto" });
    });
  }
});

function toDefaultRoute(menuStore: ReturnType<typeof useMenuStore>) {
  const defaultEntry = menuStore.firstEntry;
  if (defaultEntry && defaultEntry.path) {
    return {
      path: defaultEntry.path,
      query: defaultEntry.query
    };
  }
  return { name: "navigation-unavailable", query: { empty: "1" } };
}
