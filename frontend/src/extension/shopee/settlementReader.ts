import type { ShopeeOrderPageWait } from "./pageReader";
import type { WalletTransaction } from "./settlement";

// THE WALLET READER — the function ExtractSettlementList runs INSIDE a Seller Centre tab (services/shopeeSettlement.ts,
// through `chrome.scripting.executeScript`). Chrome SERIALISES it into the page: it may use nothing from outside its own
// body — no imports, no closures, no helper of this file or of pageReader.ts; every helper is declared inside it — and
// what it returns crosses back by structured clone (plain values only).
//
// So its sign-in check and its `api()` are the ORDER reader's (pageReader.ts `readShopeeOrderPage`) written out again
// — the same login test, the same `shop_info` session check, the same `SPC_CDS` / `SPC_CDS_VER=2` query — with `api()`
// taking a JSON body, which makes the call a POST, as the list reader's. A change to one is a change to all of them:
// settlementReader.test.ts runs this one and the order reader on the same signed-out pages.
//
// The TRANSACTIONS are Seller Centre's own read of them — the one its wallet page, *Saldo Saya*
// (`/portal/finance/wallet/shopeepay`), makes for its table (penyelesaian-lists-shopees-income,
// docs/technical/frontend/san_warehouse_extension_decision.md): `POST /api/v4/seller/local_wallet/get_wallet_transactions`
// with `{ wallet_provider: 0, begin_time, end_time, transaction_types, limit, cursor? }` — the cursor at the body's TOP
// level (a `pagination.cursor` is ignored: it answers page 1 again) — → `{ error, error_msg, data: { transactions,
// next_cursor, pagination: { has_more, … } } }` (`error` / `error_msg`, not the order reads' `code` / `message`). It hands
// back only the fields the mapping reads, RAW (shopee/settlement.ts checks and maps them outside the page); no balance,
// no refund number, none of the null-able extras.
//
// SHOPEE'S OWN TITLE (the decision's 🔄 *Shopee's own title and reason are read too*): the page titles a transaction by
// its `txn_title` — a KEY of the page's catalogue — when set. A key shopee/walletLabels.ts names already
// (`run.knownTitleKeys`) is left to it; every other key is looked up in the Indonesian catalogue files THIS TAB has
// loaded — its resource entries ending `/id.col<n>.json`, none named here — each file fetched at most once a read, the
// first file holding a key giving its words (`shopee_title`, raw: the mapping fills its placeholders). No such file,
// a key in none, a file that does not read or parse: no `shopee_title` — the lookup never fails the read.

/** Seller Centre's wallet read — for the tests and the stubs; the reader writes it out again (it is serialised). */
export const WALLET_TRANSACTIONS_PATH = "/api/v4/seller/local_wallet/get_wallet_transactions";

/**
 * Every transaction type the wallet page asks for — its "all types", as its own default request sends them (read in
 * the owner's browser, 2026-12-05). Sent as it is: which id is which type (*Tipe Transaksi*) is not mapped, only 101
 * (the income of an order) — so no filter by type is offered.
 */
export const WALLET_TRANSACTION_TYPES: readonly number[] = [
  101, 102, 402, 401, 404, 405, 460, 406, 407, 408, 412, 415, 416, 417, 411, 461, 413, 414, 418, 419, 464, 462, 463, 465,
  468, 469, 471, 472, 473, 477, 474, 478, 479, 483, 484, 502, 501, 503, 450, 301, 504, 505, 302, 451, 203, 201, 4001, 4000,
  801, 802,
];

/**
 * The reader's answer: signed in, with the page's transactions and Shopee's `next_cursor` and `pagination.has_more` as
 * it gave them (`given`), or with Seller Centre refusing the read — its `error` and `error_msg` (ExtractSettlementList
 * answers `failed_precondition`); or not signed in to Seller Centre, and why.
 */
