import { QueryClient } from "@tanstack/react-query";
import { getApiErrorStatus } from "@saas-basics/core-sdk";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      retry(failureCount, error) {
        const status = getApiErrorStatus(error);
        if (status && [400, 401, 403, 404, 422].includes(status)) {
          return false;
        }
        return failureCount < 1;
      }
    },
    mutations: {
      retry: false
    }
  }
});
