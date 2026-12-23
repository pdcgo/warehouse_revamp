import { describe, expect, it } from "vitest";

import type { DateRange } from "../../components/datetime/DateRangePicker";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { type MetricDef, TABLE_GROUPS, groupOffered, offeredTo } from "./catalogue";
import { DEFAULT_RANGE, defaultSort, formatReportState, parseReportState } from "./url";

// THE PERIOD IN A REPORT'S LINK (the-report-lives-in-the-url, the-quick-ranges-are-days-then-months-then-years; backlog
// #457). A month preset — Last 1 month up to Last 1 year — used to be written `r=undefinedd`, which nothing reads, so the
// report snapped back to the last 30 days. It is `r=<n>m` now; the day and fixed-window links read as before.

const rangeOf = (r: string) => parseReportState(new URLSearchParams({ g: "product", r })).range;
const linkOf = (range: DateRange) =>
  formatReportState({ ...parseReportState(new URLSearchParams("g=product")), range }).get("r");

describe("the period in the link", () => {
  it.each([1, 3, 6, 12])("keeps the last %i months as months, and reads them back as the same months", (months) => {
    const range: DateRange = { kind: "relative", months };

    expect(linkOf(range)).toBe(`${months}m`);
    expect(rangeOf(`${months}m`)).toEqual(range);
    expect(rangeOf(linkOf(range)!)).toEqual(range);
  });

  it("reads an old day link as before — 30d is the last 30 days, still the default", () => {
    expect(rangeOf("30d")).toEqual({ kind: "relative", days: 30 });
    expect(rangeOf("30d")).toEqual(DEFAULT_RANGE);
    expect(rangeOf("7d")).toEqual({ kind: "relative", days: 7 });
    expect(linkOf({ kind: "relative", days: 7 })).toBe("7d");
  });

  it("reads a fixed window as before", () => {
    expect(rangeOf("2026-10-01..2026-10-31")).toEqual({ kind: "absolute", from: "2026-10-01", to: "2026-10-31" });
    expect(linkOf({ kind: "absolute", from: "2026-10-01", to: "2026-10-31" })).toBe("2026-10-01..2026-10-31");
  });

  it("opens on the default for what a report cannot read — All dates, an open end, a reversed window, no count", () => {
    for (const r of ["all", "..2026-10-31", "2026-10-01..", "2026-10-31..2026-10-01", "0m", "m", "12y", "undefinedd"]) {
      expect(rangeOf(r), r).toEqual(DEFAULT_RANGE);
    }
  });

  it("a month is never read as the default's 30 days", () => {
    expect(rangeOf("1m")).not.toEqual(DEFAULT_RANGE);
  });
});

// A METRIC THE READER'S ROLE MAY NOT READ (the-hutang-piutang-prototype-is-accepted, *a link a role may not read*): the
// page passes offeredTo for the person's role, and a refused metric goes the way a metric the group cannot read goes —
// dropped, its sort falling back with it. Without a reader, every metric is kept (the remembered report's own reading).
describe("a metric the reader may not read", () => {
  const PAYABLE = "metrics/liabilities/payable";
  const CREATED = "metrics/orders/created";
  const link = new URLSearchParams({ g: "daily", m: `${CREATED},${PAYABLE}`, r: "7d", s: `${PAYABLE}:payable_closing:desc` });
  const forACs = (def: MetricDef) => offeredTo(def, Role.SELLING_CS);

  it("is dropped from the link, and its sort with it", () => {
    const state = parseReportState(link, forACs);

    expect(state.metricIds).toEqual([CREATED]);
    expect(state.sort).toBeNull();
  });

  it("is kept for a role its request admits, and without a reader", () => {
    for (const state of [parseReportState(link, (def) => offeredTo(def, Role.SELLING_OWNER)), parseReportState(link)]) {
      expect(state.metricIds).toEqual([CREATED, PAYABLE]);
      expect(state.sort).toEqual({ by: "field", metricId: PAYABLE, field: "payable_closing", dir: "desc" });
    }
  });

  // ⚠ My spec (#506): its group goes with it — Tim serves only Hutang and Piutang (groupOffered).
  it("takes Tim with it: a CS's link grouped by Tim opens as an unknown group does", () => {
    const byTim = new URLSearchParams({ g: "counterparty", m: PAYABLE, r: "7d" });

    expect(parseReportState(byTim, forACs).groupBy).toBe("shop");
    expect(parseReportState(byTim, (def) => offeredTo(def, Role.SELLING_OWNER)).groupBy).toBe("counterparty");
    expect(parseReportState(byTim).groupBy).toBe("counterparty");
  });

  it("hides no other group from a CS, and none without a reader", () => {
    expect(TABLE_GROUPS.filter((g) => !groupOffered(g, forACs))).toEqual(["counterparty"]);
    expect(TABLE_GROUPS.filter((g) => !groupOffered(g, () => true))).toEqual([]);
  });
});

