import { http } from "@saas-basics/core-sdk/http";
import type { ApiResponse } from "@saas-basics/core-sdk/types";

export * from "./re-sse";
export * from "./real-estate";
export * from "./real-estate-catalog";
export * from "./real-estate-advisor-ai";
export * from "./real-estate-commercial";
export * from "./real-estate-feed-ai";
export * from "./real-estate-management-ai";
export * from "./real-estate-operations";
export * from "./real-estate-reviews";
export * from "./real-estate-workphone";

export interface WorkspaceRoleView {
  id: number;
  code: string;
  name: string;
  menus: string[];
}

export async function fetchEstateWorkspaceRoles(): Promise<WorkspaceRoleView[]> {
  const res = await http.get<ApiResponse<WorkspaceRoleView[]>>("/auth/workspace-roles", {
    params: { appCode: "real_estate" }
  });
  return res.data.data ?? [];
}

export async function syncRealEstateKnowledgeBase(): Promise<{
  connected: boolean;
  kbId?: number;
  docCount: number;
  chunkCount: number;
  message: string;
}> {
  const res = await http.post<
    ApiResponse<{ connected: boolean; kbId?: number; docCount: number; chunkCount: number; message: string }>
  >("/real-estate/ai/advisor/knowledge/sync");
  return res.data.data;
}
