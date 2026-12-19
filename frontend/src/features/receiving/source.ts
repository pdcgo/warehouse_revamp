// WHICH BOX IS BEING COUNTED IN — a restock's, or a stock transfer's from another warehouse. The act is one and the same
// (what arrived, how many broken, onto which placements, what the courier asked for), so both accept pages draw the same
// body (ReceiveBoxView). What differs is kept in this one table, so no part of it asks "is it a transfer?" on its own.
export type BoxSource = "restock" | "transfer";

interface BoxWords {
  /** A line's *Dipesan* / *Dikirim* — what the count is checked against. */
  expected: string;
  /** Produk's line on the stat cards: *17 pcs dipesan*. */
  cardExpected: string;
  /** Diterima's line once counted: *dari 17 dipesan*. */
  cardOfExpected: string;
  /** More in the box than the line says — what it is, and what to do about it. */
  overTitle: string;
  overHint: string;
}

export const BOX: Record<BoxSource, { words: BoxWords; takesExpiry: boolean }> = {
  restock: {
    words: {
      expected: "restock.accept.ordered",
      cardExpected: "restock.detail.stat.ordered",
      cardOfExpected: "restock.detail.stat.ofOrdered",
      overTitle: "restock.accept.overTitle",
      overHint: "restock.accept.overHint",
    },
    // Read off the box: the good units mint a new batch (the-warehouse-types-the-expiry-at-the-accept).
    takesExpiry: true,
  },
  transfer: {
    words: {
      expected: "warehouseTransfer.table.sent",
      cardExpected: "warehouseTransfer.detail.statSent",
      cardOfExpected: "warehouseTransfer.detail.statOfSent",
      overTitle: "warehouseTransfer.accept.overTitle",
      overHint: "warehouseTransfer.accept.overHint",
    },
    // Nothing to type: each unit keeps the expiry of the batch it left (the-receiver-mints-one-batch-per-source-batch).
    takesExpiry: false,
  },
};
