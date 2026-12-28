import { getMobileLoginEpoch, getMobileToken, getMobileUserRaw, invalidateMobileRequests } from "@/services/request";
import { currentMobileWorkspace } from "@/services/workspaces";

let generation = 0;
const cache = new Map<string, unknown>();

function scopedKey(key: string): string | null {
  const user = getMobileUserRaw();
  const userId = user?.userId ?? user?.id;
  const ws = currentMobileWorkspace();
  if (!user?.tenantId || !userId || !getMobileToken() || !ws) return null;
  return JSON.stringify([getMobileLoginEpoch(), ws.workspacePublicId, ws.version, userId, generation, key]);
}

export function sessionGeneration(): number {
  return generation;
}

export function clearBusinessCache() {
  cache.clear();
}

export function bumpSessionGeneration() {
  generation++;
  invalidateMobileRequests();
  clearBusinessCache();
}

// This fast path is limited to the active session. Persistent business
// records go through the authenticated, encrypted offline vault.
export function getCachedData<T>(key: string, fallback: T): T {
  const scoped = scopedKey(key);
  return scoped && cache.has(scoped) ? cache.get(scoped) as T : fallback;
}

export function setCachedData<T>(key: string, data: T): void {
  const scoped = scopedKey(key);
  if (!scoped) return;
  if (data == null) cache.delete(scoped);
  else cache.set(scoped, data);
}
