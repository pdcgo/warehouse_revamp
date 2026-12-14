import { describe, expect, it } from "vitest";

import { EXPORT_PAGE_SIZE, type PageReader, isAbort, readWholeReport } from "./export";
import type { MetricBody, ReportRequest, ReportResult } from "./provider";

// THE WHOLE REPORT, PAGE AFTER PAGE (the-analytic-report-downloads-as-excel) — the owner: *"frontend iterate over page
// until all data exported"*. A fake reader stands in for the provider's two steps: it answers a ranked list of keys a
// page at a time, as MetricSearch + MetricData do, and records what it was asked.

const CREATED = "metrics/orders/created";

const REQUEST = {
  groupBy: "shop" as const,
  metricIds: [CREATED],
  filters: { from: "2026-11-12", to: "2026-12-11" },
  sort: { by: "field" as const, metricId: CREATED, field: "created_count", dir: "desc" as const },
};

/** A report of `total` shops, keys "1001"… in rank order; each body's count is its id, its money the id plus a fraction. */
function ranked(total: number, opts: { failOnPage?: number; repeatFrom?: number; emptyFrom?: number } = {}) {
  const asked: { page: number; pageSize: number; headline: boolean }[] = [];
  const all = Array.from({ length: total }, (_, i) => String(1001 + i));

  const read: PageReader = async (req: ReportRequest, _teamId, _onKeys, { headline }) => {
    // A real answer comes back on a later turn — so a read that never ends still lets the test's timeout fire.
    await new Promise((resolve) => setTimeout(resolve, 0));
    asked.push({ page: req.page, pageSize: req.pageSize, headline });
    if (req.page === opts.failOnPage) throw new Error("permission denied: the read failed");

    const offset = opts.repeatFrom !== undefined && req.page >= opts.repeatFrom ? 0 : (req.page - 1) * req.pageSize;
    const keys = opts.emptyFrom !== undefined && req.page >= opts.emptyFrom ? [] : all.slice(offset, offset + req.pageSize);
    const body = (k: string): MetricBody => ({ created_count: Number(k), created_total: Number(k) + 0.125 });
    const res: ReportResult = {
      groupBy: req.groupBy,
      keys,
      // A server that keeps saying another page follows, past its end, unless the fake says otherwise.
      hasNext: opts.repeatFrom !== undefined || opts.emptyFrom !== undefined ? true : offset + req.pageSize < total,
      cells: { [CREATED]: Object.fromEntries(keys.map((k) => [k, body(k)])) },
      summary: headline ? { [CREATED]: { created_count: 1, created_total: 2 } } : {},
    };

    return res;
  };

  return { read, asked, all };
}

