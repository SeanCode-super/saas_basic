import Taro from "@tarojs/taro";
import type { MobileUser } from "@/services/api";
import { getMobileApiOrigin, getMobileLoginEpoch, getMobileToken, getMobileUserRaw, requestFence } from "@/services/request";
import { currentMobileWorkspace, type Workspace, type WorkspaceHome } from "@/services/workspaces";
import { operationId } from "./operation-id";
import { getReRoleId } from "./re-navigation";
import { seal, unseal } from "./re-device-vault";
import { memberScope, offlineScope, offlineUntil, sameDraft, validOfflineTime } from "./workspace-policy";

const ROOT = "re_offline_";
const PREFIX = ROOT + "sealed_v4:";
const GRANT = PREFIX + "grant";
const CLOCK = PREFIX + "last-seen";
const SNAPSHOT = PREFIX + "snapshot:";
const storageError = "安全存储不可用，请检查设备空间并联网重试";
type Grant = { user: MobileUser; workspace: Workspace; issued: number; until: number; member: string; epoch: string };
let grant: Grant | undefined;
let grantRevision = 0;
let lastNow = 0;
let lastTick = 0;

export interface FieldDraft {
  draftKey: string;
  draftType: "VISIT_FEEDBACK" | "FOLLOW_UP";
  targetId: number;
  clientVersion: number;
  localPayloadJson: string;
}
export interface EditingDraft {
  type: FieldDraft["draftType"];
  targetId: number;
  clientVersion: number;
  date: string;
  form: string;
}

