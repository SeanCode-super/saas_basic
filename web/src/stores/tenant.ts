import { create } from "zustand";
import type { AuthCurrentUser, Workspace, WorkspaceHome } from "@saas-basics/core-sdk/api/auth";
import { isPlatformTenantSubject } from "@saas-basics/shared-domain";

export interface TenantSnapshot {
  id: number;
  code: string;
  name: string;
  plan: string;
  isolationMode: string;
}

const EMPTY_TENANT: TenantSnapshot = {
  id: 0,
  code: "",
  name: "",
  plan: "",
  isolationMode: ""
};

export function isPilotWorkspace(current?: Workspace | null) {
  return current?.kind === "PERSONAL" || current?.kind === "TEAM";
}

export function validateHome(user: AuthCurrentUser, home: WorkspaceHome, target?: Workspace) {
  const current = home.workspaces.filter((entry) => entry.current);
  const workspace = current[0];
  const operator = isPlatformTenantSubject(user);
  const privateRootEnterprise =
    operator &&
    !home.operator &&
    !home.canOpen &&
    !home.canIssue &&
    home.workspaces.length === 1 &&
    workspace?.kind === "COMPANY" &&
    workspace.workspacePublicId.startsWith("private-");
  if (
    current.length !== 1 || !workspace.workspacePublicId || !workspace.version ||
    String(workspace.tenantId) !== String(user.tenantId) || workspace.tenantCode !== user.tenantCode ||
    (!privateRootEnterprise && (home.operator !== operator || (workspace.kind === "PLATFORM") !== operator)) ||
    (target && (target.workspacePublicId !== workspace.workspacePublicId ||
      target.version !== workspace.version || target.tenantCode !== workspace.tenantCode ||
      String(target.tenantId) !== String(workspace.tenantId) || target.kind !== workspace.kind))
  ) {
    throw new Error("工作区授权已变化，请重新核验");
  }
  if (operator) {
    return { ...home, workspaces: [workspace], invitations: [], canOpen: false, accountCode: "" };
  }
  return {
    ...home,
    canIssue: false,
    workspaces: home.workspaces.filter((row) => row.kind !== "PLATFORM" && row.workspacePublicId && row.version)
  };
}

interface TenantState {
  currentTenant: TenantSnapshot;
  current: Workspace | null;
  home: WorkspaceHome | null;
  syncWithUser: (user: AuthCurrentUser, home: WorkspaceHome) => void;
  clear: () => void;
}

export const useTenantStore = create<TenantState>((set) => ({
  currentTenant: EMPTY_TENANT,
  current: null,
  home: null,
  syncWithUser(user, home) {
    const verified = validateHome(user, home);
    const current = verified.workspaces.find((entry) => entry.current)!;
    const isPlatform = current.kind === "PLATFORM";
    set({
      home: verified,
      current,
      currentTenant: {
        id: user.tenantId,
        code: user.tenantCode,
        name: current.tenantName || user.tenantName || user.tenantCode,
        plan: isPlatform ? "SUPREME" : "ENTERPRISE",
        isolationMode: isPlatform ? "PLATFORM" : "SHARED_SCHEMA"
      }
    });
  },
  clear: () => set({ currentTenant: EMPTY_TENANT, current: null, home: null })
}));
