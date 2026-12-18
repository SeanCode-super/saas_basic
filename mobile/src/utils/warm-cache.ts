import Taro from "@tarojs/taro";
import { getMobileToken, getMobileUserRaw } from "@/services/request";
import { wipeReOfflineSnapshotsOnRevoke } from "./re-offline-cache";

const prefix = "TIANSHU_WARM_";
let generation = 0;

function currentUser() {
  return getMobileUserRaw<Record<string, any>>();
}

function scopedKey(key: string): string | null {
  const user = currentUser();
  const userId = user?.userId ?? user?.id;
  if (!user?.tenantId || !userId || !getMobileToken()) return null;
  return `${prefix}v2:${user.tenantId}:${userId}:${key}`;
}

export function sessionGeneration(): number {
  return generation;
}

export function clearBusinessCache(): void {
  try {
    const info = Taro.getStorageInfoSync();
    for (const key of info.keys || []) {
      if (key.startsWith(prefix)) Taro.removeStorageSync(key);
    }
  } catch {
    // ignore
  }
}

export function bumpSessionGeneration(): void {
  generation++;
  wipeReOfflineSnapshotsOnRevoke();
  clearBusinessCache();
}

export function getCachedData<T>(key: string, fallback: T): T {
  const storageKey = scopedKey(key);
  if (!storageKey) return fallback;
  try {
    const raw = Taro.getStorageSync(storageKey);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function setCachedData<T>(key: string, data: T): void {
  const storageKey = scopedKey(key);
  if (!storageKey) return;
  try {
    if (data === null || data === undefined) {
      Taro.removeStorageSync(storageKey);
    } else {
      Taro.setStorageSync(storageKey, JSON.stringify(data));
    }
  } catch {
    // ignore storage quota errors
  }
}
