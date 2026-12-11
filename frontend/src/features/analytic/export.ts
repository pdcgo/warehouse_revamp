// THE WHOLE REPORT, READ PAGE AFTER PAGE (the-analytic-report-downloads-as-excel) — what the Analytic report's Ekspor
// writes into its file. The owner: *"creating file is not came from backend, its generating from frontend, and frontend
// iterate over page until all data exported"*. So the frontend asks the report exactly as the table does — the provider's
// two steps (loadReport), the same group, metrics, filters and sort — a page at a time, until no page follows; no server
// export, no RPC of its own. The file is then written in the browser (lib/xlsxFile.ts).
//
//   page 1      the headline too — the fields it answers are the file's columns (answeredFields: a warehouse is given
//               no seller money, so that column is not in its file either)
//   page 2 …    the rows only — the same filters' headline again would add nothing
//   the end     the page that says no other follows — or one that brings no row not already read
//
// Plain TypeScript, no React, as the provider is: the page's hook (pages/analytic/useReportExport.ts) gives it the
// progress callback and the cancel.

import { type MetricBody, type ReportKey, type ReportRequest, type ReportResult, loadReport } from "./provider";
import type { TableGroup } from "./catalogue";

/** The rows a page reads — the most a MetricSearch page and a MetricData key list take (analytic.proto: `lte: 200`). */
export const EXPORT_PAGE_SIZE = 200;

/** Every row of the report, in the order its pages came — the screen's sort. */
export interface WholeReport {
  groupBy: TableGroup;
  keys: ReportKey[];
  /** metricId → key → body, as a page's `cells`. */
  cells: Record<string, Record<ReportKey, MetricBody>>;
  /** The headline, read with the first page — what decides which fields are the reader's (answeredFields). */
  summary: Record<string, MetricBody>;
}

/** What reads one page — loadReport; a test hands in its own. */
export type PageReader = (
  req: ReportRequest,
  teamId: bigint,
  onKeys: undefined,
  opts: { headline: boolean },
) => Promise<ReportResult>;

export interface ReadOptions {
  /** Cancel — checked before each page and after each answer; a cancelled read throws an AbortError and keeps nothing. */
  signal?: AbortSignal;
  /** The rows read so far, after each page. */
  onRows?: (rows: number) => void;
  /** Each page's NEW keys, once read — the page's hook names them here, a page at a time. */
  onPage?: (keys: ReportKey[]) => Promise<void>;
  pageSize?: number;
  read?: PageReader;
}

/** An AbortError, as `fetch` throws one — the hook tells a cancel from a failed read by its name. */
function aborted(): DOMException {
  return new DOMException("The export was cancelled", "AbortError");
}

export function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

/**
 * Read every page of the report `req` describes — its group, metrics, filters and sort; the page and its size are the
 * export's own. Throws what a page's read throws: a failed read is a failed export, never a file with rows missing.
 */
export async function readWholeReport(
  req: Omit<ReportRequest, "page" | "pageSize">,
  teamId: bigint,
  opts: ReadOptions = {},
): Promise<WholeReport> {
  const pageSize = opts.pageSize ?? EXPORT_PAGE_SIZE;
  const read: PageReader = opts.read ?? loadReport;

  const keys: ReportKey[] = [];
  const seen = new Set<ReportKey>();
  const cells: WholeReport["cells"] = {};
  let summary: WholeReport["summary"] = {};

  for (let page = 1; ; page++) {
    if (opts.signal?.aborted) throw aborted();

    const res = await read({ ...req, page, pageSize }, teamId, undefined, { headline: page === 1 });
    if (opts.signal?.aborted) throw aborted();

    if (page === 1) summary = res.summary;

    // A ROW READ TWICE IS WRITTEN ONCE — while the export reads, the figures can move a row across a page's edge (an
    // order lands, a shop climbs the ranking); the file keeps where it was first read.
    const fresh = res.keys.filter((key) => !seen.has(key));
    for (const key of fresh) {
      seen.add(key);
      keys.push(key);
    }

    for (const [metricId, byKey] of Object.entries(res.cells)) {
      const into = (cells[metricId] ??= {});
      for (const key of fresh) if (byKey[key] !== undefined) into[key] = byKey[key];
    }

    await opts.onPage?.(fresh);
    if (opts.signal?.aborted) throw aborted();
    opts.onRows?.(keys.length);

    // THE END: no page follows — or this one brought no row not already read (an empty page, or a server answering the
    // same page again), so asking on could never end.
    if (!res.hasNext || fresh.length === 0) break;
  }

  return { groupBy: req.groupBy, keys, cells, summary };
}
