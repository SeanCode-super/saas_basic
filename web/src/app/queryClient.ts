import { keepPreviousData, QueryClient } from "@tanstack/react-query";
import { getApiErrorStatus } from "@saas-basics/core-sdk";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 3 * 60_000,
      gcTime: 15 * 60_000,
      placeholderData: keepPreviousData,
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
