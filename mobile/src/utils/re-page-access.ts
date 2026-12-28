import { useCallback, useEffect, useRef, useState } from "react";
import Taro, { useDidHide, useDidShow, useLoad } from "@tarojs/taro";
import { estateAccessIssue, type EstateAccessIssue } from "../../../shared/real-estate/workspace-access";
import { getMobileTenantCode, getMobileToken, request } from "@/services/request";
import { useAuthStore } from "@/stores/auth";
import { currentMobileWorkspace } from "@/services/workspaces";
import { estateViewScope, hasReAction, loadReDirectory } from "./re-navigation";
import { sessionGeneration } from "./warm-cache";
import { estateLoginUrl, estatePageUrl } from "./re-page-link";
import { isOfflineNetworkError, loadReOfflineSnapshot, resolveActiveReUserIdentity } from "./re-offline-cache";

const accessRequests = new Map<string, Promise<boolean>>();

function checkWorkspace(scope: string): Promise<boolean> {
  const pending = accessRequests.get(scope);
  if (pending) return pending;
  const next = useAuthStore.getState().refreshUser().then(() => {
    if (scope !== estateViewScope() || !hasReAction("query")) return false;
    return request<boolean>({ url: "/api/real-estate/access", silent: true }).then((allowed) => {
      if (scope === estateViewScope() && allowed !== true) Taro.eventCenter.trigger("estate-access-lost", "permission");
      return allowed;
    });
  }).finally(() =>
    accessRequests.delete(scope)
  );
  accessRequests.set(scope, next);
  return next;
}

export type EstateAccessState = "checking" | "allowed" | EstateAccessIssue;

export function useEstatePageAccess(
  page: string,
  enter: (firstOpen: boolean) => void,
  supportsOffline = false
) {
  const ready = useAuthStore((s) => s.bootstrapped && !s.issue);
  const [state, setState] = useState<EstateAccessState>("checking");
  const stateRef = useRef<EstateAccessState>("checking");
  const enterRef = useRef(enter);
  enterRef.current = enter;

  const targetRef = useRef(estatePageUrl(page));
  const paramsRef = useRef<Record<string, string>>(Taro.getCurrentInstance()?.router?.params as Record<string, string> || {});
  const revisionRef = useRef(0);
  const visibleRef = useRef(true);
  const checkedScopeRef = useRef("");

  const updateState = useCallback((next: EstateAccessState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  useLoad((params) => {
    targetRef.current = estatePageUrl(page, params as Record<string, unknown>);
    paramsRef.current = params as Record<string, string>;
  });

  const check = useCallback(async () => {
    if (!ready) return;
    const id = ++revisionRef.current;
    const generation = sessionGeneration();
    if (!getMobileToken()) {
      updateState("checking");
      void Taro.reLaunch({ url: estateLoginUrl(targetRef.current, getMobileTenantCode()) });
      return;
    }
    const params = paramsRef.current;
    const restricted = ["PERSONAL", "TEAM"].includes(currentMobileWorkspace()?.kind || "");
    if (!hasReAction("query") || (page === "team" && !hasReAction("team") && !hasReAction("analytics")) ||
        (page === "dispatch" && !hasReAction("lead_dispatch")) ||
        (restricted && (page === "trade" || (page === "finance" &&
          (!hasReAction("commission_self") || params.tab === "expenses")))) ||
        (page === "workbench" && ((params.tab === "pool" && !hasReAction("pool")) ||
          (params.tab === "leave" && !hasReAction("oa"))))) {
      updateState("permission");
      return;
    }
    const scope = estateViewScope();
    const firstOpen = stateRef.current !== "allowed" || scope !== checkedScopeRef.current;
    if (firstOpen) updateState("checking");
    checkedScopeRef.current = scope;
    try {
      let ok = await checkWorkspace(scope);
      if (ok && params.domain && params.page) {
        const groups = await loadReDirectory();
        const domain = params.domain;
        const leaf = domain === "projects" && params.page === "map" ? "list" : params.page;
        ok = groups.some((group) => group.key === domain && group.pages.some((item) => item.key === leaf ||
          (domain === "projects" && ["materials", "inventory"].includes(leaf) && item.key === "list")));
      }
      if (
        id !== revisionRef.current ||
        !visibleRef.current ||
        generation !== sessionGeneration() ||
        scope !== estateViewScope()
      ) {
        return;
      }
      updateState(ok === true ? "allowed" : "permission");
    } catch (reason) {
      if (
        id !== revisionRef.current ||
        !visibleRef.current ||
        generation !== sessionGeneration() ||
        scope !== estateViewScope()
      ) {
        return;
      }
      const err = reason as { code?: string; statusCode?: number };
      const identity = supportsOffline && isOfflineNetworkError(err) ? resolveActiveReUserIdentity() : null;
      const next: EstateAccessState =
        identity && await loadReOfflineSnapshot(identity.tenantId, identity.userId)
          ? "allowed"
          : estateAccessIssue(err?.code, err?.statusCode);
      if (id !== revisionRef.current || !visibleRef.current || scope !== estateViewScope()) return;
      updateState(next);
    }
    if (stateRef.current === "allowed") {
      enterRef.current(firstOpen);
    }
  }, [ready, page, supportsOffline, updateState]);

  useEffect(() => {
    visibleRef.current = true;
    void check();
    const roleChanged = () => {
      updateState("checking");
      if (visibleRef.current) void check();
    };
    const lost = (reason: EstateAccessIssue) => {
      revisionRef.current++;
      updateState(reason);
    };
    Taro.eventCenter.on("re-offline-expired", roleChanged);
    Taro.eventCenter.on("re-workspace-role-change", roleChanged);
    Taro.eventCenter.on("estate-access-lost", lost);
    return () => {
      visibleRef.current = false;
      revisionRef.current++;
      Taro.eventCenter.off("re-offline-expired", roleChanged);
      Taro.eventCenter.off("re-workspace-role-change", roleChanged);
      Taro.eventCenter.off("estate-access-lost", lost);
    };
  }, [check, updateState]);

  useDidShow(() => {
    visibleRef.current = true;
    void check();
  });

  useDidHide(() => {
    visibleRef.current = false;
    revisionRef.current++;
  });

  return { state, check, retry: check };
}
