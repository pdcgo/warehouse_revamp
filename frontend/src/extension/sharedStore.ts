import { useEffect, useRef } from "react";

import { EXTENSION_API_KEY } from "../api/apiBase";
import { EXTENSION_WEB_KEY } from "./servers";

// WHAT THE EXTENSION'S PAGES TELL EACH OTHER — through the storage they share.
//
// The side panel (one per tab) and the settings page (options.html, a tab of its own) are pages of one extension, so
// they share ONE localStorage: the sign-in token (the app's tokenStorage, "remember me"), the saved server addresses
// (servers.ts), the extension's team (team.tsx). The browser tells every OTHER page of the extension when one of them
// changes a key (the window's `storage` event — never the page that wrote it). The settings page writes; the panels
// follow (the-icon-opens-the-panel-and-settings-is-the-extensions-page, ⚠ *the open panels follow*):
//   signed out on the settings page  → SIGNED_OUT_KEY  → every open panel reloads: no token, so the login form
//   a new API address saved there    → the API key     → every open panel reloads: its transport takes the new server
//                                                         (and the save signs out — SIGNED_OUT_KEY follows)
//   a new web app address saved      → the web key     → the panels draw again: Buka Draf / Buka Pesanan open it from
//                                                         the next click (servers.ts `draftUrl` reads it when drawn)
//
// Why a key of its own for signing out, not the token's key: the token's key changes on EVERY page load too — each
// page's CheckAccess writes the renewed token back (remove, then set) — so a panel reading "the token was removed"
// could not tell a sign-out from a renewal, and two pages reloading on each other's renewals would never stop.

/** Written (the time, as text) each time the settings page signs out — a panel hearing it reloads. */
export const SIGNED_OUT_KEY = "san_warehouse_extension.signedOut";

/** What a change another extension page made to the shared localStorage means here. */
export type SharedChange = "signed-out" | "api" | "web" | "other";

/** The change a `storage` event's `key` names. `null` is `localStorage.clear()` — everything gone, the token too: read
 *  as signed out. */
export function sharedChangeOf(key: string | null): SharedChange {
  if (key === null || key === SIGNED_OUT_KEY) {
    return "signed-out";
  }

  if (key === EXTENSION_API_KEY) {
    return "api";
  }

  if (key === EXTENSION_WEB_KEY) {
    return "web";
  }

  return "other";
}

/** Tells every other page of the extension that this one signed out — after the app's own logout dropped the token. */
export function markSignedOut(store: Pick<Storage, "setItem">, now: number = Date.now()): void {
  store.setItem(SIGNED_OUT_KEY, String(now));
}

/**
 * Calls `onChange` each time ANOTHER page of the extension changes its shared localStorage, with what the change means
 * (`sharedChangeOf`) and the key. A change to a tab's own sessionStorage is not shared and never heard.
 */
export function useSharedStoreChanges(onChange: (change: SharedChange, key: string | null) => void): void {
  const latest = useRef(onChange);

  useEffect(() => {
    latest.current = onChange;
  });

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea === window.localStorage) {
        latest.current(sharedChangeOf(event.key), event.key);
      }
    };

    window.addEventListener("storage", onStorage);

    return () => window.removeEventListener("storage", onStorage);
  }, []);
}
