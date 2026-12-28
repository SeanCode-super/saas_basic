import Taro from "@tarojs/taro";
import { useAuthStore } from "@/stores/auth";
import { apiSyncFieldDraft } from "@/services/real-estate";
import { request, requestFence } from "@/services/request";
import { currentMobileWorkspace, hasWorkspaceMembership } from "@/services/workspaces";
import { estateViewScope, hasReAction } from "./re-navigation";
import { draftAck, sameDraft } from "./workspace-policy";
import { operationId } from "./operation-id";
import {
  type FieldDraft, hasOfflineGrant, isOfflineNetworkError, loadReOfflineSnapshot, removeFieldDraft,
  resolveActiveReUserIdentity, saveFieldDraft
} from "./re-offline-cache";

const inFlight = new Map<string, Promise<string>>();
const volatile = new Map<string, FieldDraft>();

// H5 can retry a timed-out write across restarts using the encrypted queue.
// Devices lacking a secure key may submit online only, retaining the same
// operation number for retries in the current session.
export function clearVolatileDrafts() {
  volatile.clear();
  inFlight.clear();
}

async function authorize(scope: string) {
  const check = requestFence();
  await useAuthStore.getState().refreshUser();
  check();
  if (scope !== estateViewScope() || !hasReAction("followup")) throw new Error("空间或跟进权限已变更");
  if (await request<boolean>({ url: "/api/real-estate/access", silent: true }) !== true) {
    Taro.eventCenter.trigger("estate-access-lost", "permission");
    throw new Error("当前空间未授权房产业务");
  }
  check();
  if (scope !== estateViewScope()) throw new Error("空间授权已变更");
}

function send(scope: string, draft: FieldDraft, persisted: boolean) {
  const key = scope + ":" + draft.draftKey;
  const running = inFlight.get(key);
  if (running) return running;
  const task = (async () => {
    const who = resolveActiveReUserIdentity();
    if (!who || scope !== estateViewScope() || !hasReAction("followup") ||
        (draft.draftType === "VISIT_FEEDBACK" && !hasReAction("visit")) || (persisted && !hasOfflineGrant())) {
      throw new Error("请在原空间核对草稿权限");
    }
    const reply = await apiSyncFieldDraft(draft, who);
    if (scope !== estateViewScope() || !draftAck(reply)) throw new Error("未能确认同步结果，请用原草稿重试");
    if (persisted) await removeFieldDraft(who.tenantId, who.userId, draft.draftKey);
    else volatile.delete(scope);
    return reply.resolutionStatus;
  })().finally(() => inFlight.delete(key));
  inFlight.set(key, task);
  return task;
}

export async function submitReDraft(fields: Omit<FieldDraft, "draftKey">) {
  const scope = estateViewScope();
  const who = resolveActiveReUserIdentity();
  if (!who || !hasReAction("followup")) throw new Error("请先核对跟进权限");
  const persisted = hasOfflineGrant();
  if (!persisted && !hasWorkspaceMembership(useAuthStore.getState().home)) {
    // Existing single-company accounts have no offline membership. Keep their
    // original online operations available without attempting a draft replay.
    await authorize(scope);
    const visit = fields.draftType === "VISIT_FEEDBACK";
    if (visit && !hasReAction("visit")) throw new Error("当前没有带看权限");
    await request({
      url: visit ? "/api/real-estate/visits/" + fields.targetId + "/complete" : "/api/real-estate/follow-ups",
      method: "POST",
      data: JSON.parse(fields.localPayloadJson),
      silent: true
    });
    return "已保存";
  }
  const last = volatile.get(scope);
  const draft = persisted ? await saveFieldDraft(who.tenantId, who.userId, fields)
    : last && sameDraft(last, fields) ? last : { ...fields, draftKey: operationId() };
  if (!persisted) volatile.set(scope, draft);
  try {
    await authorize(scope);
    const status = await send(scope, draft, persisted);
    return status === "CONFLICT_PENDING" ? "已送入冲突箱，请核对" : "已保存";
  } catch (error: any) {
    if (isOfflineNetworkError(error) && persisted && scope === estateViewScope() && hasOfflineGrant()) {
      return "草稿已加密保存在本机，联网后自动提交";
    }
    if (isOfflineNetworkError(error)) throw new Error("本机无法离线保存，请保留表单并联网重试");
    throw error;
  }
}

const queues = new Map<string, Promise<number>>();
export function syncReDrafts() {
  const scope = estateViewScope();
  const pending = queues.get(scope);
  if (pending) return pending;
  const run = (async () => {
    const who = resolveActiveReUserIdentity();
    if (!who || !currentMobileWorkspace() || !hasReAction("followup") || !hasOfflineGrant()) return 0;
    // A failed member or feature check must occur before opening the queue.
    await authorize(scope);
    const entries = (await loadReOfflineSnapshot(who.tenantId, who.userId))?.drafts || [];
    for (const draft of entries) await send(scope, draft, true);
    return entries.length;
  })().finally(() => queues.delete(scope));
  queues.set(scope, run);
  return run;
}
