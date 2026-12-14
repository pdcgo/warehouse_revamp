import { serveServiceWorker } from "@wargasipil/connectrpc-service-worker";

import { extensionPlatform } from "../../platform";
import { servedRoutes } from "../../services/routes";

// THE SERVICE WORKER — manifest.json's background.service_worker, built under the fixed name background.js.
//
// It SERVES the extension's own Connect services to its pages over chrome.runtime ports, through the owner's
// @wargasipil/connectrpc-service-worker (its-parts-talk-through-connectrpc-service-worker): today
// `ShopeeOrderService.OrderInfo` (services/shopeeOrder.ts — the side panel asks it for its tab's order; it reads
// the order in a background tab it opens and closes) — every service of services/served.ts, through
// services/routes.ts. No `allowOrigins`: only the extension's own pages and content scripts call (the dev copy's
// page-client bridge — `window.shopeeOrderServiceClient` — is one).
// ⚠ AT THE TOP LEVEL, never after an `await`: when a call wakes a stopped worker, Chrome delivers the connection only to
// listeners added while the script first ran.
serveServiceWorker({ routes: servedRoutes() });

// THE TOOLBAR ICON OPENS THE PANEL (the-icon-opens-the-panel-and-settings-is-the-extensions-page, owner C — no popup:
// manifest.json names no `action.default_popup`, so a click on the icon is `action.onClicked` here). On the tab it was
// clicked on, the panel opens — or, open there already, closes (platform.ts `toggleSidePanel`: Chrome's `open` called
// inside the click's gesture, no `await` before it). `openPanelOnActionClick` stays false: true would have Chrome open
// the window-wide panel by itself, and the click would never reach us. The settings page is the manifest's
// `options_ui` — Chrome's right-click ▸ Opsi on the icon, and the panel's ⚙ — nothing here.
// The panel belongs to the TAB it was opened on (the-side-panel-belongs-to-the-tab-it-was-opened-on): the click turns
// it on for that tab alone, and the WINDOW-WIDE panel — the manifest's default_path — is turned off here, at install
// (an update too) and at each browser start, so a tab never opened on shows none.
// ⚠ AT THE TOP LEVEL too: a click on the icon wakes a stopped worker, and only a listener added while the script first
// ran hears it.
const api = (globalThis as { chrome?: typeof chrome }).chrome;

api?.action.onClicked.addListener((tab) => {
  extensionPlatform.toggleSidePanel(tab.id).catch((err: unknown) => {
    console.warn("San Warehouse Extension: the toolbar icon could not open or close the side panel", err);
  });
});

api?.runtime.onInstalled.addListener(() => {
  void api.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
  void extensionPlatform.turnOffWindowPanel();
});

api?.runtime.onStartup.addListener(() => {
  void extensionPlatform.turnOffWindowPanel();
});
