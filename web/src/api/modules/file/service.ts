import { createRequestId } from "@/utils/request-id";
import { http } from "@/api/http";
import { triggerBlobDownload } from "@/api/modules/export/service";
import { isAxiosError } from "axios";
import type { ApiResponse } from "@/types/http";
import type {
  FileAccessLogCreatePayload,
  FileAccessLogRow,
  FileCapability,
  FileLifecyclePolicyRow,
  FileLifecyclePolicySavePayload,
  FileObjectRow,
  FileStorageRow,
  FileStorageSavePayload,
  FileStorageTestResult,
  FileUploadRouteRow,
  FileUploadRouteSavePayload,
  FileUploadSessionCompletePayload,
  FileUploadSessionCreatePayload,
  FileUploadSessionRow,
  RawUploadResult,
  StorageAvailability
} from "./types";

export function resolveAuthorizedFileUrl(url?: string | null, token?: string | null): string {
  if (!url || !token || typeof window === "undefined") return url || "";
  const origin = window.location.origin;
  try {
    const fileUrl = new URL(url, origin);
    const apiOrigin = new URL(import.meta.env.VITE_API_BASE_URL || "/api", origin).origin;
    if (![origin, apiOrigin].includes(fileUrl.origin) || !fileUrl.pathname.startsWith("/api/file/raw-download/")) return url;
    if (fileUrl.searchParams.has("token")) return url;
    fileUrl.searchParams.set("token", token);
    return url.startsWith("/") && !url.startsWith("//") ? fileUrl.pathname + fileUrl.search + fileUrl.hash : fileUrl.href;
  } catch {
    return "";
  }
}

export async function fetchFileStorageStatus(bizType = "COMMON"): Promise<StorageAvailability> {
  const response = await http.get<ApiResponse<StorageAvailability>>("/file/storage-status", {
    params: { bizType }
  });
  return response.data.data;
}

export async function uploadRawFile(file: File, bizType = "COMMON", requestKey = createRequestId()): Promise<RawUploadResult> {
  const form = new FormData();
  form.append("file", file);
  form.append("bizType", bizType);
  const response = await http.post<ApiResponse<RawUploadResult>>("/file/raw-upload", form, { headers: { "Idempotency-Key": requestKey } });
  return response.data.data;
}

export async function fetchFileCapability(): Promise<FileCapability> {
  const response = await http.get<ApiResponse<FileCapability>>("/files/capability");
  return response.data.data;
}

export async function fetchFileStorages(): Promise<FileStorageRow[]> {
  const response = await http.get<ApiResponse<FileStorageRow[]>>("/files/storages");
  return response.data.data;
}

export async function createFileStorage(payload: FileStorageSavePayload): Promise<FileStorageRow> {
  const response = await http.post<ApiResponse<FileStorageRow>>("/files/storages", payload);
  return response.data.data;
}

export async function updateFileStorage(id: number, payload: FileStorageSavePayload): Promise<FileStorageRow> {
  const response = await http.put<ApiResponse<FileStorageRow>>(`/files/storages/${id}`, payload);
  return response.data.data;
}

export async function setDefaultFileStorage(id: number): Promise<FileStorageRow> {
  const response = await http.post<ApiResponse<FileStorageRow>>(`/files/storages/${id}/set-default`);
  return response.data.data;
}

export async function testFileStorage(id: number): Promise<FileStorageTestResult> {
  const response = await http.post<ApiResponse<FileStorageTestResult>>(`/files/storages/${id}/test`);
  return response.data.data;
}

export async function deleteFileStorage(id: number): Promise<void> {
  await http.delete(`/files/storages/${id}`);
}

export async function fetchFileUploadRoutes(): Promise<FileUploadRouteRow[]> {
  const response = await http.get<ApiResponse<FileUploadRouteRow[]>>("/files/upload-routes");
  return response.data.data;
}

export async function createFileUploadRoute(payload: FileUploadRouteSavePayload): Promise<FileUploadRouteRow> {
  const response = await http.post<ApiResponse<FileUploadRouteRow>>("/files/upload-routes", payload);
  return response.data.data;
}

export async function updateFileUploadRoute(id: number, payload: FileUploadRouteSavePayload): Promise<FileUploadRouteRow> {
  const response = await http.put<ApiResponse<FileUploadRouteRow>>(`/files/upload-routes/${id}`, payload);
  return response.data.data;
}