export interface ReOfflineSnapshot {
  drafts?: FieldDraft[];
  editing?: EditingDraft;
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

function environment() {
  return getMobileApiOrigin() || (typeof window !== "undefined" ? window.location.origin : "");
}
function binding() {
  return JSON.stringify([GRANT, environment(), getMobileLoginEpoch(), getMobileToken()]);
}
function remove(key: string) {
  try { Taro.removeStorageSync(key); } catch { /* unavailable storage is never used as a grant */ }
}
function clean(filter: (key: string) => boolean) {
  try {
    for (const key of Taro.getStorageInfoSync().keys || []) if (filter(key)) remove(key);
  } catch { /* no readable storage */ }
}

export function clearLegacyCaches() {
  clean((key) => (key.startsWith(ROOT) && !key.startsWith(PREFIX)) || key.startsWith("TIANSHU_WARM_") ||
    key === "saas_mobile_current_user");
}

export function suspendReOfflineSession() {
  grantRevision++;
  grant = undefined;
  remove(GRANT);
  remove(CLOCK);
}
export function wipeReOfflineSnapshotsOnRevoke() {
  suspendReOfflineSession();
  clean((key) => key.startsWith(ROOT));
}

function validTime(item: Grant) {
  try {
    const now = Date.now();
    const seen = Number(Taro.getStorageSync(CLOCK));
    const tick = globalThis.performance?.now?.() || 0;
    if (!validOfflineTime(item.issued, item.until, seen, now) || now < lastNow ||
        (lastTick && tick - lastTick > now - lastNow + 2_000)) return false;
    lastNow = now;
    lastTick = tick;
    if (now > seen) Taro.setStorageSync(CLOCK, now);
    return true;
  } catch {
    return false;
  }
}

export async function authorizeReOffline(user: MobileUser, workspace: Workspace, home: WorkspaceHome, start: number) {
  const check = requestFence();
  const revision = ++grantRevision;
  const member = memberScope(environment(), workspace, user);
  const until = offlineUntil(home, start);
  const keep = SNAPSHOT + JSON.stringify([member, workspace.version, workspace.role]).slice(0, -1) + ",";
  clean((key) => key.startsWith(SNAPSHOT + "[" + JSON.stringify(member) + ",") && !key.startsWith(keep));
  if (home.operator || workspace.kind === "PLATFORM" || !(until > Date.now())) {
    suspendReOfflineSession();
    return;
  }
  const next: Grant = { user, workspace, issued: start, until, member, epoch: getMobileLoginEpoch() };
  try {
    const cipher = await seal(next, binding());
    check();
    if (revision !== grantRevision) return;
    Taro.setStorageSync(GRANT, cipher);
    Taro.setStorageSync(CLOCK, Date.now());
    grant = next;
    lastNow = Date.now();
    lastTick = globalThis.performance?.now?.() || 0;
  } catch {
    check();
    if (revision === grantRevision) suspendReOfflineSession();
  }
}

// Only an authenticated, unexpired grant for this device and session may
// survive a network failure. Server refusals never take this path.
export async function resumeReOffline() {
  const check = requestFence();
  const revision = ++grantRevision;
  try {
    const value = Taro.getStorageSync(GRANT);
    if (!value) return null;
    const restored = await unseal<Grant>(value, binding());
    check();
    if (revision !== grantRevision || value !== Taro.getStorageSync(GRANT)) return null;
    if (restored.epoch !== getMobileLoginEpoch() || !validTime(restored) ||
        restored.member !== memberScope(environment(), restored.workspace, restored.user)) {
      wipeReOfflineSnapshotsOnRevoke();
      return null;
    }
    grant = restored;
    return restored;
  } catch {
    check();
    if (revision === grantRevision) wipeReOfflineSnapshotsOnRevoke();
    return null;
  }
}

export function resolveActiveReUserIdentity() {
  const user = getMobileUserRaw<MobileUser>();
  const ws = currentMobileWorkspace();
  const userId = user?.userId ?? user?.id;
  if (!user?.tenantId || !userId || !ws || String(user.tenantId) !== String(ws.tenantId) || ws.kind === "PLATFORM") return null;
  return { tenantId: user.tenantId, userId, workspacePublicId: ws.workspacePublicId, version: ws.version };
}

export function hasOfflineGrant() {
  if (!grant || grant.epoch !== getMobileLoginEpoch() || !currentMobileWorkspace() || !getMobileToken()) return false;
  if (!validTime(grant)) {
    wipeReOfflineSnapshotsOnRevoke();
    Taro.eventCenter.trigger("re-offline-expired");
    return false;
  }
  return true;
}

function context(tenantId: number, userId: number) {
  const actor = resolveActiveReUserIdentity();
  const current = currentMobileWorkspace();
  if (!actor || !current || !grant || !hasOfflineGrant() ||
      String(actor.tenantId) !== String(tenantId) || String(actor.userId) !== String(userId) ||
      actor.workspacePublicId !== grant.workspace.workspacePublicId || actor.version !== grant.workspace.version ||
      grant.member !== memberScope(environment(), current, grant.user)) return null;
  return { key: SNAPSHOT + offlineScope(grant.member, current, getReRoleId()), until: grant.until };
}

type Saved = { value: ReOfflineSnapshot; issued: number; until: number };
async function decode(raw: string, key: string) {
  if (!raw) return null;
  const saved = await unseal<Saved>(raw, key);
  if (!validOfflineTime(saved.issued, saved.until, saved.issued, Date.now())) {
    if (Taro.getStorageSync(key) === raw) remove(key);
    return null;
  }
  return saved.value;
}

export async function loadReOfflineSnapshot(tenantId: number, userId: number): Promise<ReOfflineSnapshot | null> {
  const ctx = context(tenantId, userId);
  if (!ctx) return null;
  try {
    const result = await decode(Taro.getStorageSync(ctx.key), ctx.key);
    return context(tenantId, userId)?.key === ctx.key ? result : null;
  } catch { return null; }
}

// Serialize edits, snapshot refreshes and acknowledgements. Re-read on
// contention so independent tabs cannot silently discard a newer draft.
let changes = Promise.resolve();
function mutate<T>(tenantId: number, userId: number, edit: (data: ReOfflineSnapshot) => T) {
  const ctx = context(tenantId, userId);
  if (!ctx) return Promise.reject<T>(new Error("离线授权不可用，请联网重试"));
  const check = requestFence();
  const update = async () => {
    for (let attempt = 0; attempt < 4; attempt++) {
      check();
      const raw = Taro.getStorageSync(ctx.key);
      const value = await decode(raw, ctx.key) || {
        tenantId, userId, savedAt: new Date().toISOString(), drafts: [], plans: [], visits: [], units: []
      };
      const result = edit(value);
      const cipher = await seal({ value, issued: Date.now(), until: ctx.until }, ctx.key);
      check();
      if (context(tenantId, userId)?.key !== ctx.key) throw new Error("空间授权已变更，未保存");
      if (raw !== Taro.getStorageSync(ctx.key)) continue;
      try {
        Taro.setStorageSync(ctx.key, cipher);
        if (Taro.getStorageSync(ctx.key) === cipher) return result;
      } catch { throw new Error(storageError); }
    }
    throw new Error("草稿有其他修改，请重新核对");
  };
  const run = changes.then(async () => {
    if (globalThis.navigator?.locks) return await navigator.locks.request(ctx.key, update);
    return await update();
  });
  changes = run.then(() => undefined, () => undefined);
  return run;
}

export async function saveReOfflineSnapshot(snapshot: Pick<ReOfflineSnapshot, "tenantId" | "userId" | "savedAt" | "plans" | "visits" | "opportunities">) {
  await mutate(snapshot.tenantId, snapshot.userId, (current) => {
    Object.assign(current, snapshot);
  });
}

export function saveEditingDraft(tenantId: number, userId: number, editing?: EditingDraft) {
  return mutate(tenantId, userId, (current) => { current.editing = editing; });
}

export async function saveFieldDraft(tenantId: number, userId: number, fields: Omit<FieldDraft, "draftKey">): Promise<FieldDraft> {
  return mutate(tenantId, userId, (current) => {
    const drafts = current.drafts ?? [];
    const duplicate = drafts.find((draft) => sameDraft(draft, fields));
    if (current.editing?.type === fields.draftType && current.editing.targetId === fields.targetId) delete current.editing;
    if (duplicate) return duplicate;
    if (drafts.length >= 100) throw new Error("已保存100份草稿，请联网同步后再录入");
    const draft = { ...fields, draftKey: operationId().replace(/-/g, "") };
    current.drafts = [...drafts, draft];
    return draft;
  });
}

export function removeFieldDraft(tenantId: number, userId: number, draftKey: string) {
  return mutate(tenantId, userId, (current) => {
    current.drafts = current.drafts?.filter((draft) => draft.draftKey !== draftKey);
  });
}

export async function saveOfflineRoomList(tenantId: number, userId: number, project: any, rows: any[]) {
  await mutate(tenantId, userId, (previous) => {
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
  });
}
export function isOfflineNetworkError(error: any): boolean {
  return !error?.statusCode && /network|timeout|request:fail|offline|网络连接|failed to fetch|load failed/i.test(error?.errMsg || error?.message || "");
}
