import { NotificationKind } from "../notificationKinds";
import type { NotificationItem } from "../notificationKinds";

// MADE-UP NOTIFICATIONS for the prototype's stories (backlog #332, the kinds the live feed names since #333) — the
// fixtures' own teams, times counted back from when the story loads so "4 menit yang lalu" reads the same in every
// picture.

const now = Math.floor(Date.now() / 1000);
const MIN = 60;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const at = (secondsAgo: number) => BigInt(now - secondsAgo);

/** The fixtures' teams (.storybook/fixtures.ts) — a payment's page is the pair's, so the acting team's id matters. */
const TEAM_ID: Record<string, bigint> = {
  "Gudang Pusat": 11n,
  "Toko Melati": 12n,
  "Toko Kenanga": 13n,
  "Gudang Cabang": 14n,
  "Toko Anggrek": 15n,
};

let next = 0;
function item(
  kind: NotificationKind,
  actorTeamName: string,
  recordId: string,
  secondsAgo: number,
  read: boolean,
  otherTeamName = "",
): NotificationItem {
  next += 1;

  return {
    id: `n${next}`,
    kind,
    actorTeamId: TEAM_ID[actorTeamName] ?? 99n,
    actorTeamName,
    otherTeamName,
    recordId,
    createdAt: at(secondsAgo),
    read,
  };
}

/** Toko Melati's feed (a selling team): three unread from its warehouses, five read. */
export const SELLING_FEED: NotificationItem[] = [
  item(NotificationKind.RESTOCK_ACCEPTED, "Gudang Pusat", "102", 4 * MIN, false),
  item(NotificationKind.ORDER_RETURN_ACCEPTED, "Gudang Pusat", "4476", 38 * MIN, false),
  item(NotificationKind.LIABILITY_PAYMENT_ACCEPTED, "Gudang Pusat", "11", 2 * HOUR, false),
  item(NotificationKind.RESTOCK_ACCEPTED, "Gudang Cabang", "98", 1 * DAY, true),
  item(NotificationKind.WAREHOUSE_TRANSFER_ACCEPTED, "Gudang Cabang", "57", 1 * DAY + 3 * HOUR, true, "Gudang Pusat"),
  item(NotificationKind.CUSTOM_SHIPMENT_HANDED_OVER, "Gudang Pusat", "31", 2 * DAY, true),
  item(NotificationKind.ORDER_RETURN_ACCEPTED, "Gudang Cabang", "4470", 3 * DAY, true),
  item(NotificationKind.RESTOCK_RECEIVED_COUNT_CORRECTED, "Gudang Pusat", "95", 5 * DAY, true),
];

/** Gudang Pusat's feed (a warehouse): three unread from the teams it serves, four read — one with a long name. */
export const WAREHOUSE_FEED: NotificationItem[] = [
  item(NotificationKind.RESTOCK_CREATED, "Toko Melati", "102", 4 * MIN, false),
  item(NotificationKind.WAREHOUSE_TRANSFER_CREATED, "Toko Melati", "57", 25 * MIN, false, "Gudang Cabang"),
  item(NotificationKind.CUSTOM_SHIPMENT_CREATED, "Toko Kenanga", "31", 2 * HOUR, false),
  item(NotificationKind.RESTOCK_CREATED, "Toko Melati", "98", 1 * DAY, true),
  item(NotificationKind.WAREHOUSE_TRANSFER_CANCELLED, "Toko Kenanga", "54", 1 * DAY + 5 * HOUR, true, "Gudang Cabang"),
  item(NotificationKind.RESTOCK_CANCELLED, "Toko Melati", "93", 3 * DAY, true),
  item(NotificationKind.RESTOCK_CREATED, "Toko Anggrek Fashion & Aksesoris Surabaya", "90", 6 * DAY, true),
];

/** Nothing read for a while — 25 notifications, 12 of them unread: the bell says 9+, the panel shows the latest 20. */
export function manyNotifications(): NotificationItem[] {
  const kinds = [
    NotificationKind.RESTOCK_CREATED,
    NotificationKind.WAREHOUSE_TRANSFER_CREATED,
    NotificationKind.CUSTOM_SHIPMENT_CREATED,
    NotificationKind.RESTOCK_CANCELLED,
  ];
  const teams = ["Toko Melati", "Toko Kenanga", "Toko Anggrek", "Toko Melati"];

  return Array.from({ length: 25 }, (_, i) =>
    item(kinds[i % kinds.length]!, teams[i % teams.length]!, String(200 - i), (i + 1) * 47 * MIN, i >= 12, "Gudang Cabang"),
  );
}

/** Everything read. */
export const allRead = (items: NotificationItem[]) => items.map((n) => ({ ...n, read: true }));
