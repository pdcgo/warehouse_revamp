import type { WalletPageRuntime } from "../platform";
import type { PageWindow } from "../serviceClients/protocol";
import { FILTER_KIND, isAskMessage, isFilterNote } from "./protocol";
import type { FilterMessage } from "./protocol";

// THE WALLET PAGE'S BRIDGE — the ISOLATED-world content script (entries/content/walletFilterBridge.ts) beside the hook
// (pageHook.ts) on Seller Centre's wallet page, in BOTH builds (penyelesaian-lists-shopees-income, its 🔄 *On the wallet
// page, Penyelesaian follows the page's filter*). The page's MAIN world cannot reach the extension; this script can:
//   a note from the page's OWN window, in the note's shape   → kept as the LAST filter, numbered (the page's n-th new
//                                                              list request since it loaded) and sent to the extension
//                                                              at once (`runtime.send` — the side panel follows it
//                                                              while this tab is its active one)
//   a message from another window (a frame), another shape   → not read, nothing sent (the page clients' rule,
//                                                              serviceClients/bridge.ts)
//   the panel's ask, "what is your last filter?"            → that last one; null while the page has asked nothing
//                                                              (a panel opened after the page asked)
// It calls no `chrome.*` itself: `runtime` is handed in — platform.ts `walletPageRuntime` in the content script, a fake
// in a unit test.

export interface WalletFilterBridgeOptions {
  win: PageWindow;
  runtime: WalletPageRuntime;
}

/** Starts reading the hook's notes and answering the panel's asks. Returns the stop. */
export function startWalletFilterBridge(options: WalletFilterBridgeOptions): () => void {
  const { win, runtime } = options;
  let last: FilterMessage | null = null;

  const onNote = (event: MessageEvent) => {
    if (event.source !== win || !isFilterNote(event.data)) {
      return;
    }

    const { begin_time, end_time, transaction_types } = event.data.filter;

    last = { kind: FILTER_KIND, filter: { begin_time, end_time, transaction_types: [...transaction_types] }, seq: (last?.seq ?? 0) + 1 };
    runtime.send(last);
  };

  win.addEventListener("message", onNote);
  const stopAnswering = runtime.onTabMessage((message) => (isAskMessage(message) ? last : undefined));

  return () => {
    win.removeEventListener("message", onNote);
    stopAnswering();
  };
}
