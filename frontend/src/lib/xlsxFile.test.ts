import { describe, expect, it } from "vitest";

import { PERCENT_FORMAT, XLSX_MIME, cellRef, headerOf, sheetName, writeXlsx } from "./xlsxFile";

// THE FILE AS EXCEL READS IT (the-analytic-report-downloads-as-excel) — written by writeXlsx, then opened here the way a
// spreadsheet opens it: the zip, the sheet's XML, its shared strings and styles. What the owner's rule asks of the file:
// money and quantities as NUMBERS, exact (the screen rounds, the file does not); a ratio the exact ratio under a percent
// display; a figure the screen reads "—" an empty cell, never 0.

/** The files inside a zip — a reader of the zip format's own directory, inflating with the platform's DecompressionStream. */
async function unzip(blob: Blob): Promise<Map<string, string>> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = new TextDecoder();

  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  expect(end, "the zip's end record").toBeGreaterThanOrEqual(0);

  const out = new Map<string, string>();
  let at = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const extra = view.getUint16(at + 30, true);
    const comment = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = text.decode(bytes.subarray(at + 46, at + 46 + nameLength));

    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.slice(start, start + size);
    const raw =
      method === 0
        ? data
        : new Uint8Array(
            await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer(),
          );
    out.set(name, text.decode(raw));
    at += 46 + nameLength + extra + comment;
  }

  return out;
}

interface Cell {
  ref: string;
  type?: string;
  style?: string;
  value: string;
}

/** The sheet's cells, by reference — a shared string resolved to its text. */
async function cellsOf(blob: Blob): Promise<{ cells: Map<string, Cell>; files: Map<string, string> }> {
  const files = await unzip(blob);
  const strings = [...(files.get("xl/sharedStrings.xml") ?? "").matchAll(/<si>(.*?)<\/si>/gs)].map(([, si]) =>
    [...si!.matchAll(/<t[^>]*>(.*?)<\/t>|<t[^>]*\/>/gs)].map(([, t]) => t ?? "").join(""),
  );

  const sheet = files.get("xl/worksheets/sheet1.xml");
  expect(sheet, "the first sheet").toBeDefined();

  const cells = new Map<string, Cell>();
  for (const [, attrs, body] of sheet!.matchAll(/<c(\s[^>]*?)(?:\/>|>(.*?)<\/c>)/gs)) {
    const ref = /\br="([A-Z]+\d+)"/.exec(attrs!)![1]!;
    const type = /\bt="(\w+)"/.exec(attrs!)?.[1];
    const style = /\bs="(\d+)"/.exec(attrs!)?.[1];
    const raw = /<v>(.*?)<\/v>/s.exec(body ?? "")?.[1] ?? "";
    cells.set(ref, { ref, type, style, value: type === "s" ? strings[Number(raw)]! : raw });
  }

  return { cells, files };
}

