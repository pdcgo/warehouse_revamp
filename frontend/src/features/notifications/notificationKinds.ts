import type { LucideIcon } from "lucide-react";
import { ArrowLeftRight, Bell, ClipboardList, Handshake, Send, Undo2 } from "lucide-react";

import { NotificationKind } from "../../gen/warehouse/notification/v1/notification_pb";
import type { Notification } from "../../gen/warehouse/notification/v1/notification_pb";

// NOTIFICATIONS — what one item is, and the rules every screen draws it by
// (`the-bell-is-a-teams-notification-feed`, docs/business/notification/context_decision.md).
//
// An item keeps its KIND, the ids and the names it shows, frozen when notification_service wrote it (backlog #331 — one
// kind per notifying topic of the decision's ⚠ topic → team table); the sentence is built HERE, from them, so it
// follows the app's language and a later rename does not rewrite the history.
//
//   (icon)  Toko Melati  mengirim restok                •   ← who (bold), what — one line; • while unread
//           Restok #102 · 5 menit yang lalu                 ← the record it names · the time ago

export { NotificationKind };

export interface NotificationItem {
  /** The server's id, as text. */
  id: string;
  kind: NotificationKind;
  /** The team whose act it was — its id (a payment's page is the pair's), and its name as it was when written. */
  actorTeamId: bigint;
  actorTeamName: string;
  /** A transfer's OTHER warehouse, as it was named when written — "" for every other kind. */
  otherTeamName: string;
  /** The record's id — the restock, the transfer, the parcel, the order or the payment, by the kind. */
  recordId: string;
  /** When the act happened, unix seconds. */
  createdAt: bigint;
  /** Whether THIS person has read it — one member reading it does not clear it for the others. */
  read: boolean;
}

/**
 * An item as the screen reads it — the contract's, its ids as the row's keys and links take them. The list's answer
 * (queries.ts) and a push's (push/pushOpen.ts) both come through here.
 */
export function notificationFromWire(n: Notification): NotificationItem {
  return {
    id: n.id.toString(),
    kind: n.kind,
    actorTeamId: n.actorTeamId,
    actorTeamName: n.actorTeamName,
    otherTeamName: n.otherTeamName,
    recordId: n.recordId.toString(),
    createdAt: n.occurredAtUnix,
    read: n.read,
  };
}

interface KindSpec {
  /** The menu's own icon for the record's screen, so an item and the menu line it leads to look alike. */
  icon: LucideIcon;
  /** What the actor did — the sentence after the team's name. */
  text: string;
  /** How the record is named — `Restok #{{ref}}`. */
  record: string;
  /** How a transfer is named when its other warehouse is known — `Transfer #{{ref}} · dengan {{other}}`. */
  recordWithOther?: string;
  /** The record's own name is the acting team's (a payment between two teams), not `#<id>`. */
  refIsActor?: boolean;
  /** The page a tap opens. */
  path: (item: NotificationItem) => string;
  /**
   * The parcel may be either way: a selling team's outbound parcel or a supplier's reshipping coming IN — the item does
   * not keep which, so the live feed reads the parcel on the tap and opens its inbound page when it is one
   * (`NotificationFeed.openRecord`).
   */
  eitherWay?: boolean;
}

const restock = (id: string) => `/inventories/restock/${id}`;
// A warehouse's transfer page sends it to its own side's line (incoming or outgoing) by itself; a selling team's are all
// under /inbound (router.tsx `WarehouseTransferDetailRoute`).
const transfer = (id: string) => `/inventories/transfer/${id}`;
const parcel = (id: string) => `/inventories/custom-shipments/${id}`;
const inboundParcel = (id: string) => `/inventories/custom-shipments/in/${id}`;

