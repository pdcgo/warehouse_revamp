import { describe, expect, it } from "vitest";

import { PERCENT_FORMAT, XLSX_MIME, sheetName, writeXlsx } from "./xlsxFile";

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
