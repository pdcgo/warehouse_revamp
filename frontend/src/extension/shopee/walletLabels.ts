// SHOPEE'S OWN WORDS FOR A WALLET TRANSACTION — what Seller Centre's wallet page, *Saldo Saya*
// (`/portal/finance/wallet/shopeepay`), calls each transaction, and the labels it gives the fields of Shopee's note
// (penyelesaian-lists-shopees-income, docs/technical/frontend/san_warehouse_extension_decision.md — its 🔄 *A transaction
// reads as Shopee's page shows it*; owner: "why i found {"free_sample_order_id":…}", then "implement view").
//
// WHERE IT CAME FROM: derived by hand from the wallet page's own Indonesian catalogue and its bundle's transaction
// list (the TITLE chain, by `transaction_type`) and transaction detail (the LABELLED lines), read 2026-12-05 — a small
// table, not the catalogue. Shopee's words are shown as they are in BOTH panel languages, as its status words are.
// Pure, so it is unit-tested beside it and runs on either side (the mapping names each transaction with it; the panel
// reads the note with it).
//
// What the page computes and this table settles once (⚠ my reading of its bundle):
//   101 · 102           "Penghasilan dari Pesanan #{order}" — the order number filled in; with none, the words alone
//   201 · 203 · 4000 · 4001  "Penarikan": the page picks between Penarikan (a withdrawal asked by hand), Penarikan
//                       Otomatis and Biaya Penarikan Dana by fields the wallet read does not hand back (`source`,
//                       `withdrawal_type`), and prefixes a split's [Pembagian i/n] — the group's word stands for all
//   301 · 302 · 504 · 505  the page's refund title (computed apart from the chain, `macros.refundTitle`): "Pengembalian
//                       Dana untuk {order}" with an order number, else "Pengembalian Dana" — rebuilt here
//   460                 the page adds the validation month after the words; that month is not read — the words alone
//   502                 by the note: an `order_id` in it → "Pembayaran dengan Saldo Penjual"; `with_spm_description` →
//                       "Payment to Shopee"; else the top-up words, as 503
// NOT RESOLVED — 478, 479, 483, 484: the page's list names none of them and its catalogue holds no title for them (the
//   page then shows the title Shopee's answer carries itself, `txn_title`); no group word either. They answer "" and the
//   panel names them by their type ("Transaksi <type>") — unless that `txn_title` resolves (below).
//
// SHOPEE'S OWN TITLE — `txn_title` (the 🔄 *Shopee's own title and reason are read too*): the page titles a row
// `i18n.t(txnTitle || <its type's title>)` — `txn_title` is a KEY of its catalogue, not text. So each title below
// carries the catalogue key it was read from, and a `txn_title` naming one of them resolves here with no fetch
// (`walletTitleByKey`); any other key is looked up by the wallet reader in the catalogue files the Seller Centre tab
// has loaded (settlementReader.ts — it skips `WALLET_TITLE_KEYS`), and the words it finds are filled in from the row
// (`filledTitleOf`).

/** A title that names the order when there is one: `order` with `{order}` filled in, else `none`. */
interface OrderTitle {
  order: string;
  none: string;
}

/**
 * One of Shopee's titles: its words — plain, or naming the order — and the catalogue KEY the page translates into
 * them (what a transaction's `txn_title` names). A title the page builds from two keys has no key of its own.
 */
interface WalletTitle {
  key?: string;
  words: string | OrderTitle;
}

