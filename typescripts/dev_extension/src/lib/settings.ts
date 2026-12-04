import { readKey, writeKey } from "./storage";

/** Which server the extension talks to, and where the web app is (for the links it opens). */
export interface Settings {
  /** The Connect API — `san dev run`'s dev API by default. */
  apiUrl: string;
  /** The web app the links open — the dev UI (vite) by default. */
  webUrl: string;
}

export const DEFAULT_SETTINGS: Settings = {
  apiUrl: "http://localhost:8080",
  webUrl: "http://localhost:5174",
};

const KEY = "settings";

export async function loadSettings(): Promise<Settings> {
  const saved = await readKey<Partial<Settings>>(KEY);
  return { ...DEFAULT_SETTINGS, ...(saved ?? {}) };
}

export async function saveSettings(settings: Settings): Promise<void> {
  await writeKey(KEY, settings);
}

/**
 * A typed address made usable: trimmed, without a trailing slash, http(s) only. `null` when it is not an address at all
 * — the settings form says so instead of saving it.
 */
export function cleanUrl(input: string): string | null {
  const trimmed = input.trim().replace(/\/+$/, "");

  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return trimmed;
  } catch {
    return null;
  }
}

/**
 * The host permission an address needs. The manifest grants localhost and 127.0.0.1 up front; any other server (the e2e
 * PC, a deployed dev server) is asked for when it is saved. Without it the browser applies CORS to the popup's calls,
 * and the API only allows the web app's own origin. The pattern has no port: Chrome matches every port of the host.
 */
export function originPattern(url: string): string {
  const u = new URL(url);
  return `${u.protocol}//${u.hostname}/*`;
}

export function grantedUpFront(url: string): boolean {
  const host = new URL(url).hostname;
  return host === "localhost" || host === "127.0.0.1";
}
