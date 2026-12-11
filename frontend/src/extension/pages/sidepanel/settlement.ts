import type { MessageInitShape } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";

import { SettlementFlow } from "../../../gen/san_warehouse_extension/shopee/v1/shopee_settlement_pb";
import type {
  ExtractSettlementListRequestSchema,
  ExtractSettlementListResponse,
  ShopeeSettlement,
} from "../../../gen/san_warehouse_extension/shopee/v1/shopee_settlement_pb";
import { NOT_SIGNED_IN } from "../../services/shopeeOrder";
import { periodDays } from "../../shopee/settlement";
import type { SettlementPeriod } from "../../shopee/settlement";
import { walletNoteOf } from "../../shopee/walletLabels";
import type { WalletNote } from "../../shopee/walletLabels";
import type { FilterMessage } from "../../walletFilter/protocol";

// THE PENYELESAIAN TAB'S RULES (penyelesaian-lists-shopees-income — the wallet page, *Saldo Saya*) — pure, so they are
// unit-tested beside the screen: what each direction and period asks ExtractSettlementList, how a row's amount is
// signed, how its pages read on screen, and what of Shopee's note a row and its detail show.

/** The tab's directions, as the wallet page's *Jenis Transaksi*: Semua (the default), Masuk, Keluar. */
export type SettlementView = "all" | "in" | "out";

/** The directions in the order they are drawn. */
export const SETTLEMENT_VIEWS: readonly SettlementView[] = ["all", "in", "out"];

/** The periods in the order they are drawn — Bulan Ini first (the wallet page's own default). */
export const SETTLEMENT_PERIODS: readonly SettlementPeriod[] = ["month", "week", "days30"];

/** What one direction + period asks — the first page's request (a later page adds its cursor): the period's days,
 *  counted on the Jakarta calendar today, and the direction (Semua: none — both). Following the wallet page instead
 *  (`page` — walletFilter/follow.tsx), the page's own filter alone. */
export interface SettlementAsk {
  flow: SettlementFlow;
  startDate: string;
  endDate: string;
  /** The wallet page's own filter, sent verbatim, and which of the page's list requests it is (`seq`): each new one —
   *  Terapkan again included — is a new read. */
  page?: { beginTime: number; endTime: number; transactionTypes: readonly number[]; seq: number };
}

const FLOW_OF_VIEW: Record<SettlementView, SettlementFlow> = {
  all: SettlementFlow.UNSPECIFIED,
  in: SettlementFlow.IN,
  out: SettlementFlow.OUT,
};

export function settlementAskOf(view: SettlementView, period: SettlementPeriod, now: Date = new Date()): SettlementAsk {
  return { flow: FLOW_OF_VIEW[view], ...periodDays(period, now) };
}

/** What following the wallet page asks (penyelesaian-lists-shopees-income, its 🔄 *On the wallet page, Penyelesaian
 *  follows the page's filter*): the filter its bridge last sent — no direction or days of the tab's own. */
export function pageAskOf(note: FilterMessage): SettlementAsk {
  const { begin_time, end_time, transaction_types } = note.filter;

  return {
    flow: SettlementFlow.UNSPECIFIED,
    startDate: "",
    endDate: "",
    page: { beginTime: begin_time, endTime: end_time, transactionTypes: [...transaction_types], seq: note.seq },
  };
}

/** The request one page of an ask sends ExtractSettlementList: its direction and days — or, following the wallet page,
 *  that page's types and time alone, verbatim — plus a later page's cursor. */
export function settlementRequestOf(ask: SettlementAsk, cursor?: string): MessageInitShape<typeof ExtractSettlementListRequestSchema> {
  const asked =
    ask.page !== undefined
      ? { transactionTypes: [...ask.page.transactionTypes], beginTime: BigInt(ask.page.beginTime), endTime: BigInt(ask.page.endTime) }
      : { flow: ask.flow, startDate: ask.startDate, endDate: ask.endDate };

  return cursor === undefined ? asked : { ...asked, cursor };
}

/** An ask's identity — what its reads and its "Muat Lagi" cursors are keyed by: another direction or period, another
 *  filter of the page, or the page's next request starts over at the first page. */
export function settlementAskKey(ask: SettlementAsk): string {
  if (ask.page !== undefined) {
    const { beginTime, endTime, transactionTypes, seq } = ask.page;

    return `page:${beginTime}:${endTime}:${transactionTypes.join(",")}:${seq}`;
  }

  return `${ask.flow}:${ask.startDate}:${ask.endDate}`;
}

/** A row's amount with its direction: in → positive (drawn "+Rp"), out → negative ("−Rp"); a direction Shopee did not
 *  give → as it is, unsigned; no amount → `undefined`. */
export function signedAmountOf(row: Pick<ShopeeSettlement, "amount" | "flow">): number | undefined {
  if (row.amount === undefined) {
    return undefined;
  }

  return row.flow === SettlementFlow.OUT ? -row.amount : row.amount;
}

