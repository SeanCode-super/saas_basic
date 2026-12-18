import { useCallback, useEffect, useRef, useState } from "react";
import Taro, { useDidHide, useDidShow, useLoad } from "@tarojs/taro";
import { estateAccessIssue, type EstateAccessIssue } from "../../../shared/real-estate/workspace-access";
import { getMobileTenantCode, getMobileToken, request } from "@/services/request";
import { estateViewScope } from "./re-navigation";
import { sessionGeneration } from "./warm-cache";
import { estateLoginUrl, estatePageUrl } from "./re-page-link";
import { isOfflineNetworkError, loadReOfflineSnapshot, resolveActiveReUserIdentity } from "./re-offline-cache";

const accessRequests = new Map<string, Promise<boolean>>();

function checkWorkspace(scope: string): Promise<boolean> {
  const pending = accessRequests.get(scope);
  if (pending) return pending;
  const next = request<boolean>({ url: "/api/real-estate/access", silent: true }).finally(() =>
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
  const [state, setState] = useState<EstateAccessState>("checking");
  const stateRef = useRef<EstateAccessState>("checking");
  const enterRef = useRef(enter);
  enterRef.current = enter;

  const targetRef = useRef(estatePageUrl(page));
  const revisionRef = useRef(0);
  const visibleRef = useRef(true);
  const checkedScopeRef = useRef("");

  const updateState = useCallback((next: EstateAccessState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  useLoad((params) => {
    targetRef.current = estatePageUrl(page, params as Record<string, unknown>);
  });

  const check = useCallback(async () => {
    const id = ++revisionRef.current;
    const generation = sessionGeneration();
    if (!getMobileToken()) {
      updateState("checking");
      void Taro.reLaunch({ url: estateLoginUrl(targetRef.current, getMobileTenantCode()) });
      return;
    }
    const scope = estateViewScope();
    const firstOpen = stateRef.current !== "allowed" || scope !== checkedScopeRef.current;
    if (firstOpen) updateState("checking");
    checkedScopeRef.current = scope;
    try {
      const ok = await checkWorkspace(scope);
      if (
        id !== revisionRef.current ||
        !visibleRef.current ||
        generation !== sessionGeneration() ||
        scope !== estateViewScope()
      ) {
        return;
      }
      updateState(ok === true ? "allowed" : "service");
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
        identity && loadReOfflineSnapshot(identity.tenantId, identity.userId)
          ? "allowed"
          : estateAccessIssue(err?.code, err?.statusCode);
      updateState(next);
    }
    if (stateRef.current === "allowed") {
      enterRef.current(firstOpen);
    }
  }, [supportsOffline, updateState]);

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
    Taro.eventCenter.on("re-workspace-role-change", roleChanged);
    Taro.eventCenter.on("estate-access-lost", lost);
    return () => {
      visibleRef.current = false;
      revisionRef.current++;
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
