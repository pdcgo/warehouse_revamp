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

// The panel is opened by the popup's Open action (chrome.sidePanel.open on the click), so the toolbar icon keeps
// opening the POPUP — a default_popup and `openPanelOnActionClick: true` exclude each other, and the popup is where the
// person sees who is signed in. The panel belongs to the TAB it was opened on
// (the-side-panel-belongs-to-the-tab-it-was-opened-on): Open turns it on for that tab alone (platform.ts
// `openSidePanel`), and the WINDOW-WIDE panel — the manifest's default_path — is turned off here, at install (an update
// too) and at each browser start, so a tab never opened on shows none.
const api = (globalThis as { chrome?: typeof chrome }).chrome;

api?.runtime.onInstalled.addListener(() => {
  void api.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
  void extensionPlatform.turnOffWindowPanel();
});

api?.runtime.onStartup.addListener(() => {
  void extensionPlatform.turnOffWindowPanel();
});
