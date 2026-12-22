import type { TFunction } from "i18next";

import { type XlsxCell, type XlsxSheet, xlsxFile } from "../../lib/xlsxFile";
import type { StatementRow, Totals } from "./statement";

// UNDUH: the statement on screen as an .xlsx (a-report-export-is-the-whole-view-as-a-file; accepted as drawn in #449),
// written in the browser by lib/xlsxFile.ts — the Analytic report's writer, called, not copied. One sheet: the open tab,
// its two periods as the two figure columns, every line in the order drawn (indented as on screen). A figure is written
// exactly; a line with no source yet is an EMPTY cell (the screen says *belum ada sumber*, never 0), and so is a period
// the team did not exist in. A Selisih is a row like any other (a-neraca-that-does-not-balance-shows-its-selisih). The
// file holds exactly the view, so the browser writes it — as the Analytic report's (the-analytic-report-downloads-as-excel)
// — and it stores nothing on the server.

const INDENT = ["", "  ", "    "];

/** The sheet — the line's name, then the chosen period, then the one before. */
export function statementSheet(
  t: TFunction,
  name: string,
  rows: StatementRow[],
  columns: [string, string],
  current: Totals,
  previous: Totals | null,
): XlsxSheet {
  const gap = (current.selisih ?? 0) !== 0 || (previous?.selisih ?? 0) !== 0;
  const cell = (row: StatementRow, totals: Totals | null): XlsxCell => {
    if (row.kind === "heading" || totals === null) return null;
    if (row.kind === "line" && row.noSource) return null;
    return totals[row.key] ?? 0;
  };
  const label = (row: StatementRow) => {
    const text = t(`financialReport.lines.${row.key}`);
    if (row.kind === "heading" || (row.kind === "line" && row.caps)) return text.toUpperCase();
    if (row.kind === "line" && row.noSource) return `${INDENT[row.indent ?? 0]}${text} (${t("financialReport.noSource.badge")})`;
    return `${row.kind === "line" ? INDENT[row.indent ?? 0] : ""}${text}`;
  };

  return {
    name,
    columns: [{ heading: t("financialReport.columns.line") }, { heading: columns[0] }, { heading: columns[1] }],
    rows: rows
      .filter((row) => row.kind !== "selisih" || gap)
      .map((row) => [label(row), cell(row, current), cell(row, previous)]),
  };
}

/** Writes the sheet and hands the browser the file. */
export async function downloadStatement(sheet: XlsxSheet, filename: string): Promise<void> {
  const blob = await xlsxFile.write(sheet);
  xlsxFile.save(blob, filename);
}
