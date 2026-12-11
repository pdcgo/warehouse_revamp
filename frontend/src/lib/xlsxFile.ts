// A TABLE AS AN .XLSX FILE, WRITTEN IN THE BROWSER — for a report whose file the frontend makes itself (the Analytic
// report, the-analytic-report-downloads-as-excel; the other reports' files are their service's, san_export). The same
// file shape as san_export's:
//   - one header row, then a row per table row;
//   - a string stays a string cell, a NUMBER is written exactly as it is (the screen rounds, the file does not), so the
//     spreadsheet can sum it;
//   - a ratio is the exact ratio under a percent format — only the spreadsheet's display rounds it, as the screen does;
//   - a figure the screen reads "—" (unset) is an empty cell, never 0.
//
// The writer is excel-builder-vanilla (one dependency, fflate; MIT), and it is loaded ONLY when a file is made — a
// dynamic import, its own chunk, never in a page's first load.

/** How a column's cells read in the spreadsheet: as they are, or a ratio shown as a percentage. */
export type XlsxColumnFormat = "plain" | "percent";

export interface XlsxColumn {
  heading: string;
  format?: XlsxColumnFormat;
}

/** A cell: text, a number written exactly, or nothing (an empty cell). */
export type XlsxCell = string | number | null;

export interface XlsxSheet {
  /** The sheet's tab — at most 31 characters, none of `[]:*?/\` (Excel's rule; cut and replaced here). */
  name: string;
  columns: XlsxColumn[];
  rows: XlsxCell[][];
}

/** The percent display a ratio gets — two places, as the Analytic screen writes one. */
export const PERCENT_FORMAT = "0.00%";

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Excel refuses a sheet name over 31 characters or holding one of `[]:*?/\`. */
export function sheetName(name: string): string {
  const clean = name.replace(/[[\]:*?/\\]/g, " ").trim();

  return (clean || "Sheet1").slice(0, 31);
}

/** A column's width in characters — its longest text, within 10 and 50. */
function widthOf(column: XlsxColumn, rows: XlsxCell[][], at: number): number {
  let longest = column.heading.length;
  for (const row of rows) {
    const cell = row[at];
    if (cell !== null && cell !== undefined) longest = Math.max(longest, String(cell).length);
  }

  return Math.min(50, Math.max(10, longest + 2));
}

/** The file, as bytes in a Blob. Loads the writer on the first call. */
export async function writeXlsx(sheet: XlsxSheet): Promise<Blob> {
  const { createExcelFile, createWorkbook } = await import("excel-builder-vanilla");

  const workbook = createWorkbook();
  const worksheet = workbook.createWorksheet({ name: sheetName(sheet.name) });
  const percent = sheet.columns.some((c) => c.format === "percent")
    ? (workbook.getStyleSheet().createFormat({ format: PERCENT_FORMAT }) as { id: number }).id
    : undefined;

  const header = sheet.columns.map((c) => c.heading);
  const body = sheet.rows.map((row) =>
    sheet.columns.map((column, at) => {
      const cell = row[at] ?? null;
      // An empty cell: the writer would write null as the TEXT "null".
      if (cell === null) return "";
      if (typeof cell === "number" && column.format === "percent") return { value: cell, metadata: { style: percent } };

      return cell;
    }),
  );

  worksheet.setData([header, ...body]);
  worksheet.setColumns(sheet.columns.map((column, at) => ({ width: widthOf(column, sheet.rows, at) })));
  workbook.addWorksheet(worksheet);

  return createExcelFile(workbook, "Blob", { mimeType: XLSX_MIME });
}

/**
 * Hands the browser the file — an object URL clicked as a download, then let go. On an object a story can watch
 * (`spyOn(xlsxFile, "save")`), as a client is watched.
 */
export const xlsxFile = {
  write: writeXlsx,
  save(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    // Let go once the click has handed the browser the file.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  },
};
