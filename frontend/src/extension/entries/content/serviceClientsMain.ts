import { SERVED_SERVICES } from "../../services/served";
import { createServiceClients } from "../../serviceClients/pageClient";

// THE DEV COPY'S PAGE CLIENTS — one `window.<service>Client` per served service (`window.shopeeOrderServiceClient`), a
// content script in the page's MAIN world (the dev manifest's `"world": "MAIN"`, buildManifest.ts
// `DEV_CONTENT_SCRIPTS`), on Seller Centre and this computer's pages only (the-dev-copy-puts-serviceclient-in-the-page).
// Built by vite.extension.config.ts in development mode alone, as ONE self-contained classic script (an IIFE: Chrome
// cannot load a content script's imports) under the fixed name service-clients-main.js; the CS build carries none of it.
//
// It runs WITH the page's own JavaScript, so it can reach nothing of the extension: each call goes through the
// isolated-world bridge (serviceClientsBridge.ts). The served services' descriptors are bundled in (services/served.ts),
// so the globals and their methods exist from the start — `await shopeeOrderServiceClient.OrderInfo()` in the page's
// DevTools console.
Object.assign(window, createServiceClients({ win: window, services: SERVED_SERVICES }));
