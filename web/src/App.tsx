import { Suspense } from "react";
import { BrowserRouter } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { ErrorBoundary } from "@saas-basics/ui";
import { queryClient } from "@/app/queryClient";
import { AppRouter } from "@/router/AppRouter";
import { useThemeStore } from "@/stores/theme";

export function App() {
  const isDark = useThemeStore((s) => s.isDark);

  return (
    <ErrorBoundary fallbackTitle="应用发生未预期异常">
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Suspense fallback={null}>
            <AppRouter />
          </Suspense>
        </BrowserRouter>
        <Toaster
          position="top-center"
          offset={64}
          richColors
          theme={isDark ? "dark" : "light"}
          toastOptions={{
            className: "text-[13px]"
          }}
        />
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