export async function deleteFileUploadRoute(id: number): Promise<void> {
  await http.delete(`/files/upload-routes/${id}`);
}

export async function fetchFileObjects(): Promise<FileObjectRow[]> {
  const response = await http.get<ApiResponse<FileObjectRow[]>>("/files/objects");
  return response.data.data;
}

/** Use the tenant file gateway for every storage adapter, including private buckets. */
export function fileObjectDownloadPath(objectKey: string): string {
  const segments = objectKey.split("/");
  if (segments.some(segment => !segment || segment === "." || segment === ".." || segment.includes("\\") || segment.includes(":"))) {
    throw new Error("文件登记路径无效，请联系文件管理员");
  }
  return "/file/raw-download/" + segments.map(segment =>
    encodeURIComponent(segment).replace(/[!'()*]/g, char => "%" + char.charCodeAt(0).toString(16).toUpperCase())
  ).join("/");
}

export async function downloadFileObject(file: Pick<FileObjectRow, "objectKey" | "fileName">): Promise<void> {
  const path = fileObjectDownloadPath(file.objectKey);
  try {
    const response = await http.get<Blob>(path, { responseType: "blob" });
    triggerBlobDownload(response.data, file.fileName);
  } catch (error) {
    if (isAxiosError(error)) {
      if (error.response?.status === 404) throw new Error("文件已登记，存储中找不到原件。请联系文件管理员恢复原件。");
      if (error.response?.status === 403) throw new Error("当前账号没有权限下载该文件，请从对应业务办理页面查看。");
      if (error.response?.status === 400) {
        let data = error.response.data;
        if (data instanceof Blob && data.type.includes("json") && data.size < 16384) {
          try { data = JSON.parse(await data.text()); } catch { data = null; }
        }
        if (data?.code === "FILE_BUSINESS_ACCESS_REQUIRED") throw new Error("请从原业务单据按用途查看这份材料。");
        if (data?.code === "FILE_STORAGE_SOURCE_NOT_CONFIGURED") throw new Error("这份文件的存储源未启用，请联系文件管理员。");
      }
    }
    throw new Error("文件下载失败，请确认网络和存储服务可用后重试。");
  }
}

export async function fetchFileUploadSessions(): Promise<FileUploadSessionRow[]> {
  const response = await http.get<ApiResponse<FileUploadSessionRow[]>>("/files/upload-sessions");
  return response.data.data;
}

export async function createFileUploadSession(payload: FileUploadSessionCreatePayload, requestKey = createRequestId()): Promise<FileUploadSessionRow> {
  const response = await http.post<ApiResponse<FileUploadSessionRow>>("/files/upload-sessions", payload, { headers: { "Idempotency-Key": requestKey } });
  return response.data.data;
}

export async function completeFileUploadSession(id: number, payload: FileUploadSessionCompletePayload): Promise<FileObjectRow> {
  const response = await http.post<ApiResponse<FileObjectRow>>(`/files/upload-sessions/${id}/complete`, payload);
  return response.data.data;
}

export async function fetchFileLifecyclePolicies(): Promise<FileLifecyclePolicyRow[]> {
  const response = await http.get<ApiResponse<FileLifecyclePolicyRow[]>>("/files/lifecycle-policies");
  return response.data.data;
}

export async function createFileLifecyclePolicy(payload: FileLifecyclePolicySavePayload): Promise<FileLifecyclePolicyRow> {
  const response = await http.post<ApiResponse<FileLifecyclePolicyRow>>("/files/lifecycle-policies", payload);
  return response.data.data;
}

export async function updateFileLifecyclePolicy(id: number, payload: FileLifecyclePolicySavePayload): Promise<FileLifecyclePolicyRow> {
  const response = await http.put<ApiResponse<FileLifecyclePolicyRow>>(`/files/lifecycle-policies/${id}`, payload);
  return response.data.data;
}

export async function fetchFileAccessLogs(): Promise<FileAccessLogRow[]> {
  const response = await http.get<ApiResponse<FileAccessLogRow[]>>("/files/access-logs");
  return response.data.data;
}

export async function createFileAccessLog(payload: FileAccessLogCreatePayload): Promise<FileAccessLogRow> {
  const response = await http.post<ApiResponse<FileAccessLogRow>>("/files/access-logs", payload);
  return response.data.data;
}
