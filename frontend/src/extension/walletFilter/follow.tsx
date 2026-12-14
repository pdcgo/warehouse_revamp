import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";

import { extensionPlatform } from "../platform";
import type { PanelTab } from "../platform";
import { ASK_KIND, filterFromTab, isFilterMessage, isWalletPageUrl } from "./protocol";
import type { FilterMessage } from "./protocol";

// THE PANEL FOLLOWING THE WALLET PAGE (penyelesaian-lists-shopees-income, its 🔄 *On the wallet page, Penyelesaian
// follows the page's filter*; owner, A: follow the page while it is the active tab, own filters elsewhere). What the
// Penyelesaian tab reads with, from the PANEL'S OWN TAB — the tab it was opened on, the only tab that shows it
// (the-side-panel-belongs-to-the-tab-it-was-opened-on) — (`asking` until the source names it):
//   a wallet page (WALLET_PAGE_MATCHES)   → asks its bridge for the page's last filter (chrome.tabs.sendMessage) —
//                                           `asking` until it answers (at most `followLimits.askMs`) — then `page`
//                                           with it, or `own` while the page has asked nothing; each new filter the
//                                           bridge sends FROM THAT TAB (`sender.tab.id`) → `page` with it (a new read)
//   any other page, or no readable tab    → `own`: the tab's own direction and period, as before
// A message from another tab — a wallet page in another tab — is not followed. The seam is the context's
// `WalletFilterSource`: Chrome's (platform.ts) unless a story provides a fake; outside the extension Chrome's answers no
// tab, so the tab keeps its own filters.

/** Where the panel learns its tab and the wallet page's filter — Chrome's, or a story's fake. */
export interface WalletFilterSource {
  /** Calls `onTab` with the panel's own tab now and each time it loads another page; returns the stop. */
  watchPanelTab(onTab: (tab: PanelTab | undefined) => void): () => void;
  /** Asks the tab's wallet bridge for the page's last filter: its answer — undefined when nothing answers. */
  ask(tabId: number): Promise<unknown>;
  /** Calls `listener` with each message a content script sends the extension, and the id of its tab; returns the stop. */
  onTabMessage(listener: (message: unknown, senderTabId: number | undefined) => void): () => void;
}

/** Chrome's — the live panel's. */
export const chromeWalletFilterSource: WalletFilterSource = {
  watchPanelTab: (onTab) => extensionPlatform.watchPanelTab(onTab),
  ask: (tabId) => extensionPlatform.askTab(tabId, { kind: ASK_KIND }),
  onTabMessage: (listener) => extensionPlatform.onTabMessage(listener),
};

const WalletFilterSourceContext = createContext<WalletFilterSource>(chromeWalletFilterSource);

/** A story's seam: the source the Penyelesaian tab follows. */
export function WalletFilterSourceProvider({ source, children }: { source: WalletFilterSource; children: ReactNode }) {
  return <WalletFilterSourceContext.Provider value={source}>{children}</WalletFilterSourceContext.Provider>;
}

/** How long the panel waits for the wallet tab's answer before it takes its own filters (a tab loaded before the
 *  extension has no bridge to answer). */
export const followLimits = { askMs: 1500 };

/** What the Penyelesaian tab reads with: its own filters, nothing yet (asking the wallet tab), or the page's filter. */
export type PageFollow = { kind: "own" } | { kind: "asking" } | { kind: "page"; note: FilterMessage };

/** The wallet tab followed and what it last said (null: asked, nothing to follow yet). */
type Heard = { tabId: number; note: FilterMessage | null };

export function useWalletPageFollow(): PageFollow {
  const source = useContext(WalletFilterSourceContext);
  // null until the source has said which page its tab shows — `asking` meanwhile, so nothing is read with the tab's own
  // filters only to be read again with the page's a moment later.
  const [tab, setTab] = useState<PanelTab | undefined | null>(null);
  const [heard, setHeard] = useState<Heard | undefined>(undefined);

  useEffect(() => source.watchPanelTab(setTab), [source]);

  const followed = tab !== null && tab?.id !== undefined && isWalletPageUrl(tab.url) ? tab.id : undefined;

  useEffect(() => {
    if (followed === undefined) {
      return;
    }

    let live = true;
    // A filter the tab SENT is newer than whatever its answer to the ask says.
    let sent = false;

    const stop = source.onTabMessage((message, senderTabId) => {
      const note = filterFromTab(message, senderTabId, followed);

      if (live && note !== undefined) {
        sent = true;
        setHeard({ tabId: followed, note });
      }
    });
    const answered = (answer: unknown) => {
      if (live && !sent) {
        setHeard({ tabId: followed, note: isFilterMessage(answer) ? answer : null });
      }
    };
    // No answer in time → its own filters; an answer arriving later still counts.
    const timer = setTimeout(() => answered(undefined), followLimits.askMs);

    void source.ask(followed).then(
      (answer) => {
        clearTimeout(timer);
        answered(answer);
      },
      () => {
        clearTimeout(timer);
        answered(undefined);
      },
    );

    return () => {
      live = false;
      clearTimeout(timer);
      stop();
    };
  }, [source, followed]);

  if (tab === null) {
    return { kind: "asking" };
  }

  if (followed === undefined) {
    return { kind: "own" };
  }

  if (heard === undefined || heard.tabId !== followed) {
    return { kind: "asking" };
  }

  return heard.note === null ? { kind: "own" } : { kind: "page", note: heard.note };
}