export type ShopeeWalletPageAnswer =
  | { signedIn: true; given: true; transactions: WalletTransaction[]; nextCursor: unknown; hasMore: unknown }
  | { signedIn: true; given: false; code: number; message: string }
  | { signedIn: false; reason: string };

/** What the reader is run with: which time, which types, which page, and how it waits. */
export interface ShopeeWalletPageRun extends ShopeeOrderPageWait {
  /** 00:00 WIB of the first day and 23:59:59 WIB of the last, unix seconds — Shopee's `begin_time` / `end_time`. */
  beginTime: number;
  endTime: number;
  /** Shopee's `transaction_types` — `WALLET_TRANSACTION_TYPES`. */
  types: readonly number[];
  /** How many transactions a page — the page's own 20. */
  limit: number;
  /** The page to read — an earlier page's `next_cursor`, sent at the body's TOP level; absent: the first page. */
  cursor?: string;
  /** The catalogue keys shopee/walletLabels.ts names (`WALLET_TITLE_KEYS`): a `txn_title` naming one is not looked up.
   *  Absent: every `txn_title` is. */
  knownTitleKeys?: readonly string[];
}

/**
 * Reads Seller Centre's wallet transactions in the tab it runs in — any Seller Centre page. Not signed in — the page is
 * Seller Centre's login, or `shop_info` does not answer `code: 0` (the order reader's check) — answers `signedIn: false`
 * with the reason. Signed in, it POSTs `get_wallet_transactions` for `run.beginTime`..`run.endTime` and `run.types`,
 * `run.limit` a page from `run.cursor`: `error: 0` → `given` with each transaction's mapped fields, `data.next_cursor` and
 * `data.pagination.has_more`, raw; any other `error`, or an answer that is not JSON → `given: false` with Seller
 * Centre's code and message.
 */
