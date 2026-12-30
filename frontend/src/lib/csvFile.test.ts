import { describe, expect, it } from "vitest";

import { csvBlob, csvOf } from "./csvFile";

const cell = (value: string | number | null) => csvOf(["h"], [[value]]).split("\r\n")[1];

describe("a table as a .csv", () => {
  it("opens with a byte-order mark, a line per row, commas between, a line end after the last", () => {
    expect(csvOf(["Resi", "Unit"], [["JNE-A1", 2], ["SPX B2", null]])).toBe("\uFEFFResi,Unit\r\nJNE-A1,2\r\nSPX B2,\r\n");
  });

  it("keeps a long number and a leading zero as they are written", () => {
    expect(cell("579012345678901234")).toBe('"=""579012345678901234"""');
    expect(cell("0812")).toBe('"=""0812"""');
    expect(cell("24/09/2026")).toBe('"=""24/09/2026"""');
    expect(cell("12E5")).toBe('"=""12E5"""');
  });

  it("leaves a number a number, and a code with letters a plain text", () => {
    expect(cell(12)).toBe("12");
    expect(cell("SP-2409-8841")).toBe("SP-2409-8841");
    expect(cell("88120347TK")).toBe("88120347TK");
  });

  it("runs no text as a formula", () => {
    expect(cell("=1+1")).toBe("'=1+1");
    expect(cell("+62812")).toBe("'+62812");
    expect(cell("-5")).toBe("'-5");
    expect(cell("@SUM(A1)")).toBe("'@SUM(A1)");
  });

  it("quotes a comma, a quote and a new line", () => {
    expect(cell("Hijab, hitam")).toBe('"Hijab, hitam"');
    expect(cell('Gelas 12"')).toBe('"Gelas 12"""');
    expect(csvOf(["h"], [["a\nb"]])).toBe('\uFEFFh\r\n"a\nb"\r\n');
  });

  it("is a CSV file", async () => {
    const blob = csvBlob(["h"], [["é"]]);
    expect(blob.type).toBe("text/csv;charset=utf-8");
    // The mark is three bytes of the file, not lost as it is written.
    expect([...new Uint8Array(await blob.arrayBuffer())].slice(0, 3)).toEqual([0xef, 0xbb, 0xbf]);
  });
});