const ORDER_INCOME: WalletTitle = {
  key: "ps_wallet_transaction_history_payment",
  words: { order: "Penghasilan dari Pesanan #{order}", none: "Penghasilan dari Pesanan" },
};
// The page's refund title (`macros.refundTitle`): this key's words with an order number, else `label_refund`'s.
const REFUND: WalletTitle = { key: "wallet_refunds_for_order_text", words: { order: "Pengembalian Dana untuk {order}", none: "Pengembalian Dana" } };
const WITHDRAWAL: WalletTitle = { key: "wallet_onetime_label", words: "Penarikan" };
const ADJUSTMENT: WalletTitle = { key: "ps_wallet_adjustment", words: "Penyesuaian oleh Shopee (Lihat Rincian)" };
// 471 474 477's own key — the same words.
const SP_ADJUSTMENT: WalletTitle = { key: "sp_wallet_adjustment", words: "Penyesuaian oleh Shopee (Lihat Rincian)" };
const SHOPEE_OWNED_STORES: WalletTitle = { key: "sp_wallet_adjustment_for_fbs", words: "Income Transfer for Orders From Shopee-Owned Stores" };
const CROSS_MERCHANT: WalletTitle = { key: "sp_cross_merchant_adjustment", words: "Transfer Pendapatan Penjualan dari Toko yang Dimiliki Shopee" };
const CAMPAIGN_PACKAGE: WalletTitle = { key: "ps_campaign_package_wallet_adjustment", words: "Penyesuaian Biaya Paket Campaign oleh Shopee" };
const FBS_FEE: WalletTitle = { key: "sp_wt_fbs_fee_charge_addordeduct_title", words: "Adjustment by Shopee" };
const AMS_FEE: WalletTitle = { key: "sp_txn_list_title_ams_fee", words: "Biaya Komisi AMS" };
const BALANCE_PAYMENT: WalletTitle = { key: "ps_wallet_wallet_payment", words: "Pembayaran dengan Saldo Penjual" };
// Two keys joined by the page — `ps_wallet_wallet_payment` + " - " + `ps_wallet_top_up_buyer_wallet` — so none of its own.
const TOP_UP: WalletTitle = { words: "Pembayaran dengan Saldo Penjual - Isi Ulang Saldo Iklan/Koin Penjual" };
// 502's title when its note carries `with_spm_description`.
const SPM_PAYMENT: WalletTitle = { key: "sp_wt_spm_deduct_title", words: "Payment to Shopee" };

/**
 * Shopee's title for each `transaction_type` the wallet page asks for (settlementReader.ts `WALLET_TRANSACTION_TYPES`)
 * — 46 of its 50 — each with the catalogue key it comes from.
 */
export const WALLET_TITLES: Readonly<Record<number, WalletTitle>> = {
  101: ORDER_INCOME,
  102: ORDER_INCOME,
  201: WITHDRAWAL,
  203: WITHDRAWAL,
  4000: WITHDRAWAL,
  4001: WITHDRAWAL,
  301: REFUND,
  302: REFUND,
  504: REFUND,
  505: REFUND,
  401: ADJUSTMENT,
  402: ADJUSTMENT,
  406: ADJUSTMENT,
  407: ADJUSTMENT,
  408: ADJUSTMENT,
  411: ADJUSTMENT,
  415: ADJUSTMENT,
  468: ADJUSTMENT,
  471: SP_ADJUSTMENT,
  474: SP_ADJUSTMENT,
  477: SP_ADJUSTMENT,
  404: SHOPEE_OWNED_STORES,
  405: SHOPEE_OWNED_STORES,
  412: { key: "sp_seller_affiliate_commission_adjustment_label", words: "Penyesuaian Komisi Afiliasi Penjual" },
  413: CROSS_MERCHANT,
  414: CROSS_MERCHANT,
  416: CAMPAIGN_PACKAGE,
  417: CAMPAIGN_PACKAGE,
  418: FBS_FEE,
  419: FBS_FEE,
  450: { key: "ps_shopee_wallet_transaction_type_ads_credit_pay", words: "Isi Saldo Iklan Otomatis" },
  451: { key: "ps_shopee_wallet_transaction_type_ads_credit_pay_return", words: "Pengembalian Dana Isi Saldo Iklan Otomatis" },
  // + a month the read does not give
  460: { key: "sp_ams_commission_label", words: "Biaya Komisi Jaringan Influencer Shopee" },
  461: { key: "sp_wt_lost_parcel_seller_add_title", words: "Penyesuaian oleh Shopee" },
  462: AMS_FEE,
  463: AMS_FEE,
  464: { key: "sp_wt_464_affiliate_sample_shipping_fee_deduction_title", words: "Adjustment for Affiliate Free Sample Shipping Fee" },
  465: { key: "sp_wt_465_non_receipt_seller_compensation_add_title", words: "Kompensasi Barang Tidak Sampai" },
  469: { key: "sp_wt_469_inactive_seller_fee_deduct_title", words: "Biaya Pemeliharaan Akun" },
  472: { key: "sp_wt_472_scs_supplier_wallet_payment_request_add_title", words: "Shopee Consignment Service Payment Request" },
  473: { key: "sp_wt_473_scs_supplier_wallet_payment_request_deduct_title", words: "Shopee Consignment Service Payment Request" },
  501: BALANCE_PAYMENT,
  // or by the note, below
  502: TOP_UP,
  503: TOP_UP,
  801: { key: "sp_seller_loan_repayment", words: "Pembayaran SPinjam untuk Penjual" },
  802: { key: "sp_seller_loan_disbursement", words: "Pencairan SPinjam untuk Penjual" },
};

/** The wallet page's types this table could not name — the panel names them by their type. */
export const UNRESOLVED_WALLET_TYPES: readonly number[] = [478, 479, 483, 484];

