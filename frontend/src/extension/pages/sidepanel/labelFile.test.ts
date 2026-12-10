import { describe, expect, it } from "vitest";

import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { NO_FILE, canEditReceipt, hasFile, receiptToSend, shownFile } from "./labelFile";

// THE LABEL FILE IN THE SIDE PANEL (the-panel-uploads-the-label-file) — which file the send area shows, what the push
// carries, and when the order card offers Edit Resi. MADE-UP document ids and file names.

const DRAFTS = { documentId: "doc-draft", filename: "draft-label.pdf", mimeType: "application/pdf" };
const PICKED = { documentId: "doc-picked", filename: "foto-resi.jpg", mimeType: "image/jpeg" };

describe("shownFile — what the File resi field shows", () => {
  it("the person's pick wins; untouched → the draft's file; no draft → nothing", () => {
    expect(shownFile(PICKED, DRAFTS)).toEqual(PICKED);
    expect(shownFile(null, DRAFTS)).toEqual(DRAFTS);
    expect(shownFile(null, undefined)).toEqual(NO_FILE);
    expect(shownFile(PICKED, undefined)).toEqual(PICKED);
  });

  it("a removed file is a pick: the field stays empty under a draft that has one", () => {
    expect(shownFile(NO_FILE, DRAFTS)).toEqual(NO_FILE);
  });
});

describe("receiptToSend — what Kirim sebagai Draf / Perbarui Draf carry", () => {
  it("no draft (Kirim sebagai Draf): the file when one is attached, else left out", () => {
    expect(receiptToSend(PICKED, undefined)).toEqual(PICKED);
    expect(receiptToSend(NO_FILE, undefined)).toBeUndefined();
  });

  it("a draft (Perbarui Draf): left out while the field still holds the draft's own file", () => {
    expect(receiptToSend(DRAFTS, DRAFTS)).toBeUndefined();
    expect(receiptToSend(shownFile(null, DRAFTS), DRAFTS)).toBeUndefined();
    // The same document under another label is the same file — only the id counts.
    expect(receiptToSend({ ...DRAFTS, filename: "renamed.pdf" }, DRAFTS)).toBeUndefined();
  });

  it("a draft: a replaced file is sent; a removed one is sent EMPTY, which clears the draft's", () => {
    expect(receiptToSend(PICKED, DRAFTS)).toEqual(PICKED);
    expect(receiptToSend(NO_FILE, DRAFTS)).toEqual(NO_FILE);
  });

  it("a draft with no file: attaching one sends it; leaving it empty sends nothing", () => {
    expect(receiptToSend(PICKED, NO_FILE)).toEqual(PICKED);
    expect(receiptToSend(NO_FILE, NO_FILE)).toBeUndefined();
  });

  it("hasFile — a document id is a file", () => {
    expect(hasFile(PICKED)).toBe(true);
    expect(hasFile(NO_FILE)).toBe(false);
    expect(hasFile(undefined)).toBe(false);
  });
});

describe("canEditReceipt — when the order card offers Unggah Resi / Ganti Resi", () => {
  const one = (status: OrderStatus, count = 1) => ({ order: { id: 4301n, status, count } });

  it("one order in pending, processed or picked — the web app's Edit Resi statuses", () => {
    expect(canEditReceipt(one(OrderStatus.PENDING))).toBe(true);
    expect(canEditReceipt(one(OrderStatus.PROCESSED))).toBe(true);
    expect(canEditReceipt(one(OrderStatus.PACKED))).toBe(true);
  });

  it("from the handover on, and on every end, never", () => {
    for (const status of [
      OrderStatus.SHIPPING,
      OrderStatus.SHIPPED,
      OrderStatus.COMPLETED,
      OrderStatus.PROBLEM,
      OrderStatus.LOST,
      OrderStatus.RETURN,
      OrderStatus.RETURN_COMPLETED,
      OrderStatus.CANCEL,
      OrderStatus.UNSPECIFIED,
    ]) {
      expect(canEditReceipt(one(status)), OrderStatus[status]).toBe(false);
    }
  });

  it("several orders on the number → none (whose label?); a draft or no mark → none", () => {
    expect(canEditReceipt(one(OrderStatus.PENDING, 2))).toBe(false);
    expect(canEditReceipt({ draft: { id: 5301n, receipt: NO_FILE } })).toBe(false);
    expect(canEditReceipt(undefined)).toBe(false);
  });
});
