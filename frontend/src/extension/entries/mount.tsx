import { StrictMode, useEffect } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { ChakraProvider } from "@chakra-ui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";

import { AuthProvider } from "../../features/auth/AuthContext";
import i18n from "../../i18n/config";
import { queryClient } from "../../api/queryClient";
import { Toaster } from "../../components/feedback/Toaster";
import type { ExtensionPageName } from "../../telemetry/page";
import { followExtensionPath, startExtensionTelemetry } from "../../telemetry/start";
import { system } from "../../theme";
import { addExtensionText } from "../i18n";

// ONE EXTENSION PAGE, MOUNTED IN main.tsx's PROVIDER ORDER — Chakra → QueryClientProvider → AuthProvider (#174: the
// first CheckAccess must run inside the query cache).
//
// The sign-in is the app's own, unchanged: AuthProvider + tokenStorage over the PAGE's storage. An extension page's
// localStorage is the extension's — one for the settings page and the side panels together — so a "remember me"
// sign-in in a panel is the settings page's too. The API is `API_BASE_URL` (src/api/apiBase.ts): the address saved on
// the settings page (src/extension/servers.ts — read at load, so a new one reloads the page and every open panel —
// sharedStore.ts), else http://localhost:8080 unless the build sets VITE_API_URL.
//
// A MemoryRouter, not the app's browser router: an extension page has no web address, and only the reused login
// page needs a router (useNavigate / <Navigate>).
//
// TRACED as the web app is (the-browser-records-and-exports-its-own-spans — the decision's browser row is "the web app
// and the extension"): the page opened is a visit, `/options` or `/sidepanel` (its MemoryRouter path after the name, when
// that path ever leaves `/`), its calls, clicks and browser errors in it, filed under `app_extension`. The extension's
// two other transports (the service worker's Seller Centre reads, San Remote's hub link) reach no server of ours and
// carry nothing.
export function mountExtensionPage(page: ReactNode, name: ExtensionPageName): void {
  addExtensionText(i18n);
  document.documentElement.lang = i18n.language;
  startExtensionTelemetry(name);

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <ChakraProvider value={system}>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <MemoryRouter>
              <FollowPath name={name} />
              {page}
            </MemoryRouter>
            <Toaster />
          </AuthProvider>
        </QueryClientProvider>
      </ChakraProvider>
    </StrictMode>,
  );
}

/** Tells the tracing where the page's MemoryRouter is — a new path is a new visit. Draws nothing. */
function FollowPath({ name }: { name: ExtensionPageName }) {
  const { pathname } = useLocation();

  useEffect(() => {
    followExtensionPath(name, pathname);
  }, [name, pathname]);

  return null;
}
