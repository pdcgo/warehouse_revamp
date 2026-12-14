import { walletPageRuntime } from "../../platform";
import { startWalletFilterBridge } from "../../walletFilter/bridge";

// THE WALLET PAGE'S BRIDGE — a content script in the extension's ISOLATED world beside the MAIN-world walletFilterMain.ts
// on Seller Centre's wallet page only (buildManifest.ts `WALLET_CONTENT_SCRIPTS`), in BOTH builds
// (penyelesaian-lists-shopees-income, its 🔄 *On the wallet page, Penyelesaian follows the page's filter*). Built by
// vite.extension.config.ts as ONE self-contained classic script under the fixed name wallet-filter-bridge.js.
//
// It keeps the page's last filter and tells the extension each new one (chrome.runtime.sendMessage — the side panel
// follows it while this tab is the active one), and answers the panel's ask for the last one (chrome.tabs.sendMessage),
// through platform.ts `walletPageRuntime` (walletFilter/bridge.ts).
startWalletFilterBridge({ win: window, runtime: walletPageRuntime });
