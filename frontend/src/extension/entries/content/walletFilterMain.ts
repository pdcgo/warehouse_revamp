import { hookWalletRequests } from "../../walletFilter/pageHook";

// THE WALLET PAGE'S HOOK — a content script in the page's MAIN world (`"world": "MAIN"`, buildManifest.ts
// `WALLET_CONTENT_SCRIPTS`) on Seller Centre's wallet page only, in BOTH builds — not a debugging aid
// (penyelesaian-lists-shopees-income, its 🔄 *On the wallet page, Penyelesaian follows the page's filter*). Built by
// vite.extension.config.ts as ONE self-contained classic script (an IIFE: Chrome cannot load a content script's imports)
// under the fixed name wallet-filter-main.js, at `document_start` so its hook is in before the page's first request.
//
// It wraps the page's fetch and XMLHttpRequest to READ each get_wallet_transactions body — never to change it — and posts
// the filter it asks to the isolated bridge (walletFilterBridge.ts) on the page's own window (walletFilter/pageHook.ts).
hookWalletRequests(window);
