import { http } from "@saas-basics/core-sdk/http";
import type { ApiResponse } from "@saas-basics/core-sdk/types";

export interface WorkplaceRow {
  id: number;
  ownerId?: number;
  opportunityId?: number;
  orderId?: number;
  status?: string;
  [key: string]: unknown;
}

export interface TeamMember { id: number; label: string; deptId: number; deptName: string }

export async function workPageRows(
  handle: string,
  params: { recordId?: number; owner?: number; projectId?: number; pageNo: number; size?: number }
) {
  const res = await http.get<ApiResponse<{ rows: WorkplaceRow[]; hasMore: boolean; total?: number }>>(
    "/real-estate/work-pages/" + handle,
    { params }
  );
  return res.data.data;
}

export async function estateTeamMembers(keyword = "", partners = false) {
  const res = await http.get<ApiResponse<TeamMember[]>>("/real-estate/team/members", { params: { keyword, partners } });
  return res.data.data;
}

export async function recordOperation(path: string, data?: object, params?: object) {
  return (await http.post<ApiResponse<unknown>>("/real-estate/" + path, data, {params})).data.data;
}

export async function updateOperation(path: string, data: object) {
  return (await http.put<ApiResponse<unknown>>("/real-estate/" + path, data)).data.data;
}

export async function replacementHolds(opportunityId:number):Promise<Array<{id:number;room:string;deadline:string}>> {
  return (await http.get<ApiResponse<Array<{id:number;room:string;deadline:string}>>>("/real-estate/home-plans/holds",{params:{opportunityId}})).data.data;
}
