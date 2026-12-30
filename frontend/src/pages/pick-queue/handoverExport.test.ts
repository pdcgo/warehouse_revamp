import type { TFunction } from "i18next";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Order, OrderPick } from "../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import type { ScanRow } from "./components/scanRows";

const client = vi.hoisted(() => ({
  orderPickLines: vi.fn(async (req: { teamId: bigint; orderIds: bigint[] }) => ({
    orders: req.orderIds.map((orderId) => ({ orderId, lines: [] as unknown[] })),
  })),
}));

vi.mock("../../api/clients", () => ({ orderClient: client }));
// The dialog's rows are React; the file needs the word of a row's answer alone.
vi.mock("./components/scanRows", () => ({ scanValidKey: (valid: string) => valid }));

const { handoverFilename, handoverTable, readHandoverLines } = await import("./handoverExport");

/** The words are their keys — the last part of each. */
const t = ((id: string) => id.split(".").at(-1)!) as unknown as TFunction;

const order = (id: bigint, rest: Partial<Order> = {}) =>
  ({ id, status: OrderStatus.PACKED, receiptCode: `RESI-${id}`, orderExternalRefId: `REF-${id}`, itemQuantity: 3n, ...rest }) as Order;

const row = (code: string, rest: Partial<ScanRow> = {}): ScanRow => ({ code, orders: [], cancelled: [], asking: false, done: false, ...rest });

const line = (productId: bigint, productCode: string, name: string) => ({ productId, productCode, name }) as OrderPick["lines"][number];

beforeEach(() => {
  client.orderPickLines.mockClear();
});

describe("Scan to Hand Over as a file", () => {
  it("is a line per order: its resi, its order id, its products once each, its units, its status, the scan's answer", () => {
    const lines = new Map([["7", [line(1n, "KPH-M", "Kemeja"), line(1n, "KPH-M", "Kemeja"), line(2n, "TOP-01", "Topi")]]]);
    const table = handoverTable([row("RESI-7", { orders: [order(7n)] })], lines, () => "valid", t);

    expect(table.headings).toEqual(["resi", "orderId", "codes", "names", "kinds", "units", "orderStatus", "scanStatus"]);
    expect(table.rows).toHaveLength(1);
    expect(table.rows[0]!.slice(0, 6)).toEqual(["RESI-7", "REF-7", "KPH-M, TOP-01", "Kemeja, Topi", 2, 3]);
    expect(table.rows[0]![7]).toBe("valid");
  });

  it("writes a code of no order as itself and the scan's answer alone", () => {
    const table = handoverTable([row("ASING-1")], new Map(), () => "notFound", t);
    expect(table.rows).toEqual([["ASING-1", null, null, null, null, null, null, "notFound"]]);
  });

  it("gives a label of several orders a line each, and a cancelled one its line", () => {
    const shared = row("SPX-1", { orders: [order(7n), order(8n)] });
    const cancelled = row("SPX-2", { cancelled: [order(9n, { status: OrderStatus.CANCEL })] });
    const table = handoverTable([shared, cancelled], new Map(), () => "invalid", t);
    expect(table.rows.map((cells) => cells[0])).toEqual(["RESI-7", "RESI-8", "RESI-9"]);
  });

  it("keeps the product cells empty for an order the server did not answer, and falls back to the code scanned", () => {
    const table = handoverTable([row("TK-7", { orders: [order(7n, { receiptCode: "", orderExternalRefId: "" })] })], new Map(), () => "valid", t);
    expect(table.rows[0]!.slice(0, 6)).toEqual(["TK-7", null, null, null, null, 3]);
  });

  it("asks each order's products once, a limited number of orders a call", async () => {
    const many = Array.from({ length: 120 }, (_, i) => row(`R${i}`, { orders: [order(BigInt(i + 1))] }));
    const lines = await readHandoverLines(11n, [...many, many[0]!]);

    const asked = client.orderPickLines.mock.calls.flatMap(([req]) => req.orderIds);
    expect(asked).toHaveLength(120);
    expect(new Set(asked).size).toBe(120);
    expect(client.orderPickLines.mock.calls.length).toBeGreaterThan(1);
    expect(lines.size).toBe(120);
  });

  it("asks nothing when no row is an order", async () => {
    await readHandoverLines(11n, [row("ASING-1")]);
    expect(client.orderPickLines).not.toHaveBeenCalled();
  });

  it("is named by the day and the minute in Jakarta", () => {
    expect(handoverFilename(t, new Date("2026-12-29T18:05:00Z"))).toBe("name-2026-12-30-0105.csv");
  });
});