// A SAVED LINK SORTED BY A FIELD THAT LEFT ITS METRIC (inventory_metric 23 — the-restock-metric-is-the-owners-fourteen-
// fields: Restock's `lost_count` / `lost_value` are gone): the metric stays on the report and the sort is dropped, so the
// table opens on its default — the first field, Created count — as a hidden sort falls back
// (the-hutang-piutang-prototype-is-accepted), never on the service's refusal. A kept field's sort still opens as saved.
describe("a link sorted by a field its metric no longer has", () => {
  const RESTOCK = "metrics/inventory/restock";

  it.each(["lost_count", "lost_value"])("keeps Restock and drops a sort by %s — the default sort follows", (field) => {
    const state = parseReportState(new URLSearchParams({ g: "product", m: RESTOCK, r: "7d", s: `${RESTOCK}:${field}:desc` }));

    expect(state.metricIds).toEqual([RESTOCK]);
    expect(state.sort).toBeNull();
    expect(defaultSort(state.groupBy, state.metricIds)).toEqual({ by: "field", metricId: RESTOCK, field: "ordered_count", dir: "desc" });
  });

  it("still opens a saved sort by created count or created amount — their proto names kept", () => {
    for (const field of ["ordered_count", "ordered_value"]) {
      const state = parseReportState(new URLSearchParams({ g: "product", m: RESTOCK, r: "7d", s: `${RESTOCK}:${field}:asc` }));

      expect(state.sort).toEqual({ by: "field", metricId: RESTOCK, field, dir: "asc" });
    }
  });
});

// A SAVED LINK WHOSE GROUP ITS METRICS NO LONGER FOLLOW (inventory_metric 34 — return-stock-is-the-owners-fourteen-fields:
// Return Stock lost its supplier group, owner B): the group gives way, not the metric — the link opens on the first group
// offered that Return Stock follows (By shop), Return Stock kept, never the service's refusal. A link whose group one of
// its metrics still follows keeps it, as before.
describe("a link grouped by a group its metric no longer has", () => {
  const RETURN = "metrics/inventory/return";
  const LOST = "metrics/inventory/lost";

  it("opens Return Stock by supplier on the first group it follows, By shop, the metric kept", () => {
    for (const offered of [undefined, (def: MetricDef) => offeredTo(def, Role.SELLING_OWNER)]) {
      const state = parseReportState(new URLSearchParams({ g: "supplier", m: RETURN, r: "7d" }), offered);

      expect(state.groupBy).toBe("shop");
      expect(state.metricIds).toEqual([RETURN]);
      expect(defaultSort(state.groupBy, state.metricIds)).toEqual({ by: "field", metricId: RETURN, field: "created_count", dir: "desc" });
    }
  });

  it("keeps a saved sort by one of Return Stock's fields on the group it opens on", () => {
    const state = parseReportState(new URLSearchParams({ g: "supplier", m: RETURN, r: "7d", s: `${RETURN}:back_count:asc` }));

    expect(state.groupBy).toBe("shop");
    expect(state.sort).toEqual({ by: "field", metricId: RETURN, field: "back_count", dir: "asc" });
  });

  it("keeps the supplier group when another metric of the link still follows it — Return Stock goes, as before", () => {
    const state = parseReportState(new URLSearchParams({ g: "supplier", m: `${RETURN},${LOST}`, r: "7d" }));

    expect(state.groupBy).toBe("supplier");
    expect(state.metricIds).toEqual([LOST]);
  });

  it("keeps a group a link names with no metric, and Return Stock's own groups as saved", () => {
    expect(parseReportState(new URLSearchParams({ g: "supplier", r: "7d" })).groupBy).toBe("supplier");
    for (const g of ["team", "shop", "user", "product", "warehouse", "daily", "weekly", "monthly", "yearly"]) {
      const state = parseReportState(new URLSearchParams({ g, m: RETURN, r: "7d" }));

      expect(state.groupBy, g).toBe(g);
      expect(state.metricIds, g).toEqual([RETURN]);
    }
  });
});

