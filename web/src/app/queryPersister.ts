import { dehydrate, hydrate, type DehydratedState } from "@tanstack/react-query";
import { queryClient } from "./queryClient";

const DB_NAME = "tianshu_swr_cache_v1";
const STORE_NAME = "snapshots";
const MAX_AGE_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_ENTRIES = 160;
const SAVE_DEBOUNCE_MS = 550;

const BLOCKED_KEY_PARTS = new Set([
  "auth",
  "captcha",
  "login",
  "password",
  "sessions",
  "online-sessions",
  "transport-security",
  "transport-keys",
  "stream",
  "sse",
  "health",
  "threads",
  "build-logs",
  "logs"
]);

interface PersistedEnvelope {
  scope: string;
  updatedAt: number;
  state: DehydratedState;
}

let activeScope = "";
let cacheRevision = 0;
let saveTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
let subscribed = false;
let dbPromise: Promise<IDBDatabase | null> | null = null;

function canUseIndexedDb(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function openDb(): Promise<IDBDatabase | null> {
  if (!canUseIndexedDb()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "scope" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function shouldPersistQueryKey(queryKey: readonly unknown[]): boolean {
  if (!Array.isArray(queryKey) || queryKey.length === 0) return false;
  for (const part of queryKey) {
    if (typeof part === "string" && BLOCKED_KEY_PARTS.has(part.toLowerCase())) {
      return false;
    }
  }
  return true;
}

async function readSnapshot(scope: string): Promise<PersistedEnvelope | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(scope);
      req.onsuccess = () => resolve((req.result as PersistedEnvelope | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeSnapshot(envelope: PersistedEnvelope): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(envelope);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function deleteSnapshot(scope: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(scope);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function flushPersistNow() {
  if (!activeScope || !canUseIndexedDb()) return;
  const scope = activeScope;
  try {
    const dehydrated = dehydrate(queryClient, {
      shouldDehydrateQuery: (q) =>
        q.state.status === "success" &&
        q.state.data !== undefined &&
        shouldPersistQueryKey(q.queryKey)
    });

    // Keep only most recently updated entries and strip any non-cloneable values safely
    const sorted = [...dehydrated.queries]
      .sort((a, b) => (b.state.dataUpdatedAt ?? 0) - (a.state.dataUpdatedAt ?? 0))
      .slice(0, MAX_ENTRIES);

    const safeQueries: DehydratedState["queries"] = [];
    for (const q of sorted) {
      try {
        // Ensure JSON-serializable & compact (< 256 KB per entry)
        const serialized = JSON.stringify(q.state.data);
        if (serialized && serialized.length <= 256 * 1024) {
          safeQueries.push({
            ...q,
            state: {
              ...q.state,
              data: JSON.parse(serialized)
            }
          });
        }
      } catch {
        // skip non-serializable query entries
      }
    }

    if (safeQueries.length === 0) return;

    void writeSnapshot({
      scope,
      updatedAt: Date.now(),
      state: {
        mutations: [],
        queries: safeQueries
      }
    });
  } catch {
    // ignore serialization/storage errors
  }
}

function schedulePersist() {
  if (!activeScope || !canUseIndexedDb()) return;
  if (saveTimer) globalThis.clearTimeout(saveTimer);
  saveTimer = globalThis.setTimeout(() => {
    saveTimer = null;
    flushPersistNow();
  }, SAVE_DEBOUNCE_MS);
}

function ensureSubscribed() {
  if (subscribed || !canUseIndexedDb()) return;
  subscribed = true;
  queryClient.getQueryCache().subscribe((event) => {
    if (event.type === "updated" && event.query.state.status === "success") {
      schedulePersist();
    }
  });
  window.addEventListener("pagehide", () => {
    if (saveTimer) {
      globalThis.clearTimeout(saveTimer);
      saveTimer = null;
    }
    flushPersistNow();
  });
}

export function buildCacheScope(tenantCode?: string | null, userId?: number | null): string {
  if (!userId) return "";
  const code = (tenantCode || "platform").trim().toLowerCase();
  return `${code}:${userId}`;
}

/**
 * Hydrates the IndexedDB SWR cache for the given tenant+user scope into `queryClient`.
 * Safe, bounded (<=120ms wait), and strictly isolated by tenant & user.
 */
export async function activatePersistedQueryCache(scope: string): Promise<boolean> {
  if (!scope) return false;
  const revision = ++cacheRevision;
  activeScope = scope;
  ensureSubscribed();
  if (!canUseIndexedDb()) return false;

  const envelope = await Promise.race([
    readSnapshot(scope),
    new Promise<null>((resolve) => globalThis.setTimeout(() => resolve(null), 140))
  ]);

  if (revision !== cacheRevision || activeScope !== scope || !envelope || envelope.scope !== scope) return false;
  if (Date.now() - envelope.updatedAt > MAX_AGE_MS) {
    void deleteSnapshot(scope);
    return false;
  }

  try {
    hydrate(queryClient, envelope.state);
    return envelope.state.queries.length > 0;
  } catch {
    return false;
  }
}

/**
 * Flushes and clears the current user's persisted cache (called on logout or session invalidation).
 */
export function clearPersistedQueryCache(scope?: string): void {
  cacheRevision++;
  const target = scope || activeScope;
  if (saveTimer) {
    globalThis.clearTimeout(saveTimer);
    saveTimer = null;
  }
  activeScope = "";
  if (target && canUseIndexedDb()) {
    void deleteSnapshot(target);
  }
}
