import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "@saas-basics/core-sdk/api/auth";
import { fetchCurrentIamMenus } from "@saas-basics/core-sdk/api/iam";
import { queryClient } from "@/app/queryClient";
import * as persistence from "@/app/queryPersister";
import * as session from "@/app/workspaceSession";
import { allowedWorkspaceMenu, allowedWorkspacePath, pilotLanding } from "@/router/workspaceAccess";
import { resetSessionData, useAuthStore } from "./auth";
import { useTenantStore, validateHome } from "./tenant";
import { useMenuStore } from "./menu";
import { after, before, initialUser, personal, platform, team, teamSession, teamUser, today } from "./workspaceFixtures.spec-helper";

vi.mock("@saas-basics/core-sdk/api/iam", () => ({ fetchCurrentIamMenus: vi.fn() }));

const entries = new Map<string, string>();
const switchTeam = () => useAuthStore.getState().switchTenant(team.workspacePublicId);
beforeEach(() => {
  entries.clear();
  entries.set("sb-access-token", "original");
  entries.set("sb-refresh-token", "renew");
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
    removeItem: (key: string) => entries.delete(key),
    key: (i: number) => [...entries.keys()][i],
    get length() { return entries.size; }
  });
  useAuthStore.setState({ token: "original", currentUser: initialUser, refreshToken: "renew" });
  useTenantStore.getState().syncWithUser(initialUser, before);
  vi.spyOn(session, "replaceWorkspaceDocument").mockImplementation(() => undefined);
  vi.spyOn(api, "switchWorkspace").mockResolvedValue(teamSession);
  vi.spyOn(api, "verifyWorkspaceUser").mockResolvedValue(teamUser);
  vi.spyOn(api, "fetchWorkspaceHome").mockResolvedValue(after);
});

afterEach(() => {
  vi.restoreAllMocks();
  resetSessionData();
  useAuthStore.setState(useAuthStore.getInitialState());
  vi.unstubAllGlobals();
});

describe("workspace identity and rollback", () => {
  it("opens a verified legacy login without minting a personal identity or enabling switching", async () => {
    const current = { ...personal, kind: "COMPANY" as const, role: "当前账号" };
    const legacy = { ...before, accountCode: "", canOpen: false, workspaces: [current] };
    vi.spyOn(api, "fetchCurrentUser").mockResolvedValue(initialUser);
    vi.mocked(api.fetchWorkspaceHome).mockResolvedValue(legacy);
    useTenantStore.getState().clear();
    await useAuthStore.getState().bootstrap();
    expect(useAuthStore.getState().bootstrapError).toBe("");
    expect(useTenantStore.getState().home).toEqual(legacy);
    await expect(switchTeam()).rejects.toThrow("本人");
    expect(api.switchWorkspace).not.toHaveBeenCalled();
  });

  it("clears the mounted view when the current grant changes after login", async () => {
    queryClient.setQueryData(["old"], "restricted");
    vi.mocked(api.fetchWorkspaceHome).mockResolvedValue({
      ...before, workspaces: [{ ...personal, version: "p-v2" }]
    });
    await expect(useAuthStore.getState().refreshWorkspaces()).rejects.toThrow("权限已变化");
    expect(queryClient.getQueryData(["old"])).toBeUndefined();
    expect(useAuthStore.getState().retiring).toBe(true);
    expect(useTenantStore.getState().current).toBeNull();
    expect(session.replaceWorkspaceDocument).toHaveBeenCalledWith("/dashboard");
  });

  it("rejects the old platform-to-customer switch and excludes a forged business listing", async () => {
    const operator = { ...initialUser, tenantId: 1, tenantCode: "platform", permissions: ["*"] };
    useAuthStore.setState({ currentUser: operator });
    useTenantStore.getState().syncWithUser(operator, { ...before, operator: true, workspaces: [platform, team] });
    expect(useTenantStore.getState().home?.workspaces).toEqual([platform]);
    await expect(switchTeam()).rejects.toThrow("本人");
    expect(api.switchWorkspace).not.toHaveBeenCalled();
    expect(useTenantStore.getState().currentTenant.code).toBe("platform");
  });

  it("rejects a cross-account, wrong-tenant or stale membership receipt", async () => {
    const original = queryClient.setQueryData(["old"], { sameId: 7 });
    for (const result of [
      { ...after, accountCode: "someone-else" }, before,
      { ...after, workspaces: [{ ...team, current: true, version: "t-v2" }] }
    ]) {
      vi.mocked(api.fetchWorkspaceHome).mockResolvedValueOnce(result);
      await expect(switchTeam()).rejects.toThrow();
      expect(entries.get("sb-access-token")).toBe("original");
      expect(entries.get("sb-refresh-token")).toBe("renew");
      expect(queryClient.getQueryData(["old"])).toBe(original);
      expect(useTenantStore.getState().current).toEqual(personal);
    }
    expect(session.replaceWorkspaceDocument).not.toHaveBeenCalled();
  });

  it("keeps the source session on a lost response or MFA prompt", async () => {
    vi.mocked(api.switchWorkspace).mockRejectedValueOnce({ response: { data: { code: "AUTH_MFA_REQUIRED" } } });
    await expect(switchTeam()).rejects.toMatchObject({ response: { data: { code: "AUTH_MFA_REQUIRED" } } });
    vi.mocked(api.verifyWorkspaceUser).mockRejectedValueOnce(new Error("network"));
    await expect(useAuthStore.getState().switchTenant("t1", "123456")).rejects.toThrow("network");
    expect(api.switchWorkspace).toHaveBeenLastCalledWith({ workspacePublicId: "t1", version: "t-v1", totpCode: "123456" });
    expect(useAuthStore.getState().token).toBe("original");
    expect(useAuthStore.getState().switching).toBe(false);
  });

  it("prevents duplicate switches and a late cross-tab commit", async () => {
    const first = switchTeam();
    const second = switchTeam();
    entries.set("sb-access-token", "winner");
    await expect(second).rejects.toThrow("正在切换");
    await expect(first).rejects.toThrow("其他页面");
    expect(api.switchWorkspace).toHaveBeenCalledTimes(1);
    expect(entries.get("sb-access-token")).toBe("winner");
  });

  it("drops old tabs, delayed menus and old session signals on storage events", async () => {
    let finish!: (menus: (typeof today)[]) => void;
    vi.mocked(fetchCurrentIamMenus).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const older = useMenuStore.getState().bootstrap(true);
    const signal = session.sessionSignal();
    entries.set("sb-access-token", "other-tab");
    entries.set("sb-menus-v1::studio:10", "stale");
    entries.set("re_advisor_card_10", "stale");
    window.dispatchEvent(new StorageEvent("storage", { key: "sb-access-token", newValue: "other-tab" }));
    finish([today]);
    await older;
    expect(signal.aborted).toBe(true);
    expect(session.replaceWorkspaceDocument).toHaveBeenCalledWith("/dashboard");
    expect(useMenuStore.getState().rawMenus).toEqual([]);
    expect(useTenantStore.getState().current).toBeNull();
    expect(entries.get("sb-access-token")).toBe("other-tab");
    expect(entries.has("sb-menus-v1::studio:10")).toBe(false);
    expect(entries.has("re_advisor_card_10")).toBe(false);
  });

  it("does not hydrate offline data when workspace validation fails, then rechecks on retry", async () => {
    const hydrate = vi.spyOn(persistence, "activatePersistedQueryCache").mockResolvedValue(false);
    vi.spyOn(api, "fetchCurrentUser").mockResolvedValue(initialUser);
    vi.mocked(api.fetchWorkspaceHome).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(before);
    entries.set("sb-current-user", JSON.stringify(initialUser));
    await useAuthStore.getState().bootstrap();
    expect(hydrate).not.toHaveBeenCalled();
    expect(useAuthStore.getState().currentUser).toBeNull();
    expect(useAuthStore.getState().bootstrapError).toMatch(/核验/);
    await useAuthStore.getState().bootstrap();
    expect(useAuthStore.getState().currentUser).toEqual(initialUser);
    expect(hydrate).toHaveBeenCalledWith(expect.stringContaining("p-v1"));
  });
});

