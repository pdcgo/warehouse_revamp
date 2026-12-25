// WHICH BOX IS BEING COUNTED IN — a restock's, a stock transfer's from another warehouse, or a buyer's return. The act is
// one and the same (what arrived, how many broken, onto which placements, what the courier asked for), so every accept page draws the same
// body (ReceiveBoxView). What differs is kept in this one table, so no part of it asks "is it a transfer?" on its own.
export type BoxSource = "restock" | "transfer" | "return";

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

interface Box {
  words: BoxWords;
  takesExpiry: boolean;
  /** The door takes a photo of the broken units and of the courier's slip. */
  takesPhotos: boolean;
  /**
   * The box is whole until the crew says otherwise (a-return-is-never-partial): every line opens with Diterima at what was
   * ordered, so a whole parcel asks only for its racks — and the header counts what is on a rack, not what is in the box.
   */
  startsWhole: boolean;
  /** ONE note for the broken and the missing units of a line, in place of one each. */
  oneNote: boolean;
}

export const BOX: Record<BoxSource, Box> = {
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
    takesPhotos: true,
    startsWhole: false,
    oneNote: false,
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
    takesPhotos: true,
    startsWhole: false,
    oneNote: false,
  },
  return: {
    words: {
      expected: "restock.accept.ordered",
      cardExpected: "restock.detail.stat.ordered",
      cardOfExpected: "restock.detail.stat.ofOrdered",
      overTitle: "restock.accept.overTitle",
      overHint: "picking.returnAccept.overHint",
    },
    // Each unit keeps the expiry of the batch it left (a-return-mints-one-batch-per-batch-the-order-took).
    takesExpiry: false,
    takesPhotos: false,
    startsWhole: true,
    oneNote: true,
  },
};
