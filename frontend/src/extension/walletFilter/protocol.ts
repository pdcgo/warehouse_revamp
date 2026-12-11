import { WALLET_PAGE_MATCHES } from "../buildManifest";
import { WALLET_TRANSACTIONS_PATH } from "../shopee/settlementReader";

// THE WALLET PAGE'S FILTER — what Seller Centre's wallet page (*Saldo Saya*, `/portal/finance/wallet/shopeepay`) asks its
// own transaction list for, read where the page sends it, so the side panel's Penyelesaian tab lists the same while that
// page is the panel's tab (penyelesaian-lists-shopees-income — its 🔄 *On the wallet page, Penyelesaian follows the page's
// filter*; owner: "when i click "terapkan" in filter, settlement not refresh", A). Shopee's filter never shows in the
// address: Terapkan, Atur Ulang and a date pick each re-send `get_wallet_transactions` with the new filter in its body.
// What the three parts share:
//
//   wallet page, MAIN world               extension, ISOLATED world             the side panel
//   pageHook.ts reads the page's   ──post──▶ bridge.ts keeps the last,  ──runtime──▶ follow.tsx: from the panel's tab?
//   own list request (fetch / XHR)           numbers each new one        .sendMessage   → ExtractSettlementList with it
//   — read, never changed                    ◀───── tabs.sendMessage: "what is your last filter?" (an ask) ─────
//
// A request carrying a `cursor` is the page loading MORE of the list it shows — the same filter, never a new one.

/** Whether an address is a wallet page — one the two content scripts run on (buildManifest.ts `WALLET_PAGE_MATCHES`, a
 *  match pattern ending in `*`). */
export function isWalletPageUrl(url: string | undefined): boolean {
  return url !== undefined && WALLET_PAGE_MATCHES.some((match) => url.startsWith(match.slice(0, -1)));
}

/** The page's filter in the page's own words (its request body's keys): unix seconds, and its transaction type ids. */
export interface WalletFilter {
  begin_time: number;
  end_time: number;
  transaction_types: number[];
}

/** The `source` of the note the MAIN-world hook posts on the page's own window — one per new list request. */
export const NOTE_SOURCE = "san-warehouse-extension/wallet-filter/note";

export interface FilterNote {
  source: typeof NOTE_SOURCE;
  filter: WalletFilter;
}

/** The `kind` of what the bridge tells the extension at each new filter (chrome.runtime.sendMessage) — and answers an ask
 *  with. */
export const FILTER_KIND = "swx-wallet-filter";

export interface FilterMessage {
  kind: typeof FILTER_KIND;
  filter: WalletFilter;
  /** Which new list request of the page it is since the page loaded — 1, 2, … — so pressing Terapkan again reads again. */
  seq: number;
}

/** The `kind` of the panel's ask (chrome.tabs.sendMessage): "what is your last filter?" — answered with the last
 *  FilterMessage, or null while the page has asked nothing. */
export const ASK_KIND = "swx-wallet-filter-ask";

export interface AskMessage {
  kind: typeof ASK_KIND;
}

function isRecord(data: unknown): data is Record<string, unknown> {
  return typeof data === "object" && data !== null;
}

function isWhole(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

/** A filter's shape: whole begin and end times, and at least one whole type id. */
export function isWalletFilter(data: unknown): data is WalletFilter {
  return (
    isRecord(data) &&
    isWhole(data.begin_time) &&
    isWhole(data.end_time) &&
    Array.isArray(data.transaction_types) &&
    data.transaction_types.length > 0 &&
    data.transaction_types.every(isWhole)
  );
}

/** A `cursor` that asks a later page: anything but absent, null, "" or 0. */
function asksLaterPage(cursor: unknown): boolean {
  return cursor !== undefined && cursor !== null && cursor !== "" && cursor !== 0;
}

/**
 * The filter a body of the page's `get_wallet_transactions` asks — its `begin_time`, `end_time` and `transaction_types`,
 * nothing else — or undefined: not a JSON text, not the filter's shape, or a body carrying a `cursor` (the page loading
 * more of the list it shows: the same filter, not a new one).
 */
export function walletFilterOfBody(body: unknown): WalletFilter | undefined {
  if (typeof body !== "string") {
    return undefined;
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(body);
  } catch {
    return undefined;
  }

  if (!isRecord(parsed) || asksLaterPage(parsed.cursor)) {
    return undefined;
  }

  const filter = { begin_time: parsed.begin_time, end_time: parsed.end_time, transaction_types: parsed.transaction_types };

  return isWalletFilter(filter) ? { ...filter, transaction_types: [...filter.transaction_types] } : undefined;
}

/** Whether a request goes to the wallet list's read on the page's own site (`pageHref`'s origin). */
export function isWalletTransactionsRequest(url: string | undefined, pageHref: string): boolean {
  if (url === undefined) {
    return false;
  }

  try {
    const page = new URL(pageHref);
    const target = new URL(url, page);

    return target.origin === page.origin && target.pathname === WALLET_TRANSACTIONS_PATH;
  } catch {
    return false;
  }
}

/** A note the hook posted — the bridge reads nothing else. */
export function isFilterNote(data: unknown): data is FilterNote {
  return isRecord(data) && data.source === NOTE_SOURCE && isWalletFilter(data.filter);
}

/** A filter the bridge sent — the panel reads nothing else. */
export function isFilterMessage(data: unknown): data is FilterMessage {
  return isRecord(data) && data.kind === FILTER_KIND && isWalletFilter(data.filter) && isWhole(data.seq) && data.seq >= 1;
}

/** The panel's ask — the bridge answers nothing else. */
export function isAskMessage(data: unknown): data is AskMessage {
  return isRecord(data) && data.kind === ASK_KIND;
}

/**
 * The filter a message brings the panel — or undefined: no wallet tab followed (`followedTabId` undefined: the active tab
 * is another page), a message from ANOTHER tab than the followed one (`senderTabId` — Chrome's `sender.tab.id`), or not a
 * filter's shape.
 */
export function filterFromTab(message: unknown, senderTabId: number | undefined, followedTabId: number | undefined): FilterMessage | undefined {
  if (followedTabId === undefined || senderTabId !== followedTabId || !isFilterMessage(message)) {
    return undefined;
  }

  return message;
}
