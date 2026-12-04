import type { MessageInitShape } from "@bufbuild/protobuf";

import type { OrderDraftPushRequestSchema } from "../../gen/warehouse/selling/v1/order_draft_pb";
import { EXTENSION_SOURCE } from "../platform";
import type { ShopeeOrderLine, ShopeeOrderRead } from "./types";

// ONE SHOPEE ORDER AS AN OrderDraftPush (proto/warehouse/selling/v1/order_draft.proto).
//
// Only `source` and `external_id` are required; everything else is what the page showed, and a part it did not show
// goes as the proto's "not seen" — "" for a text, 0 for a number or a date, no address at all when no part of one
// was read. Re-sending the same order number updates the draft (`created = false`), and once a person edited the
// draft's lines a re-send no longer rewrites them — the server's rule, not this file's.

export type DraftPush = MessageInitShape<typeof OrderDraftPushRequestSchema>;

/** Where the draft goes — the person's picks in the panel. 0n = not picked (a draft may miss it). */
export interface DraftTarget {
  teamId: bigint;
  shopId: bigint;
  warehouseId: bigint;
  shipmentChannelId: bigint;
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

export function draftPushOf(read: ShopeeOrderRead, target: DraftTarget): DraftPush {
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
  };
}
