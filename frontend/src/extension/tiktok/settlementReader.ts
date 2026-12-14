import type { TiktokPageWait } from "./shopReader";

// THE TRANSAKSI PAGE'S READER — the function `TiktokSettlementService.ExtractSettlementList` and
// `ExtractSettlementDetail` run INSIDE a TikTok Shop Seller Center tab (services/tiktokSettlement.ts, through
// `chrome.scripting.executeScript`, the extension's ISOLATED world). Chrome SERIALISES it into the page: it may use
// nothing from outside its own body — no imports, no closures, no helper of this file or of shopReader.ts; every helper
// is declared inside it — and what it returns crosses back by structured clone (plain values only). So its sign-in check
// is the shop reader's (shopReader.ts `readTiktokShopPage`) written out again: the same open-shop cookie wait, the same
// `get_all_sellers` POST with the page's cookies, the same `{code, message, data}` answer — settlementReader.test.ts runs
// both readers on the same signed-out pages.
//
// What it reads is step 5's probe (the-panel-also-reads-tiktok-shop, its 🔄 *Step 5's probe*, read in the owner's
// signed-in Seller Center — keys, types and enums only):
//   the list    `GET /api/v1/pay/statement/order/list?pagination_type=1&from=<offset>&size=<n>&terminal_type=1&
//               page_type=6&settlement_status=<2 Selesai · 1 Untuk Dibayar>&need_total_amount=false&
//               no_need_sku_record=true&statement_version=0` + the period: `settlement_time_lower/upper` (Selesai) or
//               `place_time_lower/upper` (Untuk Dibayar), in MILLISECONDS — a plain same-origin GET with the page's
//               cookies, no header or common query needed → `data.order_records[]`, `total_record`,
//               `search_next_has_more`
//   a detail    `GET /api/v1/pay/statement/transaction/detail?terminal_type=1&page_type=8&statement_detail_id=<id>&
//               statement_version=0` → `data.order_record.out_come.fee_list[]` — one call per id, one after another
// Each row hands back only the fields the mapping reads (tiktok/settlement.ts — `TiktokStatementRecord`), RAW: no sku,
// no buyer, no shipping; a detail only its out lines' `type` and `amount.amount`. The mapping checks and maps them
// outside the page.

/** One `order_records[]` row as the mapping reads it — every value `unknown`: it comes from a page. Only these keys
 *  are handed back. */
export interface TiktokStatementRecord {
  statement_detail_id: unknown;
  reference_id: unknown;
  trade_order_id: unknown;
  trade_type: unknown;
  settlement_status: unknown;
  /** Milliseconds, as text. */
  placed_time: unknown;
  settlement_time: unknown;
  estimate_settle_time: unknown;
  to_settle_reason: unknown;
  /** `{amount: "<whole rupiah, signed, as text>", currency, …}` — only `amount` handed back. */
  settlement_amount: { amount: unknown };
  earning_amount: { amount: unknown };
  fees: { amount: unknown };
  /** An adjustment's own kind and words — `undefined` on a row without one. */
  other_fee: { type: unknown; starling: { starling_text: unknown } } | undefined;
}

/** One detail's out line, as the mapping reads it. */
export interface TiktokStatementFeeLine {
  type: unknown;
  amount: unknown;
}

/** What the list read asks: the tab (Seller Center's `settlement_status`), the page (`from`, `size`) and the period —
 *  by which time (`settlement_time` on Selesai, `place_time` on Untuk Dibayar), its bounds in MILLISECONDS. */
export interface TiktokStatementListAsk {
  settlementStatus: 1 | 2;
  from: number;
  size: number;
  timeKey: "settlement_time" | "place_time";
  lowerMs: number;
  upperMs: number;
}

/** What the reader is run with: how it waits, and what it asks — a page of the list, or the detail of each id. */
export interface TiktokStatementRun extends TiktokPageWait {
  ask: { list: TiktokStatementListAsk } | { detail: { ids: string[] } };
}

/**
 * The reader's answer: signed in, with what Seller Center gave (the list's rows, `total_record` and
 * `search_next_has_more`; or each id's out lines, in the ids' order); signed in with Seller Center refusing a read (a
 * code other than 0, or not JSON — the first refusal ends the read), its code and message; or not signed in, and why
 * (`get_all_sellers` answering a code other than 0, or not JSON).
 */
export type TiktokStatementPageAnswer =
  | { signedIn: true; given: true; records: TiktokStatementRecord[]; total: unknown; hasMore: unknown }
  | { signedIn: true; given: true; details: { id: string; lines: TiktokStatementFeeLine[] }[] }
  | { signedIn: true; given: false; code: number; message: string }
  | { signedIn: false; reason: string };

/** Seller Center's calls this reader makes. */
export const STATEMENT_LIST = "/api/v1/pay/statement/order/list";
export const STATEMENT_DETAIL = "/api/v1/pay/statement/transaction/detail";

/**
 * Reads a page of the Transaksi list, or the detail of each asked row, in the Seller Center tab it runs in — any Seller
 * Center page: the calls need only the page's cookies. It waits (timers only: a background tab gets no animation frames)
 * up to `run.waitMs` for the page's open-shop cookie, then checks the session with `get_all_sellers` — the shop reader's
 * check: a code other than 0, or an answer that is not JSON, is not signed in — and only then reads.
 */
