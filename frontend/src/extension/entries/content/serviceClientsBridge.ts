import { createServiceWorkerTransport } from "@wargasipil/connectrpc-service-worker";

import { SERVED_SERVICES } from "../../services/served";
import { startBridge } from "../../serviceClients/bridge";

// THE DEV COPY'S BRIDGE for the page clients (`window.shopeeOrderServiceClient`) — a content script in the extension's
// ISOLATED world, beside the MAIN-world serviceClientsMain.ts on the same pages (buildManifest.ts `DEV_CONTENT_SCRIPTS`,
// the-dev-copy-puts-serviceclient-in-the-page). Built by vite.extension.config.ts in development mode alone, as ONE
// self-contained classic script under the fixed name service-clients-bridge.js; the CS build carries none of it.
//
// It forwards the page's calls of the served RPCs to the service worker over the extension's own chrome.runtime port —
// the package's content-script path (`createServiceWorkerTransport()`; the worker admits the extension's own content
// scripts) — and posts the answers back (serviceClients/bridge.ts).
startBridge({ win: window, transport: createServiceWorkerTransport(), services: SERVED_SERVICES });
