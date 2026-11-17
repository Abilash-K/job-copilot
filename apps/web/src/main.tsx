import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";
import { notifyError, type MutationMeta } from "@/lib/errors";
import { TooltipProvider } from "@/components/ui/tooltip";
import { App } from "./App";
import { AuthProvider } from "./lib/auth";
import { ThemeProvider } from "./components/theme";
import "./index.css";

declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: MutationMeta;
  }
}

/**
 * Unified feedback: every failed action shows one error toast (title from the mutation's
 * `meta.errorTitle`), successes can toast `meta.success`, and a background refresh that fails while
 * data is already on screen toasts once. A page whose first load fails shows its own Retry state.
 */
const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onError: (e, _v, _c, m) => {
      if (!m.meta?.silentError) notifyError(e, m.meta?.errorTitle);
    },
    onSuccess: (_d, _v, _c, m) => {
      if (m.meta?.success) toast.success(m.meta.success);
    },
  }),
  queryCache: new QueryCache({
    onError: (e, q) => {
      if (q.state.data !== undefined) notifyError(e, "Couldn't refresh");
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Retry transient failures twice; a missing job is final, so show "not found" at once.
      retry: (n, e) => (e as { code?: string }).code !== "not_found" && n < 2,
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <TooltipProvider delayDuration={300}>
            <ThemeProvider>
              <App />
              <Toaster position="top-center" richColors closeButton />
            </ThemeProvider>
          </TooltipProvider>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
