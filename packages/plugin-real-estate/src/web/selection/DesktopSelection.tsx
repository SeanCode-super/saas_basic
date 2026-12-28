import { http } from "@saas-basics/core-sdk/http";
import type { ApiResponse } from "@saas-basics/core-sdk/types";
import { SelectionBoard } from "./SelectionBoard";
import type { Props } from "./Panels";
export async function call<T>(path: string, data?: unknown) {
  const url = "/real-estate" + path;
  const result =
    data === undefined
      ? await http.get<ApiResponse<T>>(url)
      : await http.post<ApiResponse<T>>(
          url,
          data,
          path === "/selection/interpret" || path.endsWith("/brief") ? { timeout: 90000 } : {}
        );
  return result.data.data;
}
export function DesktopSelection(props: Omit<Props, "origin" | "call">) {
  return <SelectionBoard {...props} call={call} origin={window.location.origin} />;
}