describe("granted menu and deep link boundaries", () => {
  it("requires exactly one current membership and excludes platform spaces in business views", () => {
    expect(() => validateHome(initialUser, { ...before, workspaces: [personal, personal] })).toThrow();
    expect(validateHome(initialUser, { ...before, workspaces: [personal, { ...platform, current: false }] }).workspaces).toEqual([personal]);
  });

  it("only lands on granted pages and rejects hard-coded or hidden business routes", () => {
    const projects = { ...today, routePath: "/apps/real_estate/projects/list" };
    expect(pilotLanding([projects, today])).toEqual(today.routePath);
    expect(pilotLanding([{ ...today, visible: false }])).toBeUndefined();
    expect(allowedWorkspacePath(personal, [projects], projects.routePath + "/21")).toBe(true);
    for (const denied of ["/tenant", "/workflow", "/iam", "/apps/real_estate/team/roster", "/screen", "/real-estate-screen"]) {
      expect(allowedWorkspacePath(personal, [today], denied)).toBe(false);
    }
    expect(allowedWorkspacePath(team, [today], projects.routePath)).toBe(false);
    expect(allowedWorkspacePath(platform, [today], today.routePath!)).toBe(false);
    expect(allowedWorkspacePath(platform, [today], "/apps/%72eal_estate/work/today")).toBe(false);
    expect(allowedWorkspacePath(platform, [today], "/APPS/REAL_ESTATE/work/today")).toBe(false);
    expect(allowedWorkspacePath(platform, [today], "/crm/customers")).toBe(false);
    expect(allowedWorkspaceMenu(platform, today)).toBe(false);
    expect(allowedWorkspaceMenu(personal, { ...today, routePath: "/apps/real_estate/oa/approvals" })).toBe(false);

    const company = { ...personal, kind: "COMPANY" as const, role: "销售顾问" };
    expect(allowedWorkspacePath(company, [today], today.routePath!)).toBe(true);
    expect(allowedWorkspacePath(company, [today], "/apps/real_estate/funds/receipts")).toBe(false);
    expect(allowedWorkspacePath(company, [today], "/iam")).toBe(false);
    expect(allowedWorkspacePath(company, [today], "/real-estate-screen")).toBe(false);
    const analyticsMenu = { ...today, routePath: "/apps/real_estate/analytics/rankings" };
    expect(allowedWorkspacePath(company, [today, analyticsMenu], "/real-estate-screen")).toBe(true);
    const iamLeaf = { ...today, appCode: "iam", routePath: "/iam/accounts" };
    const fileLeaf = { ...today, appCode: "file", routePath: "/file/upload" };
    expect(allowedWorkspacePath(company, [today, iamLeaf, fileLeaf], "/iam")).toBe(true);
    expect(allowedWorkspacePath(company, [today, iamLeaf, fileLeaf], "/file/download-center")).toBe(true);
    expect(allowedWorkspacePath(company, [today, iamLeaf, fileLeaf], "/audit")).toBe(false);
  });
});
