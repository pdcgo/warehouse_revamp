import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { rpcError } from "../../api/clients";
import { toaster } from "../../components/feedback/Toaster";
import { type MetricDef, type TableGroup, metricById } from "../../features/analytic/catalogue";
import { isAbort, readWholeReport } from "../../features/analytic/export";
import { EMPTY_REPORT, type ReportFilters, type ReportSort, answeredFields } from "../../features/analytic/provider";
import { xlsxFile } from "../../lib/xlsxFile";
import { exportFilename, reportSheet } from "./exportSheet";
import { fetchKeyNames } from "./format";

export interface ReportExportArgs {
  groupBy: TableGroup;
  metricIds: string[];
  /** The filters as the table sends them — `from`/`to` the window's Jakarta days, also the file's name. */
  filters: ReportFilters;
  sort: ReportSort;
  teamId: bigint;
  /** A warehouse is given no seller money (a-warehouse-sees-no-seller-money) — neither are its file's columns. */
  readerIsWarehouse: boolean;
}

/** While a file is made: the rows read so far, then the writing. */
export interface ReportExportProgress {
  rows: number;
  writing: boolean;
}

// THE ANALYTIC REPORT'S EKSPOR (the-analytic-report-downloads-as-excel) — the report read page after page with the
// table's own reads (features/analytic/export.ts), each page's rows named as the table names them, then ONE .xlsx made
// here in the browser and downloaded. `progress` is null while nothing runs; the page shows the rows read so far and a
// cancel. A failed read (or a name lookup) stops it with the app's error toast and no file; a cancel stops it quietly,
// also with no file. Leaving the page cancels it.
export function useReportExport() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState<ReportExportProgress | null>(null);
  const running = useRef<AbortController | null>(null);

  useEffect(() => () => running.current?.abort(), []);

  const start = useCallback(
    async (args: ReportExportArgs) => {
      // One at a time: the action is off (loading) while a file is made, so a second press never reaches here.
      const abort = new AbortController();
      running.current = abort;
      setProgress({ rows: 0, writing: false });

      try {
        const names = new Map<string, string>();
        const whole = await readWholeReport(
          { groupBy: args.groupBy, metricIds: args.metricIds, filters: args.filters, sort: args.sort },
          args.teamId,
          {
            signal: abort.signal,
            onRows: (rows) => setProgress({ rows, writing: false }),
            onPage: async (keys) => {
              for (const [id, name] of await fetchKeyNames(queryClient, args.groupBy, keys, args.teamId)) names.set(id, name);
            },
          },
        );
        setProgress({ rows: whole.keys.length, writing: true });

        const defs = args.metricIds.map(metricById).filter((d): d is MetricDef => d !== undefined);
        const shown = answeredFields(defs, { ...EMPTY_REPORT, summary: whole.summary }, args.readerIsWarehouse);
        const blob = await xlsxFile.write(reportSheet(whole, shown, t, i18n.language, names));
        // Cancelled while the file was written: still no file.
        if (abort.signal.aborted) return;

        xlsxFile.save(blob, exportFilename(t, whole, args.filters.from, args.filters.to));
        toaster.create({ type: "success", title: t("common.export.ready") });
      } catch (err) {
        if (!isAbort(err)) {
          toaster.create({ type: "error", title: t("common.export.failed"), description: rpcError(err) });
        }
      } finally {
        // A cancel has already let go — and a new export may have started since.
        if (running.current === abort) {
          running.current = null;
          setProgress(null);
        }
      }
    },
    [queryClient, t, i18n.language],
  );

  /** Stop reading now — the screen is back at once; an answer still on its way is dropped. */
  const cancel = useCallback(() => {
    running.current?.abort();
    running.current = null;
    setProgress(null);
  }, []);

  return { start, cancel, progress, running: progress !== null };
}
