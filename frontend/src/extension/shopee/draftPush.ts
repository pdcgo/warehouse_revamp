import type { MessageInitShape } from "@bufbuild/protobuf";

import type { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import type { OrderDraftPushRequestSchema } from "../../gen/warehouse/selling/v1/order_draft_pb";
import { EXTENSION_SOURCE } from "../platform";
import type { ShopeeOrderLine, ShopeeOrderRead } from "./types";

// ONE SHOPEE ORDER AS AN OrderDraftPush (proto/warehouse/selling/v1/order_draft.proto).
//
// Only `source` and `external_id` are required; everything else is what the page showed, and a part it did not show
// goes as the proto's "not seen" — "" for a text, 0 for a number or a date, no address at all when no part of one
// was read. Re-sending the same order number updates the draft (`created = false`), and once a person edited the
// draft's lines a re-send no longer rewrites them — the server's rule, not this file's.
//
// THE RESI (its-parts-talk-through-connectrpc-service-worker, *The draft carries the resi after all*, owner A): Send as
// Draft and Update Draft — the same push — carry the parcel's tracking number OrderInfo read as `receipt_code`: the
// first package with a number (`tracking`, in Shopee's order), trimmed. None — not shipped yet, or `get_package` did
// not answer — leaves the field OUT, never "": the proto's presence rule then keeps the draft's resi as it is.
//
// THE MARKETPLACE (an-extension-draft-carries-its-marketplace, owner, 2026-12-11): every push says which marketplace's
// tab the panel read the order on — SHOPEE or TIKTOK (`DraftTarget.marketplace`) — so the order form opened from the
// draft starts with its Marketplace picked.
//
// THE INCOME BREAKDOWN (an-order-carries-its-marketplace-deductions, owner A 2026-12-22 — build with the guard): when
// OrderInfo answered the order's `income` — it does only when Shopee's breakdown adds up AND its Biaya Platform is below
// zero (shopee/incomeBreakdown.ts) — the push carries it as `income_breakdown`: the subtotal, each line's words, code and
// signed amount, the total. None → left OUT, exactly as before: the proto's presence rule then keeps the draft's own.

export type DraftPush = MessageInitShape<typeof OrderDraftPushRequestSchema>;

/** Where the draft goes — the person's picks in the panel. 0n = not picked (a draft may miss it). */
export interface DraftTarget {
  teamId: bigint;
  shopId: bigint;
  warehouseId: bigint;
  shipmentChannelId: bigint;
  /** THE PANEL'S MARKETPLACE — the tab it read the order on (an-extension-draft-carries-its-marketplace): SHOPEE on
   *  Shopee, TIKTOK on TikTok Shop. Always sent, so the draft — and the order form opened from it — knows it. */
  marketplace: Marketplace.SHOPEE | Marketplace.TIKTOK;
}

/** THE LABEL FILE (the-panel-uploads-the-label-file) — `OrderDraftPushRequest.receipt`, a message, so it has presence:
 *  handed → sent as it is (an empty `documentId` clears the draft's file); not handed → left OUT, and the draft keeps
 *  its file. Which file to hand, and when, is the send area's rule (components/SendCard.tsx `receiptToSend`). */
export interface DraftReceipt {
  documentId: string;
  filename: string;
  mimeType: string;
}

/** A line's title as the draft stores it: the listing's title, then Shopee's variation after a dash. */
export function lineTitle(line: ShopeeOrderLine): string {
  const name = line.name?.trim() ?? "";
  const variation = line.variation?.trim() ?? "";

  if (variation === "") {
    return name;
  }

  return name === "" ? variation : `${name} — ${variation}`;
}

function addressOf(read: ShopeeOrderRead): DraftPush["address"] {
  const a = read.address;

  if (!a || ![a.line, a.desa, a.kecamatan, a.kabupaten, a.provinsi, a.kodePos].some((part) => part?.trim())) {
    return undefined;
  }

  return {
    addressLine: a.line?.trim() ?? "",
    desaName: a.desa?.trim() ?? "",
    kecamatanName: a.kecamatan?.trim() ?? "",
    kabupatenName: a.kabupaten?.trim() ?? "",
    provinsiName: a.provinsi?.trim() ?? "",
    kodePos: a.kodePos?.trim() ?? "",
  };
}

const unix = (seconds: number | undefined) => BigInt(Math.max(0, Math.floor(seconds ?? 0)));

/** The resi the draft carries: the first package whose number is not blank, trimmed — none → undefined. */
export function resiOf(read: ShopeeOrderRead): string | undefined {
  for (const parcel of read.tracking ?? []) {
    const number = parcel.number?.trim() ?? "";

    if (number !== "") {
      return number;
    }
  }

  return undefined;
}

export function draftPushOf(read: ShopeeOrderRead, target: DraftTarget, receipt?: DraftReceipt): DraftPush {
  const receiptCode = resiOf(read);
  const income = incomeBreakdownOf(read);

  return {
    teamId: target.teamId,
    source: EXTENSION_SOURCE,
    externalId: read.orderSn.trim(),
    shopId: target.shopId,
    warehouseId: target.warehouseId,
    customerName: read.customerName?.trim() ?? "",
    customerPhone: read.customerPhone?.trim() ?? "",
    address: addressOf(read),
    items: read.lines.map((line) => ({
      externalSku: "",
      externalName: lineTitle(line),
      quantity: line.quantity ?? 0,
      unitPrice: line.unitPrice ?? 0,
    })),
    platformCreatedAtUnix: unix(read.orderedAt),
    platformShipmentDeadlineUnix: unix(read.shipBy),
    buyerUsername: read.buyerUsername?.trim() ?? "",
    platformTotal: read.platformTotal ?? 0,
    shipmentChannelId: target.shipmentChannelId,
    // The tab's marketplace (an-extension-draft-carries-its-marketplace) — Kirim and Perbarui Draf alike, one push.
    marketplace: target.marketplace,
    // Only when Shopee showed one: an absent field keeps the draft's resi (a re-send before shipping never wipes it).
    ...(receiptCode !== undefined ? { receiptCode } : {}),
    // The label file only when the panel hands one (SendCard's `receiptToSend`): absent keeps the draft's file.
    ...(receipt !== undefined ? { receipt: { ...receipt } } : {}),
    // Shopee's income breakdown only when OrderInfo answered one (it passed the guard): absent keeps the draft's own.
    ...(income !== undefined ? { incomeBreakdown: income } : {}),
  };
}

/** The push's `income_breakdown` for the read's income — `undefined` when the read carries none. */
export function incomeBreakdownOf(read: ShopeeOrderRead): DraftPush["incomeBreakdown"] {
  const income = read.income;

  if (income === undefined) {
    return undefined;
  }

  return {
    subTotal: income.subTotal,
    deductions: income.deductions.map((line) => ({ name: line.name, code: line.code, amount: line.amount })),
    total: income.total,
  };
}
