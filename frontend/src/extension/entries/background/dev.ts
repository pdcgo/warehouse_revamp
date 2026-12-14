// THE DEV COPY'S SERVICE WORKER — the background entry `vite.extension.config.ts` builds in development mode only
// (`npm run dev`'s watch, `--mode development` → frontend/dist-extension/), still emitted as background.js. The CS build
// (`san extension build san_warehouse_extension`) builds main.ts alone, so its bundle carries none of this
// (the-dev-copy-carries-san-remote, docs/technical/frontend/san_warehouse_extension_decision.md).
//
// = the CS build's service worker, as it is (main.ts: OUR one `serveServiceWorker`, at the top level), PLUS San
// Remote's attach loop around the same routes (sanRemote/hubLink.ts): the dev copy attaches to `san_remote serve`,
// runs its tab and JavaScript commands in this browser, and serves `ShopeeOrderService` to Go / the san_remote CLI /
// an agent through the hub. The hub must admit this copy's id: `san_remote serve --extension-id <its id>
// --extension-id kmlmiiljeiakjbilabmpdiegmoagkmkg` (the id is on chrome://extensions).
import "./main";

import { startHubLink } from "../../sanRemote/hubLink";
import { servedRoutes } from "../../services/routes";

// ⚠ AT THE TOP LEVEL, as main.ts's serveServiceWorker: the "reattach" alarm that wakes a stopped worker reaches only a
// listener added while the script first ran.
startHubLink({ routes: servedRoutes() });
