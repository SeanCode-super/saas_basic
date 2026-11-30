/**
 * 移动端（B07/U22）弱网 AES-256-GCM 加密离线只读快照与撤权清理工具。
 * 隔离存储键按 tenantId:userId 绑定，认证失败或撤权离职时立即销毁本地敏感快照。
 */
import "./object-has-own.js";
import { withSecureRandom } from "./secure-random";
import { gcm } from "@noble/ciphers/aes.js";
import { sha256 } from "@noble/hashes/sha2.js";

const PREFIX = "re_offline_snapshot_v2:";
const DEVICE_SECRET_KEY = "re_offline_device_secret_v1";

export interface FieldDraft { draftKey:string; draftType:"VISIT_FEEDBACK"|"FOLLOW_UP"; targetId:number; clientVersion:number; localPayloadJson:string }
export interface ReOfflineSnapshot {
  drafts?: FieldDraft[];
  tenantId: number;
  userId: number;
  savedAt: string;
  plans: any[];
  visits: any[];
  units: any[];
  opportunities?: Array<{id:number;title:string;version:number}>;
  projects?: Array<{id:number;projectName:string;saleMode?:string;inventoryFreshnessHours?:number}>;
  projectSavedAt?: Record<string,string>;
}

function getStore(): Storage | null {
  if (typeof globalThis !== "undefined" && "localStorage" in globalThis && globalThis.localStorage) {
    return globalThis.localStorage;
  }
  if (typeof uni !== "undefined" && uni.getStorageSync) {
    return {
      getItem: (key:string) => uni.getStorageSync(key) || null,
      setItem: (key:string,value:string) => uni.setStorageSync(key,value),
      removeItem: (key:string) => uni.removeStorageSync(key),
      key: (index:number) => uni.getStorageInfoSync().keys[index] ?? null,
      get length() { return uni.getStorageInfoSync().keys.length; }
    } as Storage;
  }
  return null;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof btoa !== "function") return uni.arrayBufferToBase64(bytes.slice().buffer);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof atob !== "function") return new Uint8Array(uni.base64ToArrayBuffer(b64));
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function encodeText(value: string): Uint8Array {
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(value);
  const latin = encodeURIComponent(value).replace(/%([0-9A-F]{2})/g, (_, pair: string) => String.fromCharCode(parseInt(pair, 16)));
  return Uint8Array.from(latin, letter => letter.charCodeAt(0));
}

function decodeText(value: Uint8Array): string {
  if (typeof TextDecoder !== "undefined") return new TextDecoder().decode(value);
  return decodeURIComponent(Array.from(value, byte => "%" + byte.toString(16).padStart(2, "0")).join(""));
}

function deriveSnapshotKey(tenantId: number, userId: number, secret: string): Uint8Array {
  return sha256(encodeText(`re-offline-v2:${tenantId}:${userId}:${secret}`));
}

export function resolveActiveReUserIdentity(): { tenantId: number; userId: number } | null {
  try {
    if (typeof uni !== "undefined" && uni?.getStorageSync) {
      const data = uni.getStorageSync("sb_current_user");
      const user = typeof data === "string" ? JSON.parse(data) : data;
      const tenantRaw = uni.getStorageSync("sb_tenant_id");
      const tenantId = Number(user?.tenantId ?? tenantRaw ?? 0);
      const userId = Number(user?.userId ?? user?.id ?? 0);
      if (tenantId > 0 && userId > 0) {
        return { tenantId, userId };
      }
    }
  } catch {
    return null;
  }
  return null;
}

let revokeGeneration = 0;
const revokedAccounts = new Map<string, number>();

function changeSnapshot<T>(
  store: Storage, tenantId: number, userId: number, extraBytes: number,
  change: (current: ReOfflineSnapshot, extra: Uint8Array) => T
): T | Promise<T> {
  const account = tenantId + ":" + userId;
  const generation = revokeGeneration;
  const accountGeneration = revokedAccounts.get(account);
  return withSecureRandom(44 + extraBytes, entropy => {
    if (generation !== revokeGeneration || accountGeneration !== revokedAccounts.get(account)) {
      throw new Error("访问权限已变更，请重新打开工作台");
    }
    // The asynchronous WeChat callback must read the latest snapshot before changing it.
    const current = loadReOfflineSnapshot(tenantId, userId) || {
      tenantId, userId, savedAt: new Date().toISOString(), drafts: [], plans: [], visits: [], units: []
    };
    const result = change(current, entropy.subarray(44));
    const iv = entropy.subarray(0, 12);
    const secret = store.getItem(DEVICE_SECRET_KEY) || bytesToBase64(entropy.subarray(12, 44));
    const key = deriveSnapshotKey(tenantId, userId, secret);
    try {
      const sealed = gcm(key, iv).encrypt(encodeText(JSON.stringify(current)));
      const packed = new Uint8Array(iv.length + sealed.length);
      packed.set(iv);
      packed.set(sealed, iv.length);
      if (!store.getItem(DEVICE_SECRET_KEY)) store.setItem(DEVICE_SECRET_KEY, secret);
      store.setItem(PREFIX + account, "v2.gcm." + bytesToBase64(packed));
    } finally {
      key.fill(0);
    }
    return result;
  });
}