// Each key is a literal here — keys.test.ts reads only `t("…")` calls, so this family has its own test
// (notificationKinds.test.ts) proving every key is in en.json AND id.json. One entry per kind the contract names: a kind
// added there without a line here fails the typecheck.
export const NOTIFICATION_KINDS: Record<Exclude<NotificationKind, NotificationKind.UNSPECIFIED>, KindSpec> = {
  [NotificationKind.RESTOCK_CREATED]: {
    icon: ClipboardList,
    text: "notification.kind.restockSent",
    record: "notification.record.restock",
    path: (n) => restock(n.recordId),
  },
  [NotificationKind.RESTOCK_CANCELLED]: {
    icon: ClipboardList,
    text: "notification.kind.restockCancelled",
    record: "notification.record.restock",
    path: (n) => restock(n.recordId),
  },
  [NotificationKind.RESTOCK_ACCEPTED]: {
    icon: ClipboardList,
    text: "notification.kind.restockReceived",
    record: "notification.record.restock",
    path: (n) => restock(n.recordId),
  },
  [NotificationKind.RESTOCK_RECEIVED_COUNT_CORRECTED]: {
    icon: ClipboardList,
    text: "notification.kind.restockCountCorrected",
    record: "notification.record.restock",
    path: (n) => restock(n.recordId),
  },
  [NotificationKind.WAREHOUSE_TRANSFER_CREATED]: {
    icon: ArrowLeftRight,
    text: "notification.kind.transferSent",
    record: "notification.record.transfer",
    recordWithOther: "notification.record.transferWith",
    path: (n) => transfer(n.recordId),
  },
  [NotificationKind.WAREHOUSE_TRANSFER_CANCELLED]: {
    icon: ArrowLeftRight,
    text: "notification.kind.transferCancelled",
    record: "notification.record.transfer",
    recordWithOther: "notification.record.transferWith",
    path: (n) => transfer(n.recordId),
  },
  [NotificationKind.WAREHOUSE_TRANSFER_ACCEPTED]: {
    icon: ArrowLeftRight,
    text: "notification.kind.transferReceived",
    record: "notification.record.transfer",
    // The selling team's item names the warehouse the goods left (#331: *warehouse A as the other warehouse*).
    recordWithOther: "notification.record.transferFrom",
    path: (n) => transfer(n.recordId),
  },
  [NotificationKind.CUSTOM_SHIPMENT_CREATED]: {
    icon: Send,
    text: "notification.kind.packageSent",
    record: "notification.record.package",
    path: (n) => parcel(n.recordId),
    eitherWay: true,
  },
  [NotificationKind.CUSTOM_SHIPMENT_CANCELLED]: {
    icon: Send,
    text: "notification.kind.packageCancelled",
    record: "notification.record.package",
    path: (n) => parcel(n.recordId),
    eitherWay: true,
  },
  [NotificationKind.CUSTOM_SHIPMENT_HANDED_OVER]: {
    icon: Send,
    text: "notification.kind.packageHandedOver",
    record: "notification.record.package",
    path: (n) => parcel(n.recordId),
  },
  [NotificationKind.CUSTOM_SHIPMENT_RECEIVED]: {
    icon: Send,
    text: "notification.kind.packageReceived",
    record: "notification.record.package",
    // Only an inbound parcel — a supplier's reshipping — is counted in.
    path: (n) => inboundParcel(n.recordId),
  },
  [NotificationKind.ORDER_RETURN_ACCEPTED]: {
    icon: Undo2,
    text: "notification.kind.returnAccepted",
    record: "notification.record.order",
    path: (n) => `/orders/${n.recordId}`,
  },
  [NotificationKind.LIABILITY_PAYMENT_ACCEPTED]: {
    icon: Handshake,
    text: "notification.kind.paymentConfirmed",
    record: "notification.record.liability",
    refIsActor: true,
    // The payer's page for the pair — the creditor is the team that confirmed it.
    path: (n) => `/liability/${n.actorTeamId}`,
  },
};

/** A kind this screen does not know (a newer server's) — still listed and counted, opening the home page. */
const UNKNOWN_KIND: KindSpec = {
  icon: Bell,
  text: "notification.kind.other",
  record: "notification.record.other",
  path: () => "/",
};

export function kindSpec(kind: NotificationKind): KindSpec {
  return (NOTIFICATION_KINDS as Partial<Record<NotificationKind, KindSpec>>)[kind] ?? UNKNOWN_KIND;
}

/** The record line's name — its i18n key and the values it takes. */
export function recordOf(item: NotificationItem): { key: string; values: { ref: string; other?: string } } {
  const spec = kindSpec(item.kind);
  const ref = spec.refIsActor ? item.actorTeamName : item.recordId;

  if (spec.recordWithOther && item.otherTeamName !== "") {
    return { key: spec.recordWithOther, values: { ref, other: item.otherTeamName } };
  }

  return { key: spec.record, values: { ref } };
}

/** How many the bell's panel and the phone's sheet show — the latest. */
export const NOTIFICATION_LIMIT = 20;

/** The latest notifications, newest first — at most {@link NOTIFICATION_LIMIT}. */
export function latestNotifications(items: NotificationItem[]): NotificationItem[] {
  return [...items].sort((a, b) => Number(b.createdAt - a.createdAt)).slice(0, NOTIFICATION_LIMIT);
}

/**
 * The bell's figure: nothing at all at zero — a mark that never clears is what took the old bell away — and `9+` past
 * nine.
 */
export function unreadBadge(unread: number): string | null {
  if (unread <= 0) {
    return null;
  }

  return unread > 9 ? "9+" : String(unread);
}
