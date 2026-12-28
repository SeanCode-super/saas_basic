import { http } from "../../../http";
import type { ApiResponse } from "../../../types/http";
import type { AuthCurrentUser, AuthLoginResponse } from "./types";

export type PilotKind = "PERSONAL" | "TEAM";
export interface Workspace {
  workspacePublicId: string;
  tenantId: string | number;
  tenantCode: string;
  tenantName: string;
  kind: PilotKind | "COMPANY" | "GROUP" | "PLATFORM";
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

export interface WorkspaceInvitation {
  inviteId: string;
  teamName: string;
  recipientHint?: string;
  expiresAt: string;
}

export interface WorkspaceHome {
  accountCode: string;
  canOpen: boolean;
  canIssue: boolean;
  operator: boolean;
  workspaces: Workspace[];
  invitations: WorkspaceInvitation[];
  serverTime?: string;
  offlineUntil?: string;
}

export interface WorkspaceTeam {
  members: Array<{ memberId: string; name: string; role: string; owner: boolean }>;
  invitations: WorkspaceInvitation[];
}

export interface WorkspaceActivation {
  code: string;
  expiresAt: string;
}

export interface ProvisionWorkspacePayload {
  kind: PilotKind;
  name: string;
  username: string;
  nickname?: string;
  requestId: string;
}

export interface ProvisionWorkspaceReceipt {
  id: number;
  tenantCode: string;
  tenantName: string;
  workspaceKind: PilotKind;
  packageName: string;
  seats: number;
  monthlyGiftFen: number;
  username: string;
  temporaryPassword: string;
}

interface OpenWorkspacePayload {
  kind: PilotKind;
  name: string;
  requestId: string;
}

interface ActivateWorkspacePayload extends OpenWorkspacePayload {
  code: string;
  username: string;
  password: string;
}

function unwrap<T>({ data }: { data: ApiResponse<T> }): T {
  if (!data.success || data.data == null) throw new Error(data.message || "工作区请求未成功");
  return data.data;
}

export function fetchWorkspaceHome(candidateToken?: string) {
  return http.get<ApiResponse<WorkspaceHome>>("/auth/workspaces", {
    candidateToken,
    headers: { "Cache-Control": "no-store" }
  }).then(unwrap<WorkspaceHome>);
}

// Validate the newly issued token without publishing it to other requests or tabs.
export function verifyWorkspaceUser(candidateToken: string) {
  return http.get<ApiResponse<AuthCurrentUser>>("/auth/me", {
    candidateToken,
    headers: { "Cache-Control": "no-store" }
  }).then(unwrap<AuthCurrentUser>);
}

export function switchWorkspace(payload: { workspacePublicId: string; version: string; totpCode?: string }) {
  return http.post<ApiResponse<AuthLoginResponse>>("/auth/workspaces/switch", payload, {
    skipSessionRecovery: true
  }).then(unwrap<AuthLoginResponse>);
}

export function openWorkspace(payload: OpenWorkspacePayload) {
  return http.post<ApiResponse<Workspace>>("/workspaces", payload).then(unwrap<Workspace>);
}

export function upgradeWorkspaceToTeam(payload: { teamName?: string; requestId: string; totpCode?: string }) {
  return http.post<ApiResponse<AuthLoginResponse>>("/workspaces/upgrade-to-team", payload, {
    skipSessionRecovery: true
  }).then(unwrap<AuthLoginResponse>);
}

export function issueWorkspaceActivation(payload: { kind: PilotKind; requestId: string }) {
  return http.post<ApiResponse<WorkspaceActivation>>("/workspaces/activations", payload).then(unwrap<WorkspaceActivation>);
}

export function provisionWorkspace(payload: ProvisionWorkspacePayload) {
  return http.post<ApiResponse<ProvisionWorkspaceReceipt>>("/workspaces/provision", payload).then(unwrap<ProvisionWorkspaceReceipt>);
}

export function activateWorkspace(payload: ActivateWorkspacePayload) {
  type Receipt = { tenantCode: string; username: string };
  return http.post<ApiResponse<Receipt>>("/public/workspaces/activate", payload, {
    skipSessionRecovery: true
  }).then(unwrap<Receipt>);
}

export function fetchWorkspaceTeam() {
  return http.get<ApiResponse<WorkspaceTeam>>("/workspaces/team", {
    headers: { "Cache-Control": "no-store" }
  }).then(unwrap<WorkspaceTeam>);
}

export function inviteWorkspaceMember(payload: { accountCode: string; requestId: string }) {
  return http.post<ApiResponse<WorkspaceInvitation>>("/workspaces/invites", payload).then(unwrap<WorkspaceInvitation>);
}

export function acceptWorkspaceInvitation(inviteId: string, requestId: string) {
  return http.post<ApiResponse<Workspace>>(`/invites/${encodeURIComponent(inviteId)}/accept`, { requestId }).then(unwrap<Workspace>);
}

export function cancelWorkspaceInvitation(inviteId: string) {
  return http.post<ApiResponse<boolean>>(`/workspaces/invites/${encodeURIComponent(inviteId)}/cancel`, {}).then(unwrap<boolean>);
}

export function revokeWorkspaceMember(memberId: string) {
  return http.post<ApiResponse<boolean>>(`/workspaces/members/${encodeURIComponent(memberId)}/revoke`, {}).then(unwrap<boolean>);
}
