// A TABLE AS AN .XLSX FILE, WRITTEN IN THE BROWSER — for a report whose file the frontend makes itself (the Analytic
// report, the-analytic-report-downloads-as-excel; the other reports' files are their service's, san_export). The same
// file shape as san_export's:
//   - one header row, then a row per table row;
//   - a string stays a string cell, a NUMBER is written exactly as it is (the screen rounds, the file does not), so the
//     spreadsheet can sum it;
//   - a ratio is the exact ratio under a percent format — only the spreadsheet's display rounds it, as the screen does;
//   - a figure the screen reads "—" (unset) is an empty cell, never 0.
// A sheet with heading GROUPS has TWO header rows, as the Analytic table has (the-analytic-table-heads-each-metric-over-
// its-fields): a group's heading on the first, merged across its columns (at their start, as the screen's); the columns'
// own on the second; a column in no group headed once, its heading merged down both rows.
//
// The writer is excel-builder-vanilla (one dependency, fflate; MIT), and it is loaded ONLY when a file is made — a
// dynamic import, its own chunk, never in a page's first load.

/** How a column's cells read in the spreadsheet: as they are, or a ratio shown as a percentage. */
export type XlsxColumnFormat = "plain" | "percent";

export interface XlsxColumn {
  heading: string;
  format?: XlsxColumnFormat;
}

/**
 * A heading over several columns, on a header row of its own above theirs — an Analytic metric over its fields. Its
 * `heading` is null for columns that stand in no group (the table's row names): each is headed once, down both rows.
 */
export interface XlsxHeadingGroup {
  heading: string | null;
  /** How many columns it heads, from where the group before it ended. */
  span: number;
}

/** A cell: text, a number written exactly, or nothing (an empty cell). */
export type XlsxCell = string | number | null;

export interface XlsxSheet {
  /** The sheet's tab — at most 31 characters, none of `[]:*?/\` (Excel's rule; cut and replaced here). */
  name: string;
  columns: XlsxColumn[];
  /** The groups, left to right, their spans adding up to the columns — absent, the sheet has one header row. */
  groups?: XlsxHeadingGroup[];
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

/** A cell's A1 reference — `col` counted from 0, `row` from 1: (0, 1) → A1, (27, 2) → AB2. */
export function cellRef(col: number, row: number): string {
  let letters = "";
  for (let n = col + 1; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;

  return `${letters}${row}`;
}

/** Where each group starts — its first column, counted from 0. Refuses groups that do not cover the columns exactly. */
function groupStarts(sheet: XlsxSheet): number[] {
  const groups = sheet.groups ?? [];
  const covered = groups.reduce((n, g) => n + g.span, 0);
  if (groups.some((g) => !Number.isInteger(g.span) || g.span < 1) || covered !== sheet.columns.length) {
    throw new Error(`heading groups cover ${covered} columns, the sheet has ${sheet.columns.length}`);
  }

  let at = 0;
  return groups.map((g) => {
    const start = at;
    at += g.span;
    return start;
  });
}

/**
 * THE HEADER — the columns' headings on one row; with groups, two rows: a group's heading on the first over its
 * columns (merged when it spans more than one), the columns' own on the second, and a column in no group headed on the
 * first and merged down the second.
 */
export function headerOf(sheet: XlsxSheet): { rows: string[][]; merges: [string, string][] } {
  const own = sheet.columns.map((c) => c.heading);
  if (!sheet.groups) return { rows: [own], merges: [] };

  const starts = groupStarts(sheet);
  const top = own.map(() => "");
  const under = own.map(() => "");
  const merges: [string, string][] = [];

  sheet.groups.forEach((group, g) => {
    const start = starts[g]!;
    if (group.heading === null) {
      for (let at = start; at < start + group.span; at++) {
        top[at] = own[at]!;
        merges.push([cellRef(at, 1), cellRef(at, 2)]);
      }
      return;
    }

    top[start] = group.heading;
    if (group.span > 1) merges.push([cellRef(start, 1), cellRef(start + group.span - 1, 1)]);
    for (let at = start; at < start + group.span; at++) under[at] = own[at]!;
  });

  return { rows: [top, under], merges };
}

/** The columns' widths — each its longest text; a group's heading wider than its columns widens them evenly. */
function widthsOf(sheet: XlsxSheet): number[] {
  const widths = sheet.columns.map((column, at) => widthOf(column, sheet.rows, at));
  if (!sheet.groups) return widths;

  const starts = groupStarts(sheet);
  sheet.groups.forEach((group, g) => {
    if (group.heading === null) return;

    const start = starts[g]!;
    const have = widths.slice(start, start + group.span).reduce((n, w) => n + w, 0);
    const short = group.heading.length + 2 - have;
    if (short <= 0) return;

    const each = Math.ceil(short / group.span);
    for (let at = start; at < start + group.span; at++) widths[at] = Math.min(50, widths[at]! + each);
  });

  return widths;
}

/** The file, as bytes in a Blob. Loads the writer on the first call. */
export async function writeXlsx(sheet: XlsxSheet): Promise<Blob> {
  const header = headerOf(sheet);
  const { createExcelFile, createWorkbook } = await import("excel-builder-vanilla");

  const workbook = createWorkbook();
  const worksheet = workbook.createWorksheet({ name: sheetName(sheet.name) });
  const percent = sheet.columns.some((c) => c.format === "percent")
    ? (workbook.getStyleSheet().createFormat({ format: PERCENT_FORMAT }) as { id: number }).id
    : undefined;

  // A GROUP'S HEADING IS CENTRED over its columns, as the screen centres a metric's name over its fields (owner,
  // 2026-12-14: "its centered, not align to left"). A column in no group keeps the plain text it had.
  const head: (string | { value: string; metadata: { style: number } })[][] = header.rows.map((row) => [...row]);
  if (sheet.groups) {
    const centred = (workbook.getStyleSheet().createFormat({ alignment: { horizontal: "center" } }) as { id: number }).id;
    const starts = groupStarts(sheet);
    sheet.groups.forEach((group, g) => {
      if (group.heading !== null) head[0]![starts[g]!] = { value: group.heading, metadata: { style: centred } };
    });
  }

  const body = sheet.rows.map((row) =>
    sheet.columns.map((column, at) => {
      const cell = row[at] ?? null;
      // An empty cell: the writer would write null as the TEXT "null".
      if (cell === null) return "";
      if (typeof cell === "number" && column.format === "percent") return { value: cell, metadata: { style: percent } };

      return cell;
    }),
  );

  worksheet.setData([...head, ...body]);
  for (const [from, to] of header.merges) worksheet.mergeCells(from, to);
  worksheet.setColumns(widthsOf(sheet).map((width) => ({ width })));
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
