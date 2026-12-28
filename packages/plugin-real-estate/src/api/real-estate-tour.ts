import { http } from "@saas-basics/core-sdk/http";
import type { ApiResponse } from "@saas-basics/core-sdk/types";
import type { TourProfile, TourReport } from "../../../../shared/real-estate/tour";

const url = (id: number) => "/real-estate/projects/" + id + "/tour";
export const readTour = async (id: number, signal?: AbortSignal) =>
  (await http.get<ApiResponse<TourProfile>>(url(id), { signal })).data.data;
export const saveTour = async (id: number, profile: TourProfile) =>
  (await http.put<ApiResponse<TourProfile>>(url(id), profile)).data.data;
export const recordTour = async (
  id: number,
  input: { opportunityId: number; concern: string; unitId?: number; rivalId?: number }
) => (await http.post<ApiResponse<boolean>>(url(id) + "/sessions", input)).data.data;
export const tourReport = async (id: number) =>
  (await http.get<ApiResponse<TourReport>>(url(id) + "/report")).data.data;
