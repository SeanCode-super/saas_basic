import { ref } from "vue";
import { onHide, onLoad, onShow, onUnload } from "@dcloudio/uni-app";
import { estateAccessIssue, type EstateAccessIssue } from "../../../shared/real-estate/workspace-access";
import { request } from "./request";
import { estateViewScope } from "./re-navigation";
import { sessionGeneration } from "./warm-cache";
import { estateLoginUrl, estatePageUrl } from "./re-page-link";
import { isOfflineNetworkError, loadReOfflineSnapshot, resolveActiveReUserIdentity } from "./re-offline-cache";

const accessRequests = new Map<string, Promise<boolean>>();
function checkWorkspace(scope: string) {
  const pending = accessRequests.get(scope);
  if (pending) return pending;
  const next = request<boolean>({url:"/api/real-estate/access",silent:true}).finally(() => accessRequests.delete(scope));
  accessRequests.set(scope, next);
  return next;
}

type AccessState = "checking" | "allowed" | EstateAccessIssue;
export function useEstatePageAccess(page: string, enter: (firstOpen: boolean) => void, supportsOffline = false) {
  const state = ref<AccessState>("checking");
  let target = estatePageUrl(page);
  let revision = 0;
  let visible = false;
  let checkedScope = "";
  onLoad(params => { target = estatePageUrl(page, params); });
  async function check() {
    const id = ++revision;
    const generation = sessionGeneration();
    if (!uni.getStorageSync("sb_access_token")) {
      state.value = "checking";
      uni.reLaunch({ url: estateLoginUrl(target, String(uni.getStorageSync("sb_tenant_code") || "")) });
      return;
    }
    const scope = estateViewScope();
    const firstOpen = state.value !== "allowed" || scope !== checkedScope;
    if (firstOpen) state.value = "checking";
    checkedScope = scope;
    try {
      const ok = await checkWorkspace(scope);
      if (id !== revision || !visible || generation !== sessionGeneration() || scope !== estateViewScope()) return;
      state.value = ok === true ? "allowed" : "service";
    } catch (reason) {
      if (id !== revision || !visible || generation !== sessionGeneration() || scope !== estateViewScope()) return;
      const err = reason as { code?: string; statusCode?: number };
      const identity = supportsOffline && isOfflineNetworkError(err) && resolveActiveReUserIdentity();
      state.value = identity && loadReOfflineSnapshot(identity.tenantId, identity.userId)
        ? "allowed" : estateAccessIssue(err.code, err.statusCode);
    }
    if (state.value === "allowed") enter(firstOpen);
  }
  function lost(reason: EstateAccessIssue) {
    revision++; state.value = reason;
  }
  onShow(() => { visible = true; void check(); });
  onHide(() => { visible = false; revision++; });
  function roleChanged() { state.value="checking"; if (visible) void check(); }
  uni.$on("re-workspace-role-change", roleChanged);
  uni.$on("estate-access-lost", lost);
  onUnload(() => { visible = false; revision++; uni.$off("estate-access-lost", lost); uni.$off("re-workspace-role-change", roleChanged); });
  return { state, check };
}
