// WHAT EVERY BROWSER SPAN SAYS ABOUT ITS BROWSER (the-browser-records-and-exports-its-own-spans, point 3): the browser,
// the device kind (a phone or not) and the app's build version — on the spans' RESOURCE, OpenTelemetry's place for
// what holds for every span a process sends. The keys are #356's allow-list's (backend/pkgs/san_tracing/receive.go
// `browserKeys`); anything else the server drops.
import type { Attributes } from "./recorder";

/** The service a browser's spans are filed under — the server keeps these two names only (#356). */
export type BrowserService = "app_web" | "app_extension";

/**
 * The build this bundle is — ⚠ my spec: `VITE_BUILD_VERSION` at build time (the stable pipeline stamps its commit,
 * pipeline/stable.yaml), else `dev`.
 */
export const BUILD_VERSION: string = (import.meta.env.VITE_BUILD_VERSION as string | undefined) || "dev";

/** Chromium's User-Agent Client Hints — not in TypeScript's DOM types yet; absent in Firefox and Safari. */
interface UserAgentData {
  brands: readonly { brand: string; version: string }[];
  mobile: boolean;
  platform: string;
}

/** The part of `navigator` read here. */
export interface NavigatorLike {
  userAgent: string;
  userAgentData?: UserAgentData;
}

/** A phone or tablet by its user agent — for browsers without Client Hints. */
const MOBILE_AGENT = /Mobi|Android|iPhone|iPad|iPod/i;

/** The resource of every span this page sends. */
export function browserResource(service: BrowserService, nav: NavigatorLike, version: string = BUILD_VERSION): Attributes {
  const hints = nav.userAgentData;
  const attributes: Attributes = {
    "service.name": service,
    "service.version": version,
    "user_agent.original": nav.userAgent,
    "browser.mobile": hints?.mobile ?? MOBILE_AGENT.test(nav.userAgent),
  };

  if (hints !== undefined) {
    attributes["browser.brands"] = hints.brands.map((b) => `${b.brand} ${b.version}`);
    attributes["browser.platform"] = hints.platform;
  }

  return attributes;
}
