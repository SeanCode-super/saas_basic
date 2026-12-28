import type { AuthCurrentUser, AuthLoginResponse } from "@saas-basics/core-sdk/api/auth";
export const TOKEN_KEY = "sb-access-token";
export const REFRESH_KEY = "sb-refresh-token";
const USER_KEY = "sb-current-user";
let controller = new AbortController();

export function sessionSignal() {
  return controller.signal;
}

export function readSessionKey(key: string) {
  return typeof localStorage !== "undefined" ? localStorage.getItem(key) ?? "" : "";
}

export function assertCurrentSession(token: string) {
  if (controller.signal.aborted || (typeof localStorage !== "undefined" && token !== readSessionKey(TOKEN_KEY))) {
    throw new Error("其他页面已变更登录状态，请刷新后重试");
  }
}

export function persistUser(user: AuthCurrentUser) {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function writeSession(session: AuthLoginResponse) {
  // Publish the token last. A storage event in another tab must see the complete receipt.
  const previous = [readSessionKey(REFRESH_KEY), readSessionKey(USER_KEY)];
  try {
    persistUser(session.currentUser);
    if (session.refreshToken) localStorage.setItem(REFRESH_KEY, session.refreshToken);
    else localStorage.removeItem(REFRESH_KEY);
    localStorage.setItem(TOKEN_KEY, session.accessToken);
  } catch {
    [REFRESH_KEY, USER_KEY].forEach((key, index) => {
      if (previous[index]) localStorage.setItem(key, previous[index]);
      else localStorage.removeItem(key);
    });
    throw new Error("浏览器无法保存登录信息，请检查存储空间后重试");
  }
}

export function removeSession() {
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(TOKEN_KEY);
}

export function commitExclusively<T>(token: string, action: () => T): Promise<T> {
  const commit = () => {
    assertCurrentSession(token);
    return action();
  };
  return navigator.locks ? navigator.locks.request("sb-workspace-session", commit) : Promise.resolve(commit());
}

export function abortSession(retire: boolean) {
  controller.abort();
  if (!retire) controller = new AbortController();
}

export function replaceWorkspaceDocument(path: string) {
  // A new document also drops plugin-owned stores, KeepAlive outlets and open stream readers.
  window.location.replace(path);
}
