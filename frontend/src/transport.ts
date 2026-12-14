import type { Interceptor } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { getToken } from "./features/auth/tokenStorage";
import { API_BASE_URL } from "./api/apiBase";
import { traceInterceptor } from "./api/trace";

// Two headers ride on every call: the token, and the W3C `traceparent` of the call's own span — a child of the page's
// visit (api/trace.ts, the-browser-records-and-exports-its-own-spans; a timer's call is the root of its own trace) — the
// server hangs its spans under it and carries it through the events to the listener, and an unexpected error shows the
// first 8 characters of its trace as *Kode* on the toast. Both are on every server's CORS allow-list
// (backend/cmd/*/service_api.go `withCORS`). The browser's spans themselves go to POST /v1/traces (src/telemetry/).
//
// TEAM SCOPE IS A MESSAGE FIELD, NOT A HEADER. Every scoped RPC carries `team_id` in its request
// body — that is what the backend's (use_scope) option reads. No interceptor can supply it; each
// caller passes the current team explicitly. See useTeam().
const authInterceptor: Interceptor = (next) => async (req) => {
  const token = getToken();

  if (token) {
    req.header.set("Authorization", `Bearer ${token}`);
  }

  return next(req);
};

/** Every call's interceptors — exported for api/trace.test.ts, which proves the trace rides on the app's own list. */
export const interceptors: Interceptor[] = [traceInterceptor, authInterceptor];

export const transport = createConnectTransport({
  baseUrl: API_BASE_URL,
  interceptors,
});
