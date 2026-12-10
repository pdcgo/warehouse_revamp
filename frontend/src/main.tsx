import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ChakraProvider } from "@chakra-ui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "react-router-dom";
import { AuthProvider } from "./features/auth/AuthContext";
import "./i18n/config";
import { key, queryClient } from "./api/queryClient";
import { Toaster } from "./components/feedback/Toaster";
import { listenToPushWorker } from "./features/notifications/push/workerMessages";
import { router } from "./router";
import { system } from "./theme";

// A PUSH'S TAP while the app is open, and a push arriving (public/sw.js, `the-notifications-are-pushed-through-fcm`):
// the worker focuses a window and tells it — here, on every page, so the sign-in page too goes on to the record once
// the person is in. A push arriving reads its team's bell count again.
listenToPushWorker({
  open: (url) => void router.navigate(url),
  pushed: (teamId) => void queryClient.invalidateQueries({ queryKey: teamId === null ? ["notifications"] : key.notifications(teamId) }),
});

// QueryClientProvider sits OUTSIDE AuthProvider (#174): AuthProvider's first act is a CheckAccess on
// page load, so a cache has to exist before it runs for that call ever to become a query. Nesting it
// the other way round would leave the one request that gates the whole app as the only one outside
// the cache.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ChakraProvider value={system}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RouterProvider router={router} />
          <Toaster />
        </AuthProvider>
      </QueryClientProvider>
    </ChakraProvider>
  </StrictMode>,
);
