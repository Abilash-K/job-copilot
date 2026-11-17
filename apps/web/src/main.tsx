import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, useHref, useNavigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HeroUIProvider } from "@heroui/react";
import { App } from "./App";
import { AuthProvider } from "./lib/auth";
import { ThemeProvider } from "./components/theme";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Retry transient failures twice; a missing job is final, so show "not found" at once.
      retry: (n, e) => (e as { code?: string }).code !== "not_found" && n < 2,
    },
  },
});

/** HeroUI links/buttons with `href` navigate through React Router (client-side). */
function UIProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  return (
    <HeroUIProvider navigate={navigate} useHref={useHref} validationBehavior="native">
      {children}
    </HeroUIProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <UIProvider>
            <ThemeProvider>
              <App />
            </ThemeProvider>
          </UIProvider>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
