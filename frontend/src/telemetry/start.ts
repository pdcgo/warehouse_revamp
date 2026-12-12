// STARTING THE BROWSER'S TRACING — once per page: the web app (main.tsx, with its router) and each San Warehouse
// Extension page (src/extension/entries/mount.tsx, the settings page and the side panel). Storybook and the unit tests
// start none of it: their calls still carry a `traceparent` (api/trace.ts), and nothing is exported.
//
//   1. the page: the router's location (a new PATH = a new visit), the first visit starting when the page began to load
//   2. the listeners: clicks, browser errors, the tab hidden or closed (listeners.ts)
//   3. the OpenTelemetry SDK, imported once the page has loaded and the browser is idle — never on the first paint's
//      path; records finished before it arrives wait for it in the recorder
import { API_BASE_URL } from "../api/apiBase";
import { getToken } from "../features/auth/tokenStorage";
import { listen } from "./listeners";
import { extensionPage, pageOf } from "./page";
import type { ExtensionPageName, RouteMatchLike } from "./page";
import { attachSink, configureRecorder, setPage } from "./recorder";
import { browserResource } from "./resource";
import type { BrowserService } from "./resource";

/** The part of React Router's data router read here (`createBrowserRouter`'s answer fits it). */
export interface RouterLike {
  state: { location: { pathname: string }; matches: readonly RouteMatchLike[] };
  subscribe(listener: (state: RouterLike["state"]) => void): () => void;
}

/** How long the SDK waits for an idle moment after the page's load, at most. */
const IDLE_TIMEOUT_MS = 5_000;

let started = false;

/** Imports the SDK after the page's load, at an idle moment, and hands the recorder to it. */
function loadSdkAfterFirstPaint(service: BrowserService): void {
  const load = () => {
    void import("./sdk")
      .then(({ exportingSink }) => {
        attachSink(exportingSink({ resource: browserResource(service, navigator), url: API_BASE_URL, token: getToken }));
      })
      .catch(() => undefined);
  };

  const whenIdle = () => {
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(load, { timeout: IDLE_TIMEOUT_MS });
    } else {
      setTimeout(load, 1_000);
    }
  };

  if (document.readyState === "complete") {
    whenIdle();
  } else {
    window.addEventListener("load", whenIdle, { once: true });
  }
}

function start(service: BrowserService): boolean {
  if (started) {
    return false;
  }

  started = true;
  configureRecorder({ credential: getToken });
  listen({ doc: document, win: window });
  loadSdkAfterFirstPaint(service);

  return true;
}

/** The web app: one visit per PATH the router shows. */
export function startWebTelemetry(router: RouterLike): void {
  if (!start("app_web")) {
    return;
  }

  const { location, matches } = router.state;
  setPage(pageOf(location.pathname, matches), performance.timeOrigin);
  router.subscribe((state) => setPage(pageOf(state.location.pathname, state.matches)));
}

/** An extension page (the settings page, the side panel): its visit is the page opened, from when it began to load. */
export function startExtensionTelemetry(name: ExtensionPageName): void {
  if (!start("app_extension")) {
    return;
  }

  setPage(extensionPage(name, "/"), performance.timeOrigin);
}

/** An extension page's MemoryRouter moved — a new path is a new visit. */
export function followExtensionPath(name: ExtensionPageName, pathname: string): void {
  setPage(extensionPage(name, pathname));
}
