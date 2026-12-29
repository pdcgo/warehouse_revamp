// A TABLE AS A .CSV FILE, WRITTEN IN THE BROWSER WITH NO PACKAGE — a header line, then a line per row, comma-separated.
//
// A spreadsheet GUESSES what a CSV cell is, and three guesses ruin a warehouse's file, so they are answered here:
//   - a long number (a resi, a marketplace order id) becomes 5.79E+17 and loses its last digits, and `08…` its zero — a
//     TEXT cell of digits is written as ="…", which a spreadsheet reads as that exact text;
//   - a text beginning with = + - @ runs as a formula — a product's name is typed by another team — so it gets a leading ';
//   - letters outside ASCII are misread — the file opens with a UTF-8 byte-order mark.

/** A cell: text, a number a spreadsheet can sum, or nothing. */
export type CsvCell = string | number | null;

const BOM = "\uFEFF";

/** Text a spreadsheet would turn into a number or a date: digits, with only the marks those are written with. */
const READ_AS_NUMBER = /^\d[\d./:-]*(e\d+)?$/i;

function cellOf(cell: CsvCell): string {
  if (cell === null) return "";
  if (typeof cell === "number") return String(cell);

  const text = READ_AS_NUMBER.test(cell) ? `="${cell}"` : /^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell;

  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function csvOf(headings: string[], rows: CsvCell[][]): string {
  return BOM + [headings, ...rows].map((row) => row.map(cellOf).join(",")).join("\r\n") + "\r\n";
}

export function csvBlob(headings: string[], rows: CsvCell[][]): Blob {
  return new Blob([csvOf(headings, rows)], { type: "text/csv;charset=utf-8" });
}
