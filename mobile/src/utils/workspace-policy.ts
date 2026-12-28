import type { MobileUser } from "../services/api";
import type { Workspace, WorkspaceHome } from "../services/workspaces";

export const OFFLINE_LIMIT = 8 * 60 * 60 * 1000;

export function verifiedWorkspace(home: WorkspaceHome, user: MobileUser, target?: Workspace) {
  const current = home.workspaces.filter((item) => item.current);
  const w = current[0];
  if (current.length !== 1 || !w.workspacePublicId || !w.version || !(user.userId ?? user.id) ||
      String(w.tenantId) !== String(user.tenantId) || w.tenantCode !== user.tenantCode ||
      (home.operator && w.kind !== "PLATFORM") ||
      (target && (w.workspacePublicId !== target.workspacePublicId || w.version !== target.version))) {
    throw Object.assign(new Error("空间授权已变更，请刷新后重试"), { code: "WORKSPACE_VERSION_CHANGED" });
  }
  return w;
}

export function offlineUntil(home: WorkspaceHome, start: number) {
  const max = start + OFFLINE_LIMIT;
  if (home.offlineUntil && home.serverTime) {
    return Math.min(max, start + Date.parse(home.offlineUntil) - Date.parse(home.serverTime));
  }
  return Number.NaN;
}

export function validOfflineTime(issued: number, until: number, seen: number, now: number) {
  return Number.isFinite(seen) && seen >= issued && now >= seen && now < until && until - issued <= OFFLINE_LIMIT;
}

export function memberScope(environment: string, w: Workspace, user: MobileUser) {
  return JSON.stringify([environment, w.workspacePublicId, String(w.tenantId), String(user.userId ?? user.id), user.userPublicId]);
}

export function offlineScope(member: string, workspace: Workspace, role: string | number) {
  return JSON.stringify([member, workspace.version, workspace.role, String(role)]);
}

export function draftAck(result: { resolutionStatus?: string } | null) {
  return ["SYNCED", "CONFLICT_PENDING", "RESOLVED_LOCAL", "DISCARDED_SERVER_KEPT"].includes(result?.resolutionStatus || "");
}

export function sameDraft(a: { draftType: string; targetId: number; clientVersion: number; localPayloadJson: string },
                          b: typeof a) {
  return a.draftType === b.draftType && String(a.targetId) === String(b.targetId) &&
    a.clientVersion === b.clientVersion && a.localPayloadJson === b.localPayloadJson;
}
