import { http } from "@saas-basics/core-sdk/http";
import type { ApiResponse } from "@saas-basics/core-sdk/types";
import type { MemoCall } from "./AdvisorMemoPanel";

export const advisorMemoApi: MemoCall = async <T,>(path: string, payload?: unknown) => {
  const result = payload === undefined
    ? await http.get<ApiResponse<T>>("/real-estate" + path)
    : await http.post<ApiResponse<T>>("/real-estate" + path, payload, { timeout: 135000 });
  return result.data.data;
};

export async function advisorTextAvailable(id: number): Promise<boolean> {
  return advisorMemoApi<boolean>("/ai/recaps/availability/" + id);
}
