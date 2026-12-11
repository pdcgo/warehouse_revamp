import { useEffect, useState } from "react";
import { createServiceWorkerTransport } from "@wargasipil/connectrpc-service-worker";

import { SidePanelForTab } from "../../pages/sidepanel";
import { extensionPlatform } from "../../platform";
import { ServiceWorkerTransportProvider } from "../../services/serviceWorkerTransport";
import { mountExtensionPage } from "../mount";

// Chrome's side panel — extension/sidepanel.html, opened by the popup's Open on ONE tab as `sidepanel.html?tab=<id>`
// (the-side-panel-belongs-to-the-tab-it-was-opened-on): it shows only on that tab and reads THAT tab — what it loads
// next too — never the window's active tab (platform.ts `watchPanelTabUrl`).
//
// Its tab's order comes from the extension's SERVICE WORKER (`ShopeeOrderService.OrderInfo`, over chrome.runtime
// ports through the owner's @wargasipil/connectrpc-service-worker — its-parts-talk-through-connectrpc-service-worker):
// this entry is the one page file importing the package, and hands its transport to the panel through the seam.
// ⛔ NO PAGE READER YET (the owner has not supplied a Shopee page): the worker answers the order's id alone, so a Shopee
// order page shows as "cannot be read yet"; the order view itself is fed only by the stories until the reader is built.
const serviceWorker = createServiceWorkerTransport();

function LiveSidePanel() {
  const [url, setUrl] = useState<string | undefined>(undefined);

  useEffect(() => extensionPlatform.watchPanelTabUrl(setUrl), []);

  return (
    <ServiceWorkerTransportProvider transport={serviceWorker}>
      <SidePanelForTab url={url} />
    </ServiceWorkerTransportProvider>
  );
}

mountExtensionPage(<LiveSidePanel />, "sidepanel");