/** A type whose title the note decides (the page reads its note for it). */
const BALANCE_PAYMENT_TYPE = 502;

/** Every title of the table by its catalogue key — the types' and the one the note picks for 502. */
const TITLE_BY_KEY: ReadonlyMap<string, WalletTitle> = new Map(
  [...Object.values(WALLET_TITLES), SPM_PAYMENT].flatMap((title) => (title.key === undefined ? [] : [[title.key, title] as const])),
);

/** The catalogue keys this table names — a `txn_title` naming one resolves here; the wallet reader looks up only the
 *  others. */
export const WALLET_TITLE_KEYS: readonly string[] = [...TITLE_BY_KEY.keys()];

/** A title's words, the order number filled in (`orderSn`, blank → the words without it). */
function wordsOf(title: WalletTitle, orderSn: string | undefined): string {
  if (typeof title.words === "string") {
    return title.words;
  }

  const order = orderSn?.trim() ?? "";

  return order === "" ? title.words.none : title.words.order.replace("{order}", order);
}

/**
 * What Shopee's wallet page calls a transaction: its type's title, the order number filled in (`orderSn`, blank → the
 * words without it); for 502 the note decides. A type the table does not name → "" (the panel names it by its type).
 */
export function walletTitleOf(type: number, orderSn: string | undefined, comment: unknown): string {
  const title = WALLET_TITLES[type];

  if (title === undefined) {
    return "";
  }

  if (type === BALANCE_PAYMENT_TYPE) {
    const note = noteObjectOf(comment);

    if (note !== undefined && present(note.get("orderid"))) {
      return wordsOf(BALANCE_PAYMENT, orderSn);
    }

    if (note !== undefined && present(note.get("withspmdescription"))) {
      return wordsOf(SPM_PAYMENT, orderSn);
    }
  }

  return wordsOf(title, orderSn);
}

/**
 * The title a transaction's `txn_title` names when it is one of this table's catalogue keys (`WALLET_TITLE_KEYS`): its
 * words, the order number filled in (blank → the words without it). No key, or a key the table does not name →
 * `undefined` (the wallet reader looks that one up in Shopee's catalogue).
 */
export function walletTitleByKey(key: string | undefined, orderSn: string | undefined): string | undefined {
  const title = key === undefined ? undefined : TITLE_BY_KEY.get(key.trim());

  return title === undefined ? undefined : wordsOf(title, orderSn);
}

/** What fills the page's `{…}` placeholders in a title read from its catalogue — the transaction's order. */
export interface TitleFill {
  orderSn?: string;
  orderId?: string;
}

/** A placeholder's name as matched: `order_sn`, `orderSn` and `ordersn` alike. */
const placeholderOf = (name: string): string => name.replace(/[\s_]/g, "").toLowerCase();

