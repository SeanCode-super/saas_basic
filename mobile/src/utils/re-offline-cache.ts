import Taro from "@tarojs/taro";
import { getMobileTenantId, getMobileUserRaw } from "@/services/request";
import { operationId } from "./operation-id";

const PREFIX = "re_offline_snapshot_v3:";

export interface FieldDraft {
  draftKey: string;
  draftType: "VISIT_FEEDBACK" | "FOLLOW_UP";
  targetId: number;
  clientVersion: number;
  localPayloadJson: string;
}

export interface ReOfflineSnapshot {
  drafts?: FieldDraft[];
  tenantId: number;
  userId: number;
  savedAt: string;
  plans: any[];
  visits: any[];
  units: any[];
  opportunities?: Array<{ id: number; title: string; version: number }>;
  projects?: Array<{ id: number; projectName: string; saleMode?: string; inventoryFreshnessHours?: number }>;
  projectSavedAt?: Record<string, string>;
}

export function resolveActiveReUserIdentity(): { tenantId: number; userId: number } | null {
  try {
    const user = getMobileUserRaw<Record<string, any>>();
    const tenantId = Number(user?.tenantId ?? getMobileTenantId() ?? 0);
    const userId = Number(user?.userId ?? user?.id ?? 0);
    if (tenantId > 0 && userId > 0) {
      return { tenantId, userId };
    }
  } catch {
    return null;
  }
  return null;
}

function readSnapshotRaw(key: string): ReOfflineSnapshot | null {
  try {
    const raw = Taro.getStorageSync(key);
    if (!raw) return null;
    return (typeof raw === "string" ? JSON.parse(raw) : raw) as ReOfflineSnapshot;
  } catch {
    return null;
  }
}

function writeSnapshotRaw(key: string, value: ReOfflineSnapshot): void {
  try {
    Taro.setStorageSync(key, JSON.stringify(value));
  } catch {
    // ignore quota error
  }
}

export function loadReOfflineSnapshot(tenantId: number, userId: number): ReOfflineSnapshot | null {
  if (!(tenantId > 0 && userId > 0)) return null;
  return readSnapshotRaw(`${PREFIX}${tenantId}:${userId}`);
}

export async function saveReOfflineSnapshot(
  snapshot: Omit<ReOfflineSnapshot, "units"> & { units?: any[] }
): Promise<void> {
  if (!(snapshot.tenantId > 0 && snapshot.userId > 0)) return;
  const key = `${PREFIX}${snapshot.tenantId}:${snapshot.userId}`;
  const current = loadReOfflineSnapshot(snapshot.tenantId, snapshot.userId) || {
    tenantId: snapshot.tenantId,
    userId: snapshot.userId,
    savedAt: new Date().toISOString(),
    drafts: [],
    plans: [],
    visits: [],
    units: []
  };
  Object.assign(current, snapshot, {
    drafts: snapshot.drafts ?? current.drafts ?? [],
    units: snapshot.units ?? current.units ?? []
  });
  writeSnapshotRaw(key, current);
}

export function wipeReOfflineSnapshotsOnRevoke(tenantId?: number, userId?: number): void {
  try {
    if (tenantId !== undefined && userId !== undefined) {
      Taro.removeStorageSync(`${PREFIX}${tenantId}:${userId}`);
      return;
    }
    const info = Taro.getStorageInfoSync();
    for (const k of info.keys || []) {
      if (k.startsWith(PREFIX) || k.startsWith("re_offline_snapshot_")) {
        Taro.removeStorageSync(k);
      }
    }
  } catch {
    // ignore
  }
}

export async function saveFieldDraft(
  tenantId: number,
  userId: number,
  fields: Omit<FieldDraft, "draftKey">
): Promise<FieldDraft> {
  if (!(tenantId > 0 && userId > 0)) throw new Error("尚未登录或设备存储不可用");
  const key = `${PREFIX}${tenantId}:${userId}`;
  const current = loadReOfflineSnapshot(tenantId, userId) || {
    tenantId,
    userId,
    savedAt: new Date().toISOString(),
    drafts: [],
    plans: [],
    visits: [],
    units: []
  };
  const drafts = current.drafts ?? [];
  if (drafts.length >= 100) throw new Error("已保存100份草稿，请联网同步后再录入");
  const draft: FieldDraft = { ...fields, draftKey: operationId().replace(/-/g, "") };
  current.drafts = [...drafts, draft];
  writeSnapshotRaw(key, current);
  return draft;
}

export async function removeFieldDraft(tenantId: number, userId: number, draftKey: string): Promise<void> {
  const current = loadReOfflineSnapshot(tenantId, userId);
  if (!current?.drafts?.some((d) => d.draftKey === draftKey)) return;
  current.drafts = current.drafts.filter((d) => d.draftKey !== draftKey);
  writeSnapshotRaw(`${PREFIX}${tenantId}:${userId}`, current);
}

export async function saveOfflineRoomList(
  tenantId: number,
  userId: number,
  project: any,
  rows: any[]
): Promise<void> {
  if (!(tenantId > 0 && userId > 0)) return;
  const key = `${PREFIX}${tenantId}:${userId}`;
  const previous = loadReOfflineSnapshot(tenantId, userId) || {
    tenantId,
    userId,
    savedAt: new Date().toISOString(),
    drafts: [],
    plans: [],
    visits: [],
    units: []
  };
  const catalog = [
    {
      id: project.id,
      projectName: project.projectName,
      saleMode: project.saleMode,
      inventoryFreshnessHours: project.inventoryFreshnessHours
    },
    ...(previous.projects || []).filter((p) => p.id !== project.id)
  ].slice(0, 8);
  const savedIds = new Set(catalog.map((p) => p.id));
  const current = rows.slice(0, 200).map((room) => ({
    id: room.id,
    projectId: project.id,
    unitLabel: room.unitLabel,
    buildingCode: room.buildingCode,
    unitNo: room.unitNo,
    roomNo: room.roomNo,
    unitStatus: room.unitStatus,
    productType: room.productType,
    layoutText: room.layoutText,
    areaSqm: room.areaSqm,
    totalPrice: room.totalPrice,
    externalConflictFlag: room.externalConflictFlag,
    lastVerifiedAt: room.lastVerifiedAt
  }));
  const rooms = [...(previous.units || []).filter((u) => u.projectId !== project.id && savedIds.has(u.projectId)), ...current];
  const stamps = Object.fromEntries(
    catalog.map((p) => [
      String(p.id),
      p.id === project.id ? new Date().toISOString() : previous.projectSavedAt?.[String(p.id)] || previous.savedAt
    ])
  );
  Object.assign(previous, { projects: catalog, units: rooms, projectSavedAt: stamps });
  writeSnapshotRaw(key, previous);
}

export function isOfflineNetworkError(error: any): boolean {
  return /network|timeout|request:fail|offline|网络连接/i.test(error?.errMsg || error?.message || "");
}