// A SAVED WAREHOUSE TRANSFER LINK GROUPED BY SUPPLIER AND SORTED BY IN TRANSIT (inventory_metric 44 —
// warehouse-transfer-is-the-owners-sixteen-fields: the supplier group and both in-transit fields left the metric): the
// group gives way to the first group offered that Warehouse Transfer follows (By team) and the sort to the default —
// the first field, transfer out created count — Warehouse Transfer kept, never the service's refusal.
describe("a saved Warehouse Transfer link by supplier, sorted by in transit", () => {
  const TRANSFER = "metrics/inventory/transfer";

  it.each(["in_transit_count", "in_transit_value"])("opens By team, sorted by the first field — not by %s", (field) => {
    for (const offered of [undefined, (def: MetricDef) => offeredTo(def, Role.SELLING_OWNER)]) {
      const state = parseReportState(
        new URLSearchParams({ g: "supplier", m: TRANSFER, r: "7d", s: `${TRANSFER}:${field}:desc` }),
        offered,
      );

      expect(state.groupBy).toBe("team");
      expect(state.metricIds).toEqual([TRANSFER]);
      expect(state.sort).toBeNull();
      expect(defaultSort(state.groupBy, state.metricIds)).toEqual({ by: "field", metricId: TRANSFER, field: "sent_count", dir: "desc" });
    }
  });

  it("drops a sort by in transit on a group it still follows too — the first field follows", () => {
    const state = parseReportState(new URLSearchParams({ g: "warehouse", m: TRANSFER, r: "7d", s: `${TRANSFER}:in_transit_count:asc` }));

    expect(state.groupBy).toBe("warehouse");
    expect(state.sort).toBeNull();
    expect(defaultSort(state.groupBy, state.metricIds)).toEqual({ by: "field", metricId: TRANSFER, field: "sent_count", dir: "desc" });
  });

  it("still opens a saved sort by out created or in accepted — their proto names kept", () => {
    for (const field of ["sent_count", "sent_value", "received_count", "received_value"]) {
      const state = parseReportState(new URLSearchParams({ g: "product", m: TRANSFER, r: "7d", s: `${TRANSFER}:${field}:asc` }));

      expect(state.sort).toEqual({ by: "field", metricId: TRANSFER, field, dir: "asc" });
    }
  });

  it("keeps Warehouse Transfer's own groups as saved", () => {
    for (const g of ["team", "product", "warehouse", "daily", "weekly", "monthly", "yearly"]) {
      const state = parseReportState(new URLSearchParams({ g, m: TRANSFER, r: "7d" }));

      expect(state.groupBy, g).toBe(g);
      expect(state.metricIds, g).toEqual([TRANSFER]);
    }
  });
});
