import { useQuery } from "@tanstack/react-query";

import { financialReportClient } from "../../api/clients";
import { key, listQuery } from "../../api/queryClient";
import { GroupType } from "../../gen/warehouse/analytic_base/v1/analytic_pb";
import type { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { type ReportPeriod, periodRange } from "./period";
import { type StatementKind, type Totals, totalsOf } from "./statement";

// LAPORAN KEUANGAN's READ (#450, financial_report_service): one statement of one period, beside the period before —
// FinancialReportIncomeStatement for the Laba Rugi, FinancialReportBalanceSheet for the Neraca. The page asks only the
// OPEN tab's statement: the Neraca is the heavy read (a busy selling team's, seconds — FinancialReportBalanceSheet.md),
// and a person on the Laba Rugi never waits for it.

/** One statement as the page draws it. */
export interface StatementAnswer {
  /** The team's type as the read picked its rows — the page draws the same rows (statement.ts `statementRows`). */
  teamType: TeamType;
  /** Every row's figure, totals included, as the server sent them; null for a period the team had recorded nothing by. */
  current: Totals | null;
  previous: Totals | null;
}

interface StatementArgs {
  teamId: bigint | undefined;
  kind: StatementKind;
  period: ReportPeriod;
  /** Only the open tab's statement is read. */
  enabled: boolean;
}

/**
 * The open tab's statement. Always fresh (staleTime 0): read again on every mount, tab and period. A new period REFINES
 * the same question, so the figures on screen stay while the next answer loads (`listQuery`), under the page's
 * RefreshOverlay. Each statement is its own hook — a Laba Rugi is never kept as a Neraca's placeholder.
 */
export function useFinancialStatement({ teamId, kind, period, enabled }: StatementArgs) {
  const { from } = periodRange(period);
  // Harian · Bulanan · Tahunan → #450's read's DAILY (#455) · MONTHLY · YEARLY.
  const groupBy = period.grain === "year" ? GroupType.YEARLY : period.grain === "day" ? GroupType.DAILY : GroupType.MONTHLY;

  return useQuery({
    queryKey: key.financialReport(teamId, { kind, grain: period.grain, from }),
    enabled: enabled && teamId !== undefined,
    ...listQuery,
    queryFn: async (): Promise<StatementAnswer> => {
      const request = { teamId: teamId!, groupBy, from };
      const res =
        kind === "labaRugi"
          ? await financialReportClient.financialReportIncomeStatement(request)
          : await financialReportClient.financialReportBalanceSheet(request);

      return { teamType: res.teamType, current: totalsOf(res.current), previous: totalsOf(res.previous) };
    },
  });
}
