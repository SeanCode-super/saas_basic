import { createPinia } from "pinia";
import NProgress from "nprogress";
import "nprogress/nprogress.css";
import { createApp } from "vue";
import App from "./App.vue";
import * as ElementPlusIconsVue from "@element-plus/icons-vue";
import DictTag from "./components/common/DictTag.vue";
import { registerDirectives } from "./directives";
import { installGlobalTableAutoLayout } from "./utils/table-auto-layout";
import {
  router
} from "./router";
import { observeNavigationChanges } from "./utils/navigation-freshness";
import { useAuthStore } from "./stores/modules/auth";
import { useEstateJobStore, estateRoleViewKey } from "./stores/modules/estate-job";
import { useMenuStore } from "./stores/modules/menu";
import { useLocaleStore } from "./stores/modules/locale";
import "element-plus/dist/index.css";
import "./assets/styles/index.scss";

NProgress.configure({ showSpinner: false });

if (typeof window !== "undefined" && typeof window.ResizeObserver === "function") {
  const NativeResizeObserver = window.ResizeObserver;
  window.ResizeObserver = class FrameDeferredResizeObserver extends NativeResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      let rafId: number | null = null;
      super((entries, observer) => {
        if (rafId !== null) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          rafId = null;
          callback(entries, observer);
        });
      });
    }
  };
}

const app = createApp(App);
const pinia = createPinia();

for (const [key, component] of Object.entries(ElementPlusIconsVue)) {
  app.component(key, component);
}
app.component("DictTag", DictTag);

app.use(pinia);
app.use(router);
registerDirectives(app);
installGlobalTableAutoLayout(app);

const localeStore = useLocaleStore(pinia);
localeStore.bootstrap();

let refreshing: Promise<void> | undefined;
let requested = false;
let lastChecked = Date.now();
function recheckNavigation() {
  if (!useAuthStore(pinia).isAuthenticated) return;
  requested = true;
  if (refreshing) return;
  refreshing = (async () => {
    while (requested) {
      requested = false;
      const auth = useAuthStore(pinia);
      const previousAssignment = auth.currentUser?.organizationContext?.assignmentPublicId;
      const user = await auth.refreshCurrentUser();
      if (user && previousAssignment !== user.organizationContext?.assignmentPublicId) {
        window.location.reload();
        return;
      }
      const jobs = useEstateJobStore(pinia);
      if (user && (jobs.ready || jobs.needsSelection(user))) await jobs.load(user, true);
      const menus = useMenuStore(pinia);
      const before = JSON.stringify(menus.rawMenus);
      await menus.refresh();
      if (menus.lastError || before !== JSON.stringify(menus.rawMenus)) {
        const current = router.currentRoute.value;
        await router.replace({ path: current.path, query: current.query, hash: current.hash, force: true });
      }
      lastChecked = Date.now();
    }
  })().catch(() => {
    useMenuStore(pinia).clear();
    return router.replace({ name: "navigation-unavailable", query: { redirect: router.currentRoute.value.fullPath } });
  }).then(() => undefined).finally(() => { refreshing = undefined; });
}
observeNavigationChanges(recheckNavigation);
window.addEventListener("estate-access-lost", event => {
  const current = router.currentRoute.value;
  if (current.name !== "real-estate-page" && current.name !== "real-estate-workbench") return;
  const reason = (event as CustomEvent).detail === "TENANT_APP_VERSION_UNAVAILABLE" ? "version" : "subscription";
  void router.replace({ name: "real-estate-unavailable", query: {reason, returnTo:current.fullPath} });
});
window.addEventListener("storage", event => {
  const user = useAuthStore(pinia).currentUser;
  if (!user || event.key !== estateRoleViewKey + user.tenantId + ":" + user.userId) return;
  const jobs = useEstateJobStore(pinia);
  jobs.readSelection();
  if (router.currentRoute.value.path.startsWith("/apps/real_estate/")) {
    const current = router.currentRoute.value;
    void router.replace({ path: current.path, query: current.query, hash: current.hash, force: true });
  }
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && Date.now() - lastChecked > 15000) recheckNavigation();
});
app.mount("#app");
