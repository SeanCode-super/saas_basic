import type { MobileUser } from "./api";
import { currentMobileSession, getMobileToken, request } from "./request";

export type OpenKind = "PERSONAL" | "TEAM";
export interface Workspace {
  workspacePublicId: string;
  tenantId: number | string;
  tenantCode: string;
  tenantName: string;
  kind: OpenKind | "COMPANY" | "GROUP" | "PLATFORM";
  role: string;
  version: string;
  current: boolean;
  canInvite: boolean;
  seats: number;
  occupied: number;
  monthlyGiftFen: number;
  serviceStatus?: "TRIAL" | "ACTIVE" | "READ_ONLY";
  serviceUntil?: string;
  canRenew?: boolean;
  expiresAt?: string;
}
export type Invitation = { recipientHint?: string; inviteId: string; teamName: string; expiresAt: string };
export type WorkspaceHome = {
  serverTime?: string;
  offlineUntil?: string;
  accountCode: string;
  canOpen: boolean;
  operator: boolean;
  workspaces: Workspace[];
  invitations: Invitation[];
};
export type Team = {
  members: { memberId: string; name: string; role: string; owner: boolean }[];
  invitations: Invitation[];
};
let active: Workspace | null = null;
export function currentMobileWorkspace() {
  return currentMobileSession() && getMobileToken() ? active : null;
}
export function setCurrentWorkspace(value: Workspace | null) {
  active = value;
}
export function personalWorkspace() {
  return currentMobileWorkspace()?.kind === "PERSONAL";
}
export function hasWorkspaceMembership(home: WorkspaceHome | null) {
  return !!home?.accountCode && !home.operator;
}

function post<T>(url: string, data: unknown) {
  return request<T>({ url, method: "POST", data, silent: true });
}
const root = "/api/workspaces";
export const workspaceApi = {
  home: (candidateToken?: string) =>
    request<WorkspaceHome>({ url: "/api/auth/workspaces", silent: true, candidateToken }),
  switch: ({ workspacePublicId, version }: Workspace, totpCode?: string) =>
    post<{ accessToken: string; refreshToken?: string; currentUser: MobileUser }>("/api/auth/workspaces/switch", {
      workspacePublicId, version, totpCode
    }),
  open: (kind: OpenKind, name: string, requestId: string) => post<Workspace>(root, { kind, name, requestId }),
  team: () => request<Team>({ url: root + "/team", silent: true }),
  invite: (accountCode: string, requestId: string) => post<Invitation>(root + "/invites", { accountCode, requestId }),
  accept: (id: string, requestId: string) =>
    post<Workspace>("/api/invites/" + encodeURIComponent(id) + "/accept", { requestId }),
  cancel: (id: string) => post<boolean>(root + "/invites/" + encodeURIComponent(id) + "/cancel", {}),
  revoke: (id: string) => post<boolean>(root + "/members/" + encodeURIComponent(id) + "/revoke", {})
};
