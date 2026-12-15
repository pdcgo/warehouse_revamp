import { create } from "@bufbuild/protobuf";
import { describe, expect, it } from "vitest";

import {
  FinancialReportFigureSchema,
  FinancialReportLine,
  FinancialReportPeriodSchema,
} from "../../gen/warehouse/financial_report/v1/financial_report_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { LINE_KEY, type StatementKind, statementFootnotes, statementRows, statementTotals, totalsOf } from "./statement";

// THE PAGE AND THE READ NAME THE SAME ROWS (#451 on #450): every FinancialReportLine has a row key, every row that
// carries a figure has a line, and the root team draws the warehouse's rows without Jasa gudang — as rows.go picks them.

const TYPES = [TeamType.SELLING, TeamType.WAREHOUSE, TeamType.ROOT] as const;
const KINDS: StatementKind[] = ["labaRugi", "neraca"];
const LINES = Object.values(FinancialReportLine).filter(
  (v): v is FinancialReportLine => typeof v === "number" && v !== FinancialReportLine.UNSPECIFIED,
);

describe("the read's lines and the statement's rows", () => {
  it("map 1:1 — every line a distinct row key", () => {
    const keys = LINES.map((line) => LINE_KEY[line as keyof typeof LINE_KEY]);

    expect(keys.every((key) => typeof key === "string" && key.length > 0)).toBe(true);
    expect(new Set(keys).size).toBe(LINES.length);
  });

  it.each(TYPES.flatMap((type) => KINDS.map((kind) => [TeamType[type], kind, type] as const)))(
    "every %s %s row that carries a figure has a line",
    (_name, kind, type) => {
      const known = new Set(Object.values(LINE_KEY));
      const missing = statementRows(type, kind)
        .filter((row) => row.kind !== "heading")
        .map((row) => row.key)
        .filter((key) => !known.has(key));

      expect(missing).toEqual([]);
    },
  );

  it("draws the root team the warehouse's Laba Rugi without Jasa gudang, and the warehouse's Neraca", () => {
    const root = statementRows(TeamType.ROOT, "labaRugi").map((row) => row.key);
    const warehouse = statementRows(TeamType.WAREHOUSE, "labaRugi").map((row) => row.key);

    expect(root).toEqual(warehouse.filter((key) => key !== "jasaGudang"));
    expect(statementTotals(statementRows(TeamType.ROOT, "labaRugi"), { jasaGudang: 9, pendapatanLain: 5, gaji: 2 })).toMatchObject({
      jumlahPendapatan: 5,
      jumlahBeban: 2,
      labaBersih: 3,
    });
    expect(statementRows(TeamType.ROOT, "neraca")).toBe(statementRows(TeamType.WAREHOUSE, "neraca"));
    expect(statementFootnotes(TeamType.ROOT, "labaRugi")).toEqual([]);
    expect(statementFootnotes(TeamType.ROOT, "neraca")).toEqual(["asOf"]);
  });
});

describe("totalsOf — one column of the answer", () => {
  const column = (recorded: boolean) =>
    create(FinancialReportPeriodSchema, {
      from: "2026-12-01",
      to: "2026-12-31",
      recorded,
      figures: [
        create(FinancialReportFigureSchema, { line: FinancialReportLine.PENJUALAN, amount: 1_250_500.5 }),
        create(FinancialReportFigureSchema, { line: FinancialReportLine.ADMIN_KOMISI, amount: 0, noSource: true }),
        create(FinancialReportFigureSchema, { line: FinancialReportLine.LABA_BERSIH, amount: -4_621_000 }),
        create(FinancialReportFigureSchema, { line: FinancialReportLine.SELISIH, amount: 12_500_000 }),
      ],
    });

  it("takes every figure as the server sent it — exact, a total included, a no-source line 0", () => {
    expect(totalsOf(column(true))).toEqual({ penjualan: 1_250_500.5, adminKomisi: 0, labaBersih: -4_621_000, selisih: 12_500_000 });
  });

  it("is null for a period the team had recorded nothing by — the column reads —", () => {
    expect(totalsOf(column(false))).toBeNull();
    expect(totalsOf(undefined)).toBeNull();
  });
});
