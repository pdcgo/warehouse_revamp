import { describe, expect, it } from "vitest";

import en from "../../i18n/locales/en.json";
import id from "../../i18n/locales/id.json";
import {
  NOTIFICATION_KINDS,
  NOTIFICATION_LIMIT,
  NotificationKind,
  kindSpec,
  latestNotifications,
  recordOf,
  unreadBadge,
} from "./notificationKinds";
import type { NotificationItem } from "./notificationKinds";

// The keys of the kinds' table are not `t("…")` literals, so keys.test.ts cannot see them — this does.
function lookup(catalog: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], catalog);
}

const item = (over: Partial<NotificationItem> = {}): NotificationItem => ({
  id: "1",
  kind: NotificationKind.RESTOCK_CREATED,
  actorTeamId: 12n,
  actorTeamName: "Toko Melati",
  otherTeamName: "",
  recordId: "7",
  createdAt: 1_000_000n,
  read: false,
  ...over,
});

// Every kind the contract names, but the zero value — read from the generated enum, so a kind added to the proto is
// listed here by itself.
const CONTRACT_KINDS = Object.values(NotificationKind).filter(
  (v): v is NotificationKind => typeof v === "number" && v !== NotificationKind.UNSPECIFIED,
);

describe("NOTIFICATION_KINDS", () => {
  it("has a line for every kind the contract names (13)", () => {
    expect(CONTRACT_KINDS).toHaveLength(13);
    for (const kind of CONTRACT_KINDS) {
      expect(NOTIFICATION_KINDS[kind as Exclude<NotificationKind, NotificationKind.UNSPECIFIED>]).toBeDefined();
    }
  });

  for (const [kind, spec] of Object.entries(NOTIFICATION_KINDS)) {
    it(`${NotificationKind[Number(kind)]}: its sentence and its record are text in both languages`, () => {
      for (const catalog of [en, id]) {
        expect(typeof lookup(catalog, spec.text)).toBe("string");
        expect(typeof lookup(catalog, spec.record)).toBe("string");
        if (spec.recordWithOther) {
          expect(typeof lookup(catalog, spec.recordWithOther)).toBe("string");
        }
      }
    });
  }

  it("an unknown kind still has text in both languages", () => {
    const spec = kindSpec(NotificationKind.UNSPECIFIED);
    for (const catalog of [en, id]) {
      expect(typeof lookup(catalog, spec.text)).toBe("string");
      expect(typeof lookup(catalog, spec.record)).toBe("string");
    }
  });

  it("every kind opens a page of the app", () => {
    for (const kind of CONTRACT_KINDS) {
      expect(kindSpec(kind).path(item({ kind }))).toMatch(/^\/[a-z-/]+\/\d+$/);
    }
  });

  it("opens each record's own page", () => {
    const path = (kind: NotificationKind) => kindSpec(kind).path(item({ kind }));

    expect(path(NotificationKind.RESTOCK_ACCEPTED)).toBe("/inventories/restock/7");
    expect(path(NotificationKind.WAREHOUSE_TRANSFER_CREATED)).toBe("/inventories/transfer/7");
    expect(path(NotificationKind.CUSTOM_SHIPMENT_HANDED_OVER)).toBe("/inventories/custom-shipments/7");
    expect(path(NotificationKind.CUSTOM_SHIPMENT_RECEIVED)).toBe("/inventories/custom-shipments/in/7");
    expect(path(NotificationKind.ORDER_RETURN_ACCEPTED)).toBe("/orders/7");
    // A payment opens the payer's page for the pair — the creditor is the acting team.
    expect(path(NotificationKind.LIABILITY_PAYMENT_ACCEPTED)).toBe("/liability/12");
  });

  it("reads a parcel that may be coming in before it opens it — only a created or cancelled one", () => {
    const eitherWay = CONTRACT_KINDS.filter((kind) => kindSpec(kind).eitherWay);

    expect(eitherWay.sort()).toEqual([NotificationKind.CUSTOM_SHIPMENT_CREATED, NotificationKind.CUSTOM_SHIPMENT_CANCELLED].sort());
  });
});

describe("recordOf", () => {
  it("names the record by its id", () => {
    expect(recordOf(item())).toEqual({ key: "notification.record.restock", values: { ref: "7" } });
  });

  it("names a transfer's other warehouse when the item kept one", () => {
    expect(recordOf(item({ kind: NotificationKind.WAREHOUSE_TRANSFER_CREATED, otherTeamName: "Gudang Cabang" }))).toEqual({
      key: "notification.record.transferWith",
      values: { ref: "7", other: "Gudang Cabang" },
    });
    expect(recordOf(item({ kind: NotificationKind.WAREHOUSE_TRANSFER_ACCEPTED, otherTeamName: "Gudang Pusat" }))).toEqual({
      key: "notification.record.transferFrom",
      values: { ref: "7", other: "Gudang Pusat" },
    });
    // A warehouse that no longer exists is named "" — the transfer alone.
    expect(recordOf(item({ kind: NotificationKind.WAREHOUSE_TRANSFER_CREATED }))).toEqual({
      key: "notification.record.transfer",
      values: { ref: "7" },
    });
  });

  it("names a payment by the team it was paid to", () => {
    expect(recordOf(item({ kind: NotificationKind.LIABILITY_PAYMENT_ACCEPTED, actorTeamName: "Gudang Pusat" }))).toEqual({
      key: "notification.record.liability",
      values: { ref: "Gudang Pusat" },
    });
  });
});

describe("unreadBadge", () => {
  it("is nothing at zero, the figure up to nine, 9+ past it", () => {
    expect(unreadBadge(0)).toBeNull();
    expect(unreadBadge(-1)).toBeNull();
    expect(unreadBadge(1)).toBe("1");
    expect(unreadBadge(9)).toBe("9");
    expect(unreadBadge(10)).toBe("9+");
    expect(unreadBadge(250)).toBe("9+");
  });
});

describe("latestNotifications", () => {
  const nth = (n: number) => item({ id: `n${n}`, recordId: String(n), createdAt: BigInt(1_000_000 + n) });

  it("is newest first and at most the limit", () => {
    const items = Array.from({ length: 30 }, (_, i) => nth(i));
    const latest = latestNotifications(items);

    expect(latest).toHaveLength(NOTIFICATION_LIMIT);
    expect(latest[0]!.id).toBe("n29");
    expect(latest.at(-1)!.id).toBe(`n${30 - NOTIFICATION_LIMIT}`);
  });
});
