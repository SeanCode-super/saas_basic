import { notifyNavigationChange } from "@/utils/navigation-freshness";
import { http } from "@/api/http";
import type { ApiResponse, PageResponse } from "@/types/http";
import type {
  TenantPackageRow,
  TenantPackageSavePayload,
  TenantPlanUpdatePayload,
  TenantQuotaOverview,
  TenantRow,
  TenantCreateReceipt,
  TenantSavePayload,
  TenantMeteringSummary,
  TenantBillRow,
  TenantSnapshotExportResult,
  TenantSnapshotRestoreResult,
  TenantAppCatalogItem,
  TenantAppResponse,
  TenantAppSubscribePayload
} from "./types";

export async function fetchTenantPage(): Promise<TenantRow[]> {
  const response = await http.get<ApiResponse<PageResponse<TenantRow>>>("/tenants");
  return response.data.data.records;
}

export async function createTenant(payload: TenantSavePayload): Promise<TenantCreateReceipt> {
  const response = await http.post<ApiResponse<TenantCreateReceipt>>("/tenants", payload);
  return response.data.data;
}

export async function updateTenant(id: number, payload: TenantSavePayload): Promise<TenantRow> {
  const response = await http.put<ApiResponse<TenantRow>>(`/tenants/${id}`, payload);
  return response.data.data;
}

export async function updateTenantStatus(id: number, status: string): Promise<TenantRow> {
  const response = await http.patch<ApiResponse<TenantRow>>(`/tenants/${id}/status`, { status });
  return response.data.data;
}

export async function updateTenantIsolationMode(id: number, isolationMode: string): Promise<TenantRow> {
  const response = await http.patch<ApiResponse<TenantRow>>(`/tenants/${id}/isolation-mode`, { isolationMode });
  return response.data.data;
}

export async function updateTenantPlan(id: number, payload: TenantPlanUpdatePayload): Promise<TenantRow> {
  const response = await http.put<ApiResponse<TenantRow>>(`/tenants/${id}/plan`, payload);
  return response.data.data;
}

export async function fetchTenantQuotas(id: number): Promise<TenantQuotaOverview> {
  const response = await http.get<ApiResponse<TenantQuotaOverview>>(`/tenants/${id}/quotas`);
  return response.data.data;
}

export async function fetchTenantPackages(): Promise<TenantPackageRow[]> {
  const response = await http.get<ApiResponse<TenantPackageRow[]>>("/tenant-packages");
  return response.data.data;
}

export async function createTenantPackage(payload: TenantPackageSavePayload): Promise<TenantPackageRow> {
  const response = await http.post<ApiResponse<TenantPackageRow>>("/tenant-packages", payload);
  return response.data.data;
}

export async function updateTenantPackage(id: number, payload: TenantPackageSavePayload): Promise<TenantPackageRow> {
  const response = await http.put<ApiResponse<TenantPackageRow>>(`/tenant-packages/${id}`, payload);
  return response.data.data;
}

export async function deleteTenantPackage(id: number): Promise<void> {
  await http.delete(`/tenant-packages/${id}`);
}

export async function fetchTenantMeteringSummary(): Promise<TenantMeteringSummary> {
  const response = await http.get<ApiResponse<TenantMeteringSummary>>("/tenant/metering/summary");
  return response.data.data;
}

export async function fetchTenantBills(): Promise<TenantBillRow[]> {
  const response = await http.get<ApiResponse<TenantBillRow[]>>("/tenant/billing/bills");
  return response.data.data;
}

export async function exportTenantSnapshot(tenantId?: number): Promise<TenantSnapshotExportResult> {
  const response = await http.post<ApiResponse<TenantSnapshotExportResult>>("/tenant/snapshot/export", null, {
    params: tenantId ? { tenantId } : {}
  });
  return response.data.data;
}

export async function downloadTenantSnapshotBlob(snapshotId: string): Promise<Blob> {
  const response = await http.get(`/tenant/snapshot/download/${encodeURIComponent(snapshotId)}`, {
    responseType: "blob"
  });
  return response.data as Blob;
}

export async function restoreTenantSnapshot(file: File, tenantId?: number, apply = false): Promise<TenantSnapshotRestoreResult> {
  const formData = new FormData();
  formData.append("file", file);
  const response = await http.post<ApiResponse<TenantSnapshotRestoreResult>>("/tenant/snapshot/restore", formData, {
    params: { tenantId, apply },
    headers: { "Content-Type": "multipart/form-data" }
  });
  return response.data.data;
}

export async function fetchTenantAppCatalog(tenantId?: number): Promise<TenantAppCatalogItem[]> {
  const response = await http.get<ApiResponse<TenantAppCatalogItem[]>>("/tenant/apps/catalog", {
    params: tenantId ? { tenantId } : {}
  });
  return response.data.data;
}

export async function upgradeTenantApp(code: string, revision: number, tenantId?: number) {
  await http.put(`/tenant/apps/extensions/${encodeURIComponent(code)}/revision/${revision}`, null, {
    params: tenantId ? { tenantId } : {}
  });
  notifyNavigationChange();
}

export async function subscribeTenantApp(payload: TenantAppSubscribePayload, tenantId?: number): Promise<TenantAppResponse> {
  const response = await http.post<ApiResponse<TenantAppResponse>>("/tenant/apps/subscribe", payload, {
    params: tenantId ? { tenantId } : {}
  });
  notifyNavigationChange();
  return response.data.data;
}

export async function updateTenantAppStatus(id: number, status: string, tenantId?: number): Promise<void> {
  await http.put<ApiResponse<void>>(`/tenant/apps/${id}/status`, null, {
    params: {
      status,
      ...(tenantId ? { tenantId } : {})
    }
  });
  notifyNavigationChange();
}

export async function toggleTenantAppAuthorization(payload: { appCode: string; enabled: boolean; remark?: string }, tenantId?: number): Promise<void> {
  await http.put<ApiResponse<void>>("/tenant/apps/authorize", payload, {
    params: tenantId ? { tenantId } : {}
  });
  notifyNavigationChange();
}

export async function batchAuthorizeTenantApps(
  payload: { appCodes: string[]; enabled: boolean; remark?: string },
  tenantId?: number
): Promise<void> {
  await http.put<ApiResponse<void>>("/tenant/apps/batch-authorize", payload, {
    params: tenantId ? { tenantId } : {}
  });
  notifyNavigationChange();
}

export async function resetTenantPackageBaseline(tenantId?: number): Promise<void> {
  await http.post<ApiResponse<void>>("/tenant/apps/reset-package-baseline", null, {
    params: tenantId ? { tenantId } : {}
  });
  notifyNavigationChange();
}
