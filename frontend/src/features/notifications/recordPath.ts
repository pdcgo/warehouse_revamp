import { customShipmentClient } from "../../api/clients";
import { inboundParcelPath, isInbound } from "../restockResolution/resolutions";
import { kindSpec } from "./notificationKinds";
import type { NotificationItem } from "./notificationKinds";

// WHERE AN ITEM OPENS — a row's tap on the Notifikasi page (LiveNotificationFeed.tsx) and a push's tap
// (pages/notification-open) land on the same page by this one rule (the live bell's ⚠ *where a tap lands*,
// docs/business/notification/context_decision.md).
//
// A parcel's created / cancelled item may name a supplier's reshipping coming IN (the item keeps no direction): read the
// parcel, then its inbound page when it is one — else, or when the read fails, the parcel's own page. Every other kind's
// page is its spec's `path`, with nothing read.

/** Whether opening this item reads its record first. */
export function opensByReading(item: NotificationItem): boolean {
  return kindSpec(item.kind).eitherWay === true;
}

/** The page the item opens, in the team `teamId`. */
export async function recordPathOf(item: NotificationItem, teamId: bigint): Promise<string> {
  const spec = kindSpec(item.kind);
  if (!spec.eitherWay) {
    return spec.path(item);
  }

  const id = BigInt(item.recordId);

  try {
    const res = await customShipmentClient.customShipmentDetail({ teamId, id });

    return res.customShipment && isInbound(res.customShipment) ? inboundParcelPath(id) : spec.path(item);
  } catch {
    return spec.path(item);
  }
}