export function saveReOfflineSnapshot(snapshot: Omit<ReOfflineSnapshot, "units"> & {units?: any[]}) {
  if (!(snapshot.tenantId > 0 && snapshot.userId > 0)) return;
  const store = getStore();
  if (!store) return;
  return changeSnapshot(store, snapshot.tenantId, snapshot.userId, 0, current => {
    Object.assign(current, snapshot, {drafts: snapshot.drafts ?? current.drafts ?? [], units: snapshot.units ?? current.units});
  });
}

export function loadReOfflineSnapshot(tenantId: number, userId: number): ReOfflineSnapshot | null {
  if (!tenantId || tenantId <= 0 || !userId || userId <= 0) {
    return null;
  }
  const store = getStore();
  if (!store) return null;
  const raw = store.getItem(`${PREFIX}${tenantId}:${userId}`);
  if (!raw || !raw.startsWith("v2.gcm.")) return null;
  try {
    const packed = base64ToBytes(raw.slice("v2.gcm.".length));
    if (packed.length <= 12) return null;
    const iv = packed.slice(0, 12);
    const sealed = packed.slice(12);
    const secret = store.getItem(DEVICE_SECRET_KEY);
    if (!secret) return null;
    const key = deriveSnapshotKey(tenantId, userId, secret);
    try {
      return JSON.parse(decodeText(gcm(key, iv).decrypt(sealed)));
    } finally {
      key.fill(0);
    }
  } catch {
    return null;
  }
}

export function wipeReOfflineSnapshotsOnRevoke(tenantId?: number, userId?: number): void {
  const store = getStore();
  if (!store) return;
  if (tenantId !== undefined && userId !== undefined) {
    const account = tenantId + ":" + userId;
    revokedAccounts.set(account, (revokedAccounts.get(account) || 0) + 1);
    store.removeItem(PREFIX + account);
    return;
  }
  revokeGeneration++;
  revokedAccounts.clear();
  store.removeItem(DEVICE_SECRET_KEY);
  for (let i = store.length - 1; i >= 0; i--) {
    const k = store.key(i);
    if (k && (k.startsWith(PREFIX) || k.startsWith("re_offline_snapshot_v1:"))) {
      store.removeItem(k);
    }
  }
}

export function saveFieldDraft(tenantId:number, userId:number, fields:Omit<FieldDraft,"draftKey">) {
  const store = getStore();
  if (!store || !(tenantId > 0 && userId > 0)) throw new Error("尚未登录或设备存储不可用");
  return changeSnapshot(store, tenantId, userId, 16, (current, bytes) => {
    const drafts = current.drafts ?? [];
    if (drafts.length >= 100) throw new Error("已保存100份草稿，请联网同步后再录入");
    const draft = {...fields, draftKey:Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("")};
    current.drafts = [...drafts, draft];
    return draft;
  });
}

export function removeFieldDraft(tenantId:number, userId:number, key:string) {
  const store = getStore();
  if (!store || !loadReOfflineSnapshot(tenantId, userId)?.drafts?.some(d => d.draftKey === key)) return;
  return changeSnapshot(store, tenantId, userId, 0, current => {
    current.drafts = (current.drafts ?? []).filter(d => d.draftKey !== key);
  });
}

export function saveOfflineRoomList(tenantId:number, userId:number, project:any, rows:any[]) {
  const store = getStore();
  if (!store || !(tenantId > 0 && userId > 0)) return;
  return changeSnapshot(store, tenantId, userId, 0, previous => {
    const catalog=[{id:project.id,projectName:project.projectName,saleMode:project.saleMode,inventoryFreshnessHours:project.inventoryFreshnessHours},
      ...(previous.projects || []).filter(p=>p.id!==project.id)].slice(0,8);
    const savedIds=new Set(catalog.map(p=>p.id));
    const current=rows.slice(0,200).map(room=>({id:room.id,projectId:project.id,unitLabel:room.unitLabel,buildingCode:room.buildingCode,
      unitNo:room.unitNo,roomNo:room.roomNo,unitStatus:room.unitStatus,productType:room.productType,layoutText:room.layoutText,areaSqm:room.areaSqm,
      totalPrice:room.totalPrice,externalConflictFlag:room.externalConflictFlag,lastVerifiedAt:room.lastVerifiedAt}));
    const rooms=[...previous.units.filter(u=>u.projectId!==project.id && savedIds.has(u.projectId)),...current];
    const stamps=Object.fromEntries(catalog.map(p=>[String(p.id),p.id===project.id?new Date().toISOString():previous.projectSavedAt?.[String(p.id)] || previous.savedAt]));
    Object.assign(previous, {projects:catalog, units:rooms, projectSavedAt:stamps});
  });
}

export function isOfflineNetworkError(error:any):boolean {
  return /network|timeout|request:fail|offline|网络连接/i.test(error?.errMsg || error?.message || "");
}
