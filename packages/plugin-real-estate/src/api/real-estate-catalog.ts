import { http } from "@saas-basics/core-sdk";
import type { ApiResponse } from "@saas-basics/core-sdk";

export interface ReCatalogProjectItem {
  sourceProjectId: number;
  projectCode: string;
  projectName: string;
  city?: string | null;
  district?: string | null;
  address?: string | null;
  developerName?: string | null;
  saleMode?: string | null;
  saleStatus?: string | null;
  unitCount: number;
  minTotalPrice?: number | null;
  maxTotalPrice?: number | null;
  imported: boolean;
  localProjectId?: number | null;
}

export interface ReCatalogImportResult {
  localProjectId: number;
  projectCode: string;
  projectName: string;
  importedUnits: number;
  importedPois: number;
  alreadyImported: boolean;
}

export async function listRePublicCatalogProjects(params?: {
  keyword?: string;
  city?: string;
}): Promise<ReCatalogProjectItem[]> {
  const res = await http.get<ApiResponse<ReCatalogProjectItem[]>>("/real-estate/catalog/projects", {
    params
  });
  return res.data.data ?? [];
}

export async function importRePublicCatalogProject(
  sourceProjectId: number
): Promise<ReCatalogImportResult> {
  const res = await http.post<ApiResponse<ReCatalogImportResult>>(
    `/real-estate/catalog/projects/${sourceProjectId}/import`,
    {}
  );
  return res.data.data;
}
