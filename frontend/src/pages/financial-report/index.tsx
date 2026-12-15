import { rpcError } from "../../api/clients";
import { useTeam } from "../../features/team/TeamContext";
import { jakartaToday } from "../../lib/jakartaDay";
import { thisMonth as thisMonthInJakarta } from "../../lib/period";
import { FinancialReportView } from "./FinancialReportView";
import { useReportAddress } from "./period";
import { useFinancialStatement } from "./queries";

// FinancialReportPage — LAPORAN KEUANGAN, mounted at /financial-report (backlog #451; the-financial-report-is-laba-rugi-
// and-neraca, the-financial-report-prototype-is-accepted): the team's Laba Rugi and Neraca, read live by #450's
// financial_report_service, drawn by the accepted view. The first line of the menu's Keuangan section, for the Biaya
// audience (nav.ts `readsFinancialReport`).
//
// The page owns the ADDRESS (the tab and the period, useReportAddress) and the READ — only the open tab's statement
// (queries.ts). Under the ROOT team it sits in the money family's scope (router.tsx, ROOT_MONEY_SCOPE): the root team's
// own statement by default, a picked selling team's or warehouse's after a pick — `current` is then the picked team.
// Its periods are Harian · Bulanan · Tahunan (harian-is-a-period-beside-bulanan-and-tahunan, #456): today, in Jakarta,
// is the last day there is and the one marked *berjalan*.
export function FinancialReportPage() {
  const { current } = useTeam();
  const thisMonth = thisMonthInJakarta();
  const today = jakartaToday();
  const address = useReportAddress(thisMonth, today);
  const teamId = current?.teamId;

  const labaRugi = useFinancialStatement({ teamId, kind: "labaRugi", period: address.period, enabled: address.tab === "laba-rugi" });
  const neraca = useFinancialStatement({ teamId, kind: "neraca", period: address.period, enabled: address.tab === "neraca" });
  const read = address.tab === "neraca" ? neraca : labaRugi;

  return (
    <FinancialReportView
      team={{ name: current?.teamName ?? "", teamType: current?.teamType }}
      address={address}
      thisMonth={thisMonth}
      statement={read.data}
      loading={read.isPending && !read.isError}
      refreshing={read.isFetching && !read.isPending}
      error={read.isError ? rpcError(read.error) : undefined}
      today={today}
    />
  );
}