describe("writeXlsx", () => {
  const sheet = {
    name: "Analitik",
    columns: [
      { heading: "Toko" },
      { heading: "Pesanan dibuat" },
      { heading: "Total dibuat" },
      { heading: "Rasio", format: "percent" as const },
    ],
    rows: [
      ["Toko Melati", 42, 1250000.125, 0.123456],
      ["Toko Satria", 0, -98765.4321, null],
      ["#1044", 7, 9007199254740, 1],
    ],
  };

  it("writes one header row, then a row per table row, as an .xlsx", async () => {
    const blob = await writeXlsx(sheet);
    expect(blob.type).toBe(XLSX_MIME);

    const { cells, files } = await cellsOf(blob);
    expect(files.get("xl/workbook.xml")).toContain('name="Analitik"');
    expect(["A1", "B1", "C1", "D1"].map((r) => cells.get(r)?.value)).toEqual(["Toko", "Pesanan dibuat", "Total dibuat", "Rasio"]);
    expect(["A2", "A3", "A4"].map((r) => cells.get(r)?.value)).toEqual(["Toko Melati", "Toko Satria", "#1044"]);
    expect(cells.has("A5")).toBe(false);
  });

  it("writes every figure as a NUMBER, exactly — never rounded", async () => {
    const { cells } = await cellsOf(await writeXlsx(sheet));

    for (const [ref, value] of [
      ["B2", "42"],
      ["C2", "1250000.125"],
      ["B3", "0"],
      ["C3", "-98765.4321"],
      ["C4", "9007199254740"],
    ] as const) {
      expect(cells.get(ref), ref).toMatchObject({ value });
      // A number cell has no `t` — a text cell's t="s" is what a SUM skips.
      expect(cells.get(ref)?.type, ref).toBeUndefined();
    }
  });

  it("writes a ratio as the exact ratio under the percent display", async () => {
    const { cells, files } = await cellsOf(await writeXlsx(sheet));

    expect(cells.get("D2")).toMatchObject({ value: "0.123456", type: undefined });
    expect(cells.get("D4")).toMatchObject({ value: "1", type: undefined });
    const style = cells.get("D2")!.style;
    expect(style, "a styled cell").toBeDefined();

    // The cell's style → its number format → the format's code.
    const styles = files.get("xl/styles.xml")!;
    const xf = [...styles.matchAll(/<xf\b[^>]*?numFmtId="(\d+)"/g)].map(([, id]) => id);
    const formats = new Map([...styles.matchAll(/<numFmt\b[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)].map(([, id, code]) => [id, code]));
    const cellXfs = /<cellXfs[^>]*>(.*?)<\/cellXfs>/s.exec(styles)![1]!;
    const numFmtOf = [...cellXfs.matchAll(/<xf\b([^>]*)/g)].map(([, a]) => /numFmtId="(\d+)"/.exec(a!)?.[1]);
    expect(xf.length).toBeGreaterThan(0);
    expect(formats.get(numFmtOf[Number(style)]!)).toBe(PERCENT_FORMAT);

    // A figure column that is not a ratio carries no style.
    expect(cells.get("C2")?.style).toBeUndefined();
  });

  it('writes a figure the screen reads "—" (unset) as an empty cell, never 0', async () => {
    const { cells } = await cellsOf(await writeXlsx(sheet));

    expect(cells.get("D3")?.value).toBe("");
    expect(cells.get("D3")?.value).not.toBe("null");
  });

  it("keeps a sheet name Excel accepts", () => {
    expect(sheetName("Analitik")).toBe("Analitik");
    expect(sheetName("a/b:c*d?e[f]g\\h")).toBe("a b c d e f g h");
    expect(sheetName("x".repeat(40))).toHaveLength(31);
    expect(sheetName("[]")).toBe("Sheet1");
  });
});

// TWO HEADER ROWS (the-analytic-table-heads-each-metric-over-its-fields): the file carries the screen's headings — each
// metric's name on the first row, merged across its fields (at their start, as on screen); the fields on the second;
// the group's heading merged down both rows.
describe("writeXlsx — heading groups", () => {
  const grouped = {
    name: "Analytic",
    columns: [
      { heading: "Shop" },
      { heading: "Count" },
      { heading: "Total" },
      { heading: "MP total" },
      { heading: "Amount" },
    ],
    groups: [
      { heading: null, span: 1 },
      { heading: "Orders created", span: 3 },
      { heading: "Ads expense, a long heading", span: 1 },
    ],
    rows: [
      ["Toko Melati", 42, 1250000, 1300000, 100000],
      ["Toko Satria", 0, 0, 0, null],
    ],
  };

  /** The sheet's merged ranges, as written. */
  const mergesOf = (files: Map<string, string>) =>
    [...files.get("xl/worksheets/sheet1.xml")!.matchAll(/<mergeCell ref="([A-Z]+\d+:[A-Z]+\d+)"/g)].map(([, ref]) => ref);

  /** The columns' widths, as written. */
  const widthsOf = (files: Map<string, string>) =>
    [...files.get("xl/worksheets/sheet1.xml")!.matchAll(/<col\b[^>]*\bwidth="([\d.]+)"/g)].map(([, w]) => Number(w));

  it("writes each group's heading on the first row, the columns' own on the second, the rows after them", async () => {
    const { cells } = await cellsOf(await writeXlsx(grouped));

    expect(["A1", "B1", "E1"].map((r) => cells.get(r)?.value)).toEqual(["Shop", "Orders created", grouped.groups[2]!.heading]);
    // Under a merged heading the first row is empty.
    expect(["C1", "D1"].map((r) => cells.get(r)?.value ?? "")).toEqual(["", ""]);
    expect(["A2", "B2", "C2", "D2", "E2"].map((r) => cells.get(r)?.value ?? "")).toEqual(["", "Count", "Total", "MP total", "Amount"]);
    expect(["A3", "B3", "E3"].map((r) => cells.get(r)?.value)).toEqual(["Toko Melati", "42", "100000"]);
    expect(cells.get("B3")?.type).toBeUndefined();
    expect(["A4", "E4"].map((r) => cells.get(r)?.value)).toEqual(["Toko Satria", ""]);
    expect(cells.has("A5")).toBe(false);
  });

  it("merges a group's heading across its columns, and a column in no group down both rows", async () => {
    const { files } = await cellsOf(await writeXlsx(grouped));

    // A one-column group needs no merge across.
    expect(mergesOf(files)).toEqual(["A1:A2", "B1:D1"]);
  });

  it("centres a group's heading over its columns — the column in no group and the columns' own stay plain", async () => {
    const { cells, files } = await cellsOf(await writeXlsx(grouped));
    // The styles' cell formats in order: a cell's `s` is its index among them.
    const xfs = [...(/<cellXfs[^>]*>(.*?)<\/cellXfs>/s.exec(files.get("xl/styles.xml") ?? "")?.[1] ?? "").matchAll(/<xf\b[^>]*?(?:\/>|>.*?<\/xf>)/gs)].map(
      ([xf]) => xf,
    );
    const centred = (ref: string) => {
      const style = cells.get(ref)?.style;
      return style !== undefined && /<alignment\b[^>]*horizontal="center"/.test(xfs[Number(style)] ?? "");
    };

    expect(["B1", "E1"].map(centred)).toEqual([true, true]);
    expect(["B1", "E1"].map((r) => cells.get(r)?.value)).toEqual(["Orders created", grouped.groups[2]!.heading]);
    for (const ref of ["A1", "B2", "C2"]) expect(cells.get(ref)?.style, ref).toBeUndefined();
  });

  it("widens a column whose group's heading is longer than it", async () => {
    const { files } = await cellsOf(await writeXlsx(grouped));
    const widths = widthsOf(files);

    // E: *Amount* and 100000 alone would make it 10 wide; its heading is 27 characters.
    expect(widths[4]).toBeGreaterThanOrEqual(grouped.groups[2]!.heading!.length);
    // B–D: their own texts already hold *Orders created*.
    expect(widths.slice(1, 4)).toEqual([10, 10, 10]);
  });

  it("refuses groups that do not cover the columns exactly", async () => {
    await expect(writeXlsx({ ...grouped, groups: [{ heading: null, span: 1 }, { heading: "Orders", span: 3 }] })).rejects.toThrow(
      /cover 4 columns, the sheet has 5/,
    );
    expect(() => headerOf({ ...grouped, groups: [...grouped.groups, { heading: "x", span: 0 }] })).toThrow();
  });

  it("writes one header row when the sheet has no groups", () => {
    expect(headerOf({ ...grouped, groups: undefined })).toEqual({
      rows: [["Shop", "Count", "Total", "MP total", "Amount"]],
      merges: [],
    });
  });

  it("names a cell as Excel does", () => {
    expect([cellRef(0, 1), cellRef(3, 1), cellRef(25, 2), cellRef(26, 2), cellRef(27, 10), cellRef(701, 1), cellRef(702, 1)]).toEqual([
      "A1",
      "D1",
      "Z2",
      "AA2",
      "AB10",
      "ZZ1",
      "AAA1",
    ]);
  });
});
