import type { AuthCurrentUser, AuthLoginResponse, Workspace, WorkspaceHome } from "@saas-basics/core-sdk/api/auth";
import type { IamMenuRow } from "@saas-basics/core-sdk/api/iam";

export const initialUser: AuthCurrentUser = {
  sessionId: 1, sessionPublicId: "s-1", tenantId: 9, tenantCode: "studio", tenantName: "顾问工作室",
  userId: 10, userPublicId: "u-1", username: "alice", nickname: "Alice", userType: "TENANT_USER",
  sessionStatus: "ONLINE", expireAt: "", permissions: ["biz_real_estate:query"], featureFlags: ["real_estate"]
};

export const teamUser: AuthCurrentUser = {
  ...initialUser, sessionId: 2, sessionPublicId: "s-2", tenantId: 2, tenantCode: "acme", tenantName: "ACME 企业"
};

export const teamSession: AuthLoginResponse = {
  accessToken: "next", refreshToken: "next-renew", currentUser: teamUser, tokenType: "Bearer", expireAt: ""
};

export const personal: Workspace = {
  workspacePublicId: "p1", tenantId: "9", tenantCode: "studio", tenantName: "顾问工作室",
  kind: "PERSONAL", role: "顾问", version: "p-v1", current: true, canInvite: false,
  seats: 1, occupied: 1, monthlyGiftFen: 2000
};

export const team: Workspace = {
  workspacePublicId: "t1", tenantId: "2", tenantCode: "acme", tenantName: "ACME 企业",
  kind: "TEAM", role: "负责人", version: "t-v1", current: false, canInvite: true,
  seats: 5, occupied: 1, monthlyGiftFen: 5000
};

export const before: WorkspaceHome = {
  accountCode: "a1", canOpen: true, canIssue: false, operator: false, workspaces: [personal, team], invitations: []
};

export const after: WorkspaceHome = {
  ...before, workspaces: [{ ...personal, current: false }, { ...team, current: true }]
};

export const platform: Workspace = {
  ...personal, workspacePublicId: "ops", tenantId: 1, tenantCode: "platform", kind: "PLATFORM", role: "运营"
};

export const today: IamMenuRow = {
  id: 10, parentId: 0, tenantId: 9, menuType: "MENU", menuCode: "today", menuName: "今日工作",
  appCode: "real_estate", routePath: "/apps/real_estate/work/today", visible: true, keepAlive: false,
  status: "ENABLED", sortNo: 1
};