/**
 * A row's note as the panel shows it (the 🔄 *A transaction reads as Shopee's page shows it*) — Shopee's `comment`
 * read by walletLabels.ts `walletNoteOf`, so a JSON note is NEVER drawn raw: its labelled fields, in Shopee's words,
 * less one that only repeats the row's own order number (drawn already, with its copy); a plain-text note's text, less
 * one that only repeats the row's title.
 */
export function settlementNoteOf(row: Pick<ShopeeSettlement, "description" | "orderSn" | "label">): WalletNote {
  const note = walletNoteOf(row.description);
  const fields = note.fields.filter((f) => !(f.key === "order_sn" && f.value === row.orderSn));
  const repeatsTitle = note.text !== undefined && note.text.toLowerCase() === row.label.trim().toLowerCase();

  return note.text === undefined || repeatsTitle ? { fields } : { fields, text: note.text };
}

/** The row's short muted line: the note's first labelled field ("Free Sample Order ID: …"), else Shopee's adjustment
 *  reason under its label (`reason` — "Alasan Penyesuaian: …", the 🔄 *Shopee's own title and reason are read too*),
 *  else the note's plain text; else none. */
export function noteLineOf(note: WalletNote, reason?: { label: string; value: string }): string | undefined {
  const first = note.fields[0];

  if (first !== undefined) {
    return `${first.label}: ${first.value}`;
  }

  return reason !== undefined ? `${reason.label}: ${reason.value}` : note.text;
}

/** What one page of a marketplace's list holds: its rows and the next page's cursor — Shopee's wallet page, and TikTok's
 *  Transaksi page too (components/TiktokSettlementList.tsx reads its pages with the same state rule). */
export interface SettlementPageData<R> {
  settlements: R[];
  nextCursor?: string;
}

/** One page's read, as the screen sees it (a TanStack query's result, narrowed). */
export interface SettlementPageRead<P extends SettlementPageData<unknown> = ExtractSettlementListResponse> {
  data: P | undefined;
  error: unknown;
  isFetching: boolean;
  isPending: boolean;
  /** The rows are the LAST list's, kept while this one reads (`listQuery`). */
  isPlaceholderData: boolean;
}

/**
 * The tab's list from its pages' reads (the first page, then each page "Muat Lagi" asked):
 *   the first page failed  → not-signed-in (failed_precondition naming the sign-in) or failed (anything else — Seller
 *                            Centre refusing the read included)
 *   the first page pending → loading
 *   else listed: every row of the pages read so far, in order; `next` — the cursor of a "Muat Lagi" (the last page read
 *   and still more; never while the rows are the last list's, kept as a placeholder — its cursor is not this list's),
 *   `loadingMore` while a later page reads, `moreFailed` when one did not read; `refreshing` while a page already drawn
 *   reads again (rule 10's overlay). A direction asked can leave a page with no row while Shopee still has more: the
 *   rows are then empty WITH a `next`.
 */
export type SettlementListState<R = ShopeeSettlement> =
  | { kind: "loading" }
  | { kind: "not-signed-in" }
  | { kind: "failed" }
  | {
      kind: "listed";
      rows: R[];
      next: string | undefined;
      loadingMore: boolean;
      moreFailed: boolean;
      refreshing: boolean;
    };

/** Whether a failed read says Seller Centre is not signed in (services/shopeeOrder.ts NOT_SIGNED_IN, failed_precondition)
 *  — Seller Centre refusing the read is failed_precondition too, but says so in its own words. */
export function isNotSignedIn(error: unknown): boolean {
  const e = ConnectError.from(error);

  return e.code === Code.FailedPrecondition && e.rawMessage.includes(NOT_SIGNED_IN);
}

export function settlementListStateOf<R = ShopeeSettlement>(pages: readonly SettlementPageRead<SettlementPageData<R>>[]): SettlementListState<R> {
  const [first, ...later] = pages;

  if (first === undefined || first.data === undefined) {
    if (first?.error) {
      return { kind: isNotSignedIn(first.error) ? "not-signed-in" : "failed" };
    }

    return { kind: "loading" };
  }

  const rows: R[] = [...first.data.settlements];
  let last: SettlementPageData<R> = first.data;
  let loadingMore = false;
  let moreFailed = false;

  for (const page of later) {
    if (page.data === undefined) {
      loadingMore = !page.error;
      moreFailed = Boolean(page.error);

      break;
    }

    rows.push(...page.data.settlements);
    last = page.data;
  }

  const allRead = !loadingMore && !moreFailed && !first.isPlaceholderData;

  return {
    kind: "listed",
    rows,
    next: allRead ? last.nextCursor : undefined,
    loadingMore,
    moreFailed,
    refreshing: pages.some((page) => page.data !== undefined && page.isFetching),
  };
}
