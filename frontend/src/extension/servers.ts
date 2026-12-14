import { BUILD_API_URL, EXTENSION_API_KEY } from "../api/apiBase";
import { apiHostPattern } from "./buildManifest";

// THE EXTENSION'S SERVERS — the API it talks to, and the web app *Open the Draft* opens. The ONE place for their rule
// (san_warehouse_extension_decision.md, *The panel's sign-out button becomes Settings*), read by the settings page's
// Server card, the draft link — and, through its key, by src/api/apiBase.ts, which hands the API address to
// the app's transport:
//   - each is the BUILD's address (`san extension build --api/--web`) unless the person saved one on the settings page
//     (options.html — the-icon-opens-the-panel-and-settings-is-the-extensions-page) — kept in the extension's
//     localStorage, which the settings page and the panels share (a save there reaches the open panels: sharedStore.ts);
//   - a saved address is http(s) with a host, its trailing "/" trimmed — `san extension build`'s own check
//     (tools/san/extension.go, checkExtensionServers); empty = none saved;
//   - the web app FOLLOWS the API: no web address saved → the saved API address when one is set, else the build's —
//     as `--web` defaults to `--api` (a server that serves both, as the staging exe on :8095 does).
//
// Pure functions over a store and the build's addresses, so they are unit-tested in Node (servers.test.ts); the
// pages call them with `window.localStorage` and `BUILDS`.

export { EXTENSION_API_KEY };
export const EXTENSION_WEB_KEY = "san_warehouse_extension.web";

/** The web app this BUILD opens for *Open the Draft* — `san extension build --web` (default: `--api`), else the dev
 *  web app (vite.config.ts, port 5174). */
export const BUILD_WEB_URL: string = (import.meta.env.VITE_WEB_URL as string | undefined) ?? "http://localhost:5174";

/** A pair of addresses — the API and the web app. As SAVED, "" means none. */
export interface Servers {
  api: string;
  web: string;
}

/** The addresses this build was made for. */
export const BUILDS: Servers = { api: BUILD_API_URL, web: BUILD_WEB_URL };

export type ServerStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/**
 * An address as typed → the address to keep: "" for an empty field, the address with its trailing "/" trimmed, or
 * null when it is not an http(s) address with a host (`localhost:8095`, `ftp://…`, `http:///x`, a space inside).
 */
export function checkAddress(text: string): string | null {
  const s = text.trim();

  if (s === "") {
    return "";
  }

  // http(s), then a host right after the "//" — the browser's parser alone would read `http:///x` as host `x`.
  if (!/^https?:\/\/[^/?#\s]+/i.test(s)) {
    return null;
  }

  try {
    new URL(s);
  } catch {
    return null;
  }

  return s.replace(/\/+$/, "");
}

/** What the person saved (each "" when none). */
export function readSaved(store: ServerStore): Servers {
  return {
    api: store.getItem(EXTENSION_API_KEY) ?? "",
    web: store.getItem(EXTENSION_WEB_KEY) ?? "",
  };
}

/** Keeps what was saved; an empty one is removed, so the build's address is back. */
export function writeSaved(store: ServerStore, next: Servers): void {
  for (const [key, value] of [
    [EXTENSION_API_KEY, next.api],
    [EXTENSION_WEB_KEY, next.web],
  ] as const) {
    if (value === "") {
      store.removeItem(key);
    } else {
      store.setItem(key, value);
    }
  }
}

/** The addresses IN USE: the saved ones, else the build's — the web app following the API. */
export function inUse(saved: Servers, builds: Servers): Servers {
  return {
    api: saved.api || builds.api,
    web: saved.web || saved.api || builds.web,
  };
}

/** The addresses in use right now, read from the extension's localStorage. */
export function serversInUse(store: ServerStore = window.localStorage): Servers {
  return inUse(readSaved(store), BUILDS);
}

/** The web app's page for one draft — it opens in the order form, which the draft seeds
 *  (the-draft-opens-in-the-order-form). `team` only when the push was made from the root team for a selling team
 *  the person is not in, as the order form's own draft links carry it. The web app is the one IN USE when the link is
 *  drawn (the address saved in Settings, else the build's — following the API), so a saved web address needs no
 *  reload. (It lived in platform.ts, which the service worker now imports and which must therefore import nothing.) */
export function draftUrl(draftId: bigint, team?: bigint): string {
  return `${serversInUse().web}/orders/new?draft=${draftId}${team !== undefined ? `&team=${team}` : ""}`;
}

/** The web app's page for one order — its detail page (`/orders/:orderId`), which the side panel's mark of an order
 *  opens (the-panel-marks-what-is-already-in-our-system). `team` as on `draftUrl`: only when the person stands in the
 *  root team for a selling team they are not in, so the page opens in that team (`?team=`, the root team's pick). The
 *  web app IN USE, as `draftUrl`. */
export function orderUrl(orderId: bigint, team?: bigint): string {
  return `${serversInUse().web}/orders/${orderId}${team !== undefined ? `?team=${team}` : ""}`;
}

export type SaveCheck =
  /** A field is not an http(s) address with a host — nothing is saved; each bad field says so. */
  | { ok: false; apiInvalid: boolean; webInvalid: boolean }
  | {
      ok: true;
      /** What to keep. */
      next: Servers;
      /** Something differs from what is saved. */
      changed: boolean;
      /** The API IN USE moves — the session belongs to the old server: sign out and reload the panel. */
      apiChanged: boolean;
      /** The host Chrome must grant first (`<origin>/*`) — a new, NON-local API; undefined when none is needed. */
      askHost: string | undefined;
    };

/** What a Save of the typed fields does, against what is saved and the build's addresses. */
export function checkSave(typed: Servers, saved: Servers, builds: Servers): SaveCheck {
  const api = checkAddress(typed.api);
  const web = checkAddress(typed.web);

  if (api === null || web === null) {
    return { ok: false, apiInvalid: api === null, webInvalid: web === null };
  }

  const next = { api, web };
  const apiChanged = inUse(next, builds).api !== inUse(saved, builds).api;

  return {
    ok: true,
    next,
    changed: next.api !== saved.api || next.web !== saved.web,
    apiChanged,
    askHost: apiChanged && next.api !== "" ? apiHostPattern(next.api) : undefined,
  };
}
