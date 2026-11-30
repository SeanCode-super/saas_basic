import { estateViewScope } from "../utils/re-navigation";
import { request } from "../utils/request";

const pendingRequests = new Map<string, Promise<any[]>>();
export function apiGetPendingTasks() {
  const scope = estateViewScope();
  const pending = pendingRequests.get(scope);
  if (pending) return pending;
  const next = request<any[]>({
    url: "/api/workflow/tasks/pending",
    method: "GET",
    silent: true
  }).finally(() => pendingRequests.delete(scope));
  pendingRequests.set(scope,next);
  return next;
}

export function apiGetCompletedTasks() {
  return request<any[]>({
    url: "/api/workflow/tasks/completed",
    method: "GET",
    silent: true
  });
}

export function apiHandleTask(taskId: number, payload: { action: "AGREE" | "REJECT"; comment: string }) {
  return request<void>({
    url: `/api/workflow/tasks/${taskId}/handle`,
    method: "POST",
    data: payload
  });
}

export function apiGetMyInstances(personalInbox = false) {
  return request<any[]>({
    url: personalInbox ? "/api/workflow/instances/mine" : "/api/workflow/instances",
    method: "GET",
    silent: true,
    params: personalInbox ? undefined : { onlyMine: true }
  });
}

export function apiStartWorkflow(payload: {
  definitionId?: number | string;
  defId?: number | string;
  businessKey?: string;
  title: string;
  formDataJson?: string;
  formData?: Record<string, any>;
}) {
  const definitionId = Number(payload.definitionId || payload.defId || 1);
  const formDataJson = payload.formDataJson || JSON.stringify(payload.formData || {});
  return request<any>({
    url: "/api/workflow/instances/start",
    method: "POST",
    data: {
      definitionId,
      title: payload.title,
      formDataJson
    }
  });
}

export function apiGetWorkflowDefinitions() {
  return request<any[]>({
    url: "/api/workflow/definitions",
    method: "GET"
  });
}