describe("readWholeReport", () => {
  it("reads every page until none follows, every row once, in the pages' order", async () => {
    const fake = ranked(450);
    const rows: number[] = [];

    const whole = await readWholeReport(REQUEST, 12n, { read: fake.read, onRows: (n) => rows.push(n) });

    expect(fake.asked.map((a) => a.page)).toEqual([1, 2, 3]);
    expect(fake.asked.every((a) => a.pageSize === EXPORT_PAGE_SIZE)).toBe(true);
    expect(whole.keys).toEqual(fake.all);
    expect(rows).toEqual([200, 400, 450]);
    expect(whole.groupBy).toBe("shop");
    expect(whole.cells[CREATED]!["1450"]).toEqual({ created_count: 1450, created_total: 1450.125 });
    expect(Object.keys(whole.cells[CREATED]!)).toHaveLength(450);
  });

  it("asks the server's most a page takes — 200", () => {
    expect(EXPORT_PAGE_SIZE).toBe(200);
  });

  it("asks the headline with the first page only, and keeps it", async () => {
    const fake = ranked(450);

    const whole = await readWholeReport(REQUEST, 12n, { read: fake.read });

    expect(fake.asked.map((a) => a.headline)).toEqual([true, false, false]);
    expect(whole.summary).toEqual({ [CREATED]: { created_count: 1, created_total: 2 } });
  });

  it("stops at the page that says none follows, even when more could be read", async () => {
    const fake = ranked(400);

    const whole = await readWholeReport(REQUEST, 12n, { read: fake.read, pageSize: 100 });

    expect(fake.asked.map((a) => a.page)).toEqual([1, 2, 3, 4]);
    expect(whole.keys).toHaveLength(400);
  });

  it("stops on a page that brings no row — an empty page, or the same page again", async () => {
    const empty = ranked(450, { emptyFrom: 3 });
    expect((await readWholeReport(REQUEST, 12n, { read: empty.read })).keys).toHaveLength(400);
    expect(empty.asked.map((a) => a.page)).toEqual([1, 2, 3]);

    const repeating = ranked(450, { repeatFrom: 2 });
    expect((await readWholeReport(REQUEST, 12n, { read: repeating.read })).keys).toHaveLength(200);
    expect(repeating.asked.map((a) => a.page)).toEqual([1, 2]);
  });

  it("writes a row read twice once — where it was first read", async () => {
    const fake = ranked(10);
    const shifting: PageReader = async (req, teamId, onKeys, opts) => {
      const res = await fake.read(req, teamId, onKeys, opts);
      // The second page starts with the first page's last row — it slipped down while the export read.
      return req.page === 2 ? { ...res, keys: ["1005", ...res.keys] } : res;
    };

    const whole = await readWholeReport(REQUEST, 12n, { read: shifting, pageSize: 5 });

    expect(whole.keys).toEqual(fake.all);
  });

  it("names each page's new rows before reading on", async () => {
    const fake = ranked(450);
    const named: string[][] = [];

    await readWholeReport(REQUEST, 12n, {
      read: fake.read,
      onPage: async (keys) => {
        named.push(keys);
        expect(fake.asked).toHaveLength(named.length);
      },
    });

    expect(named.map((k) => k.length)).toEqual([200, 200, 50]);
  });

  it("fails as the read fails — no report", async () => {
    const fake = ranked(450, { failOnPage: 2 });

    await expect(readWholeReport(REQUEST, 12n, { read: fake.read })).rejects.toThrow("permission denied");
    expect(fake.asked.map((a) => a.page)).toEqual([1, 2]);
  });

  it("stops when cancelled — before the next page, and on an answer already on its way", async () => {
    const fake = ranked(450);
    const cancel = new AbortController();

    const between = readWholeReport(REQUEST, 12n, {
      read: fake.read,
      signal: cancel.signal,
      onRows: (rows) => rows >= 200 && cancel.abort(),
    });
    const err = await between.catch((e: unknown) => e);
    expect(isAbort(err)).toBe(true);
    expect(fake.asked.map((a) => a.page)).toEqual([1]);

    // Cancelled while a page's answer was on its way: that page is dropped — not named, not counted.
    const late = new AbortController();
    const slow = ranked(450);
    const midway: PageReader = async (...args) => {
      const res = await slow.read(...args);
      late.abort();
      return res;
    };
    const named: string[][] = [];
    const counted: number[] = [];
    const err2 = await readWholeReport(REQUEST, 12n, {
      read: midway,
      signal: late.signal,
      onPage: async (keys) => void named.push(keys),
      onRows: (rows) => void counted.push(rows),
    }).catch((e: unknown) => e);
    expect(isAbort(err2)).toBe(true);
    expect(slow.asked).toHaveLength(1);
    expect(named).toEqual([]);
    expect(counted).toEqual([]);

    // Cancelled while a page's rows were being named: not counted, nothing read on.
    const naming = new AbortController();
    const third = ranked(450);
    const counted3: number[] = [];
    const err3 = await readWholeReport(REQUEST, 12n, {
      read: third.read,
      signal: naming.signal,
      onPage: async () => naming.abort(),
      onRows: (rows) => void counted3.push(rows),
    }).catch((e: unknown) => e);
    expect(isAbort(err3)).toBe(true);
    expect(third.asked).toHaveLength(1);
    expect(counted3).toEqual([]);
  });

  it("reads nothing when cancelled before it starts", async () => {
    const fake = ranked(450);
    const cancel = new AbortController();
    cancel.abort();

    const err = await readWholeReport(REQUEST, 12n, { read: fake.read, signal: cancel.signal }).catch((e: unknown) => e);
    expect(isAbort(err)).toBe(true);
    expect(fake.asked).toHaveLength(0);
  });

  it("tells a cancel from a failed read", () => {
    expect(isAbort(new DOMException("x", "AbortError"))).toBe(true);
    expect(isAbort(new Error("x"))).toBe(false);
  });
});
