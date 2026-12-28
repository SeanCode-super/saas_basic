import { http } from "@saas-basics/core-sdk/http";
import type { ApiResponse } from "@saas-basics/core-sdk/types";

export async function requestIntake<T>(path: string, data?: unknown): Promise<T> {
  const url = "/real-estate" + path;
  const res = data === undefined
    ? await http.get<ApiResponse<T>>(url)
    : await http.post<ApiResponse<T>>(url, data, { timeout: 90000 });
  return res.data.data;
}