export async function readTiktokStatementPage(run: TiktokStatementRun): Promise<TiktokStatementPageAnswer> {
  const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  // Polls `test` every `run.everyMs` until it holds or `run.waitMs` has passed.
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

  // The open shop's seller_id — the cookie's value, "" when the page has none.
  const openSellerId = () => (document.cookie.match(/(?:^|;\s*)oec_seller_id_unified_seller_env=([^;]*)/) || [])[1] || "";

  // Seller Center's answer read as JSON; an answer that is not JSON (an HTML error page, a gateway) reads as
  // `{ code: -1, message }`.
  const json = async (res: { status: number; text: () => Promise<string> }): Promise<{ code?: unknown; message?: unknown; data?: unknown }> => {
    const text = await res.text();

    try {
      return JSON.parse(text) as { code?: unknown; message?: unknown; data?: unknown };
    } catch {
      return { code: -1, message: `HTTP ${res.status}: ${text.slice(0, 200)}` };
    }
  };

  // One POST of Seller Center's own JSON API, from the page (its cookies) — the sign-in check.
  const post = async (path: string, body: unknown) =>
    json(
      await fetch(path, {
        method: "POST",
        credentials: "include",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );

  // One GET of Seller Center's own JSON API, its query in the page's order — the list and the detail.
  const get = async (path: string, query: [string, string][]) =>
    json(await fetch(`${path}?${new URLSearchParams(query).toString()}`, { credentials: "include", headers: { accept: "application/json" } }));

  // A key one level down when its parent is an object, else `undefined` — Seller Center's answer is not trusted to have
  // the shape; a list, else none.
  const at = (value: unknown, key: string): unknown =>
    value !== null && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;
  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
  const codeOf = (answer: { code?: unknown }) => (typeof answer.code === "number" ? answer.code : -1);
  const messageOf = (answer: { message?: unknown }) => (typeof answer.message === "string" ? answer.message : "");

  // One row, only the keys the mapping reads.
  const pick = (row: unknown) => {
    const otherFee = at(row, "other_fee");

    return {
      statement_detail_id: at(row, "statement_detail_id"),
      reference_id: at(row, "reference_id"),
      trade_order_id: at(row, "trade_order_id"),
      trade_type: at(row, "trade_type"),
      settlement_status: at(row, "settlement_status"),
      placed_time: at(row, "placed_time"),
      settlement_time: at(row, "settlement_time"),
      estimate_settle_time: at(row, "estimate_settle_time"),
      to_settle_reason: at(row, "to_settle_reason"),
      settlement_amount: { amount: at(at(row, "settlement_amount"), "amount") },
      earning_amount: { amount: at(at(row, "earning_amount"), "amount") },
      fees: { amount: at(at(row, "fees"), "amount") },
      other_fee:
        otherFee !== null && typeof otherFee === "object"
          ? { type: at(otherFee, "type"), starling: { starling_text: at(at(otherFee, "starling"), "starling_text") } }
          : undefined,
    };
  };

  await until(() => openSellerId() !== "");

  const session = await post("/api/v1/seller/workbench/get_all_sellers", {});

  if (session.code !== 0) {
    return { signedIn: false, reason: `Seller Center does not name its shops (${codeOf(session)} ${messageOf(session)})` };
  }

  if ("detail" in run.ask) {
    const details: { id: string; lines: { type: unknown; amount: unknown }[] }[] = [];

    for (const id of run.ask.detail.ids) {
      const got = await get("/api/v1/pay/statement/transaction/detail", [
        ["terminal_type", "1"],
        ["page_type", "8"],
        ["statement_detail_id", id],
        ["statement_version", "0"],
      ]);

      if (got.code !== 0) {
        return { signedIn: true, given: false, code: codeOf(got), message: messageOf(got) };
      }

      const lines = list(at(at(at(got.data, "order_record"), "out_come"), "fee_list")).map((line) => ({
        type: at(line, "type"),
        amount: at(at(line, "amount"), "amount"),
      }));

      details.push({ id, lines });
    }

    return { signedIn: true, given: true, details };
  }

  const ask = run.ask.list;
  const listed = await get("/api/v1/pay/statement/order/list", [
    ["pagination_type", "1"],
    ["from", String(ask.from)],
    ["size", String(ask.size)],
    ["terminal_type", "1"],
    ["page_type", "6"],
    ["settlement_status", String(ask.settlementStatus)],
    ["need_total_amount", "false"],
    ["no_need_sku_record", "true"],
    ["statement_version", "0"],
    [`${ask.timeKey}_lower`, String(ask.lowerMs)],
    [`${ask.timeKey}_upper`, String(ask.upperMs)],
  ]);

  if (listed.code !== 0) {
    return { signedIn: true, given: false, code: codeOf(listed), message: messageOf(listed) };
  }

  return {
    signedIn: true,
    given: true,
    records: list(at(listed.data, "order_records")).map(pick),
    total: at(listed.data, "total_record"),
    hasMore: at(listed.data, "search_next_has_more"),
  };
}
