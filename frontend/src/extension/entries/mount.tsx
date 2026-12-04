import { StrictMode } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { ChakraProvider } from "@chakra-ui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

import { AuthProvider } from "../../features/auth/AuthContext";
import i18n from "../../i18n/config";
import { queryClient } from "../../api/queryClient";
import { Toaster } from "../../components/feedback/Toaster";
import { system } from "../../theme";
import { addExtensionText } from "../i18n";

// ONE EXTENSION PAGE, MOUNTED IN main.tsx's PROVIDER ORDER — Chakra → QueryClientProvider → AuthProvider (#174: the
// first CheckAccess must run inside the query cache).
//
// The sign-in is the app's own, unchanged: AuthProvider + tokenStorage over the PAGE's storage. An extension page's
// localStorage is the extension's — one for the popup and the side panel together — so a "remember me" sign-in in
// the panel is the popup's too. The API is `API_BASE_URL` (src/api/apiBase.ts): the address saved in the panel's
// Settings (src/extension/servers.ts — read at load, so a new one reloads the panel), else http://localhost:8080 unless
// the build sets VITE_API_URL.
//
// A MemoryRouter, not the app's browser router: an extension page has no web address, and only the reused login
// page needs a router (useNavigate / <Navigate>).
export function mountExtensionPage(page: ReactNode): void {
  addExtensionText(i18n);
  document.documentElement.lang = i18n.language;

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <ChakraProvider value={system}>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <MemoryRouter>{page}</MemoryRouter>
            <Toaster />
          </AuthProvider>
        </QueryClientProvider>
      </ChakraProvider>
    </StrictMode>,
  );
}