export async function readShopeeWalletPage(run: ShopeeWalletPageRun): Promise<ShopeeWalletPageAnswer> {
  const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  // Polls `test` every `run.everyMs` until it holds or `run.waitMs` has passed — timers only: a background tab gets no
  // animation frames.
  const until = async (test: () => boolean): Promise<boolean> => {
    const end = Date.now() + run.waitMs;

    while (!test()) {
      if (Date.now() >= end) {
        return false;
      }

      await sleep(run.everyMs);
    }

    return true;
  };

  // Seller Centre's session token for its own API calls — the `SPC_CDS` cookie, sent back in each call's query.
  const cds = () => (document.cookie.match(/(?:^|;\s*)SPC_CDS=([^;]+)/) || [])[1] || "";

  // One call of Seller Centre's own JSON API, from the page (its cookies), as San Remote's `api()`; with a `body`, a POST
  // of it as JSON. An answer that is not JSON (an HTML error page, a gateway) reads as `{ code: -1, message }`.
  const api = async (path: string, body?: unknown): Promise<Record<string, unknown>> => {
    const query = new URLSearchParams({ SPC_CDS: cds(), SPC_CDS_VER: "2" });
    const init: RequestInit =
      body === undefined
        ? { credentials: "include", headers: { accept: "application/json" } }
        : {
            method: "POST",
            credentials: "include",
            headers: { accept: "application/json", "content-type": "application/json" },
            body: JSON.stringify(body),
          };
    const res = await fetch(`${path}?${query}`, init);
    const text = await res.text();

    try {
      const parsed: unknown = JSON.parse(text);

      return parsed !== null && typeof parsed === "object" ? (parsed as Record<string, unknown>) : { code: -1, message: `not an object: ${text.slice(0, 200)}` };
    } catch {
      return { code: -1, message: `HTTP ${res.status}: ${text.slice(0, 200)}` };
    }
  };

  // Seller Centre's login, as San Remote's `state().signin` recognises it.
  const signInPage = () => /^\/account\/(signin|login)/.test(location.pathname) || /accounts\.shopee/.test(location.host);

  await until(() => signInPage() || cds() !== "");

  if (signInPage()) {
    return { signedIn: false, reason: `the tab is at ${location.href}` };
  }

  const shop = await api("/api/selleraccount/shop_info/");

  if (shop.code !== 0) {
    return { signedIn: false, reason: `the shop does not read (${shop.code ?? -1} ${shop.message ?? ""})` };
  }

  // A key one level down when its parent is an object, else `undefined` — Seller Centre's answer is not trusted to have
  // the shape.
  const at = (value: unknown, key: string): unknown =>
    value !== null && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;
  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

  // The page's own body — the cursor at its TOP level, and only when a later page is asked.
  const body: Record<string, unknown> = {
    wallet_provider: 0,
    begin_time: run.beginTime,
    end_time: run.endTime,
    transaction_types: [...run.types],
    limit: run.limit,
  };

  if (run.cursor !== undefined) {
    body.cursor = run.cursor;
  }

  const wallet = await api("/api/v4/seller/local_wallet/get_wallet_transactions", body);
  // The wallet read says `error` / `error_msg`; an answer that is not JSON came back as `code` / `message`.
  const error = typeof wallet.error === "number" ? wallet.error : typeof wallet.code === "number" ? wallet.code : -1;

  if (error !== 0) {
    const message = typeof wallet.error_msg === "string" ? wallet.error_msg : typeof wallet.message === "string" ? wallet.message : "";

    return { signedIn: true, given: false, code: error, message };
  }

  const listed = list(at(wallet.data, "transactions"));

  // A transaction's `txn_title` — Shopee's catalogue key for its title — trimmed; "" when it has none.
  const titleKeyOf = (t: unknown): string => {
    const key = at(t, "txn_title");

    return typeof key === "string" ? key.trim() : "";
  };

  // The keys to look up — set, and not one walletLabels.ts names — and the words found for each.
  const known = new Set(run.knownTitleKeys ?? []);
  const wanted = new Set(listed.map(titleKeyOf).filter((key) => key !== "" && !known.has(key)));
  const titles = new Map<string, string>();

  if (wanted.size > 0) {
    try {
      // The Indonesian catalogue files this tab has loaded, each once, in the order it loaded them.
      const files = [
        ...new Set(
          performance
            .getEntriesByType("resource")
            .map((entry) => entry.name)
            .filter((name) => /\/id\.col\d+\.json(?:[?#]|$)/.test(name)),
        ),
      ];

      for (const file of files) {
        if (titles.size === wanted.size) {
          break;
        }

        try {
          const res = await fetch(file, { credentials: "omit", cache: "force-cache" });

          if (res.status < 200 || res.status > 299) {
            continue;
          }

          const catalogue: unknown = JSON.parse(await res.text());

          for (const key of wanted) {
            const words = at(catalogue, key);

            if (!titles.has(key) && typeof words === "string" && words.trim() !== "") {
              titles.set(key, words);
            }
          }
        } catch {
          // A file that does not read or parse holds nothing — the next one is asked.
        }
      }
    } catch {
      // No resource entries to read — no title found.
    }
  }

  const transactions: WalletTransaction[] = listed.map((t) => {
    const found = titles.get(titleKeyOf(t));

    return {
      transaction_id: at(t, "transaction_id"),
      transaction_type: at(t, "transaction_type"),
      money_flow: at(t, "money_flow"),
      amount: at(t, "amount"),
      create_time: at(t, "create_time"),
      comment: at(t, "comment"),
      order_id: at(t, "order_id"),
      order_sn: at(t, "order_sn"),
      user_name: at(t, "user_name"),
      product_name: at(t, "product_name"),
      item_length: at(t, "item_length"),
      txn_title: at(t, "txn_title"),
      reason: at(t, "reason"),
      status: at(t, "status"),
      ...(found !== undefined ? { shopee_title: found } : {}),
    };
  });

  return {
    signedIn: true,
    given: true,
    transactions,
    nextCursor: at(wallet.data, "next_cursor"),
    hasMore: at(at(wallet.data, "pagination"), "has_more"),
  };
}
