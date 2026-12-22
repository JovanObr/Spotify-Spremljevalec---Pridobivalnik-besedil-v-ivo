import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import App from "./App";
import { appearanceStore, applyAppearance } from "./lib/appearance";
import "./index.css";

// Background and lyrics choices from Settings → Appearance, before the first paint
applyAppearance(appearanceStore.get());
appearanceStore.subscribe(() => applyAppearance(appearanceStore.get()));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { refetchOnWindowFocus: false },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