/** A separator a left-out placeholder can leave dangling at either end of a title. */
const DANGLING = /^[\s#:;,|\-–—]+|[\s#:;,|\-–—]+$/g;

/**
 * A title read from Shopee's catalogue (the wallet reader's find for a `txn_title` this table does not name) as the
 * panel shows it — never with a brace: each `{…}` placeholder the page fills with the order — `{order}`, `{ordersn}`,
 * `{order_sn}`, `{orderSn}` → the order number; `{order_id}`, `{orderId}` → the order's id — filled from the
 * transaction; any other placeholder, or one the transaction cannot fill, LEFT OUT (a `#` right before it too); a stray
 * brace dropped, the spaces tidied, a separator left dangling at either end dropped. Not text, or blank after → none.
 */
export function filledTitleOf(text: unknown, fill: TitleFill): string | undefined {
  if (typeof text !== "string") {
    return undefined;
  }

  const filled = text
    .replace(/(#?)\{([^{}]*)\}/g, (_match, hash: string, name: string) => {
      const key = placeholderOf(name);
      const value = key === "order" || key === "ordersn" ? fill.orderSn : key === "orderid" ? fill.orderId : undefined;
      const given = value?.trim() ?? "";

      return given === "" ? " " : `${hash}${given}`;
    })
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .replace(DANGLING, "");

  return filled === "" ? undefined : filled;
}

// ── Shopee's note (`comment`) ────────────────────────────────────────────────────────────────────────────────────────

/**
 * The note's fields the wallet page labels in a transaction's detail, in its words and in its order — each key as
 * Shopee writes it in the note (the page reads it as camelCase; either is matched). Any other key is left out.
 *   free_sample_order_id  "Free Sample Order ID"  (sp_wt_464_affiliate_sample_shipping_fee_deduction_optdesc1)
 *   ppp_project_id        "PPP Project ID"        (…_optdesc2)
 *   order_sn              "No. Pesanan"           (ps_wallet_title_orderid / label_orderid)
 *   tracking_number       "No. Resi"              (the page writes it into the lost-parcel line; the catalogue's label)
 *   payment_request_id    "Payment Request ID"    (sp_wt_472_payment_request_id / sp_wt_473_payment_request_id)
 *   repayment_id          "No. Pembayaran"        (sp_label_seller_loan_repayment_id)
 * Keys the page reads only into a sentence or as a switch (`sub_type`, `account_maintenance_fee_month`,
 * `charging_report_id`, `order_id`, `with_spm_description`, …) are not labelled lines there — left out here too.
 */
export const WALLET_NOTE_LABELS: readonly { key: string; label: string }[] = [
  { key: "free_sample_order_id", label: "Free Sample Order ID" },
  { key: "ppp_project_id", label: "PPP Project ID" },
  { key: "order_sn", label: "No. Pesanan" },
  { key: "tracking_number", label: "No. Resi" },
  { key: "payment_request_id", label: "Payment Request ID" },
  { key: "repayment_id", label: "No. Pembayaran" },
];

/** One labelled line of the note: its key (as listed above), Shopee's label, and the value as text. */
export interface WalletNoteField {
  key: string;
  label: string;
  value: string;
}

/** Shopee's note read: its labelled fields (a JSON note), or its plain `text` (a note that is not JSON). */
export interface WalletNote {
  fields: WalletNoteField[];
  text?: string;
}

/** A key as the page matches it: `free_sample_order_id` and `freeSampleOrderId` alike. */
const keyOf = (key: string): string => key.replace(/_/g, "").toLowerCase();

/** Whether a note's value counts as given — a switch on or a non-blank value. */
const present = (entry: { raw: unknown } | undefined): boolean =>
  entry !== undefined && entry.raw !== null && entry.raw !== false && entry.raw !== 0 && entry.raw !== "";

/** The note's entries by matched key — `raw` the parsed value, `name` the key as written; undefined when not a JSON
 *  object. */
function noteObjectOf(comment: unknown): Map<string, { raw: unknown; name: string }> | undefined {
  const parsed = jsonOf(comment);

  if (parsed === undefined || parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return undefined;
  }

  return new Map(Object.entries(parsed as Record<string, unknown>).map(([name, raw]) => [keyOf(name), { raw, name }]));
}

/** A note that LOOKS like JSON (an object or a list) → parsed (`undefined` when it does not parse); anything else →
 *  `undefined`. */
function jsonOf(comment: unknown): unknown {
  const text = typeof comment === "string" ? comment.trim() : "";

  if (!looksLikeJson(text)) {
    return undefined;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

const looksLikeJson = (text: string): boolean => text.startsWith("{") || text.startsWith("[");

/** A note value as text: a string trimmed; a whole number in its exact digits (one past 2^53 read from the note's own
 *  text — JSON.parse would round it); another number written out; anything else (blank, a switch, a list) → none. */
function valueOf(raw: unknown, name: string, text: string): string | undefined {
  if (typeof raw === "string") {
    return raw.trim() === "" ? undefined : raw.trim();
  }

  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return undefined;
  }

  if (Number.isInteger(raw) && !Number.isSafeInteger(raw)) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const digits = new RegExp(`"${escaped}"\\s*:\\s*(-?\\d+)\\s*[,}]`).exec(text)?.[1];

    if (digits !== undefined) {
      return digits;
    }
  }

  return String(raw);
}

/**
 * Shopee's note read as the wallet page shows it — NEVER raw JSON:
 *   a JSON object → its labelled fields (WALLET_NOTE_LABELS, in that order; an unknown key, or a value that is no text
 *                   or number, left out) and no text
 *   a note that looks like JSON but is a list or does not parse → nothing
 *   plain text → no fields, the text trimmed
 *   blank or not a string → nothing
 */
export function walletNoteOf(comment: unknown): WalletNote {
  const text = typeof comment === "string" ? comment.trim() : "";

  if (text === "") {
    return { fields: [] };
  }

  if (!looksLikeJson(text)) {
    return { fields: [], text };
  }

  const note = noteObjectOf(text);

  if (note === undefined) {
    return { fields: [] };
  }

  const fields: WalletNoteField[] = [];

  for (const { key, label } of WALLET_NOTE_LABELS) {
    const entry = note.get(keyOf(key));
    const value = entry === undefined ? undefined : valueOf(entry.raw, entry.name, text);

    if (value !== undefined) {
      fields.push({ key, label, value });
    }
  }

  return { fields };
}
