import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";
import { Badge, Button, Flex, HStack, Heading, Icon, Link, Stack, Tabs, Text } from "@chakra-ui/react";
import { Download, FileChartColumn } from "lucide-react";

import { CompactActions } from "../../components/chrome/CompactActions";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { useScopedPath, useTeamPick } from "../../features/team/RootTeamScope";
import { useTeam } from "../../features/team/TeamContext";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useIsMobile } from "../../layouts/shell";
import { PeriodPicker } from "./components/PeriodPicker";
import { type LineLink, StatementTable } from "./components/StatementTable";
import { downloadStatement, statementSheet } from "./export";
import {
  REPORT_TABS,
  ROWS_PAGE_NAME,
  type ReportAddress,
  type ReportTab,
  type RowsPage,
  periodEndLabel,
  periodLabel,
  previousPeriod,
  rowsPageHref,
} from "./period";
import type { StatementAnswer } from "./queries";
import { type StatementKind, type StatementRow, statementFootnotes, statementRows } from "./statement";

// LAPORAN KEUANGAN (the-financial-report-is-laba-rugi-and-neraca; drawn in #449 and accepted as drawn,
// the-financial-report-prototype-is-accepted): a team's Laba Rugi and Neraca under SAK EMKM's headings, each line read
// from the service that owns it — no central book. A VIEW: the page (./index.tsx) owns the address and the read, and
// hands this the open tab's statement; the stories hand it the same through Storybook's stub of the read.
//
//   Laporan Keuangan [Toko Melati]                                   [⤓ Unduh]
//   Laba rugi dan neraca tim — …
//   Arus kas → Laporan Akun
//   Laba Rugi | Neraca
//   [Harian | Bulanan | Tahunan] [📅 Desember 2026]          Harian: [📅 15 Des 2026 (berjalan)]
//   Pos                                   Desember 2026   November 2026
//   PENDAPATAN …

const KIND_OF: Record<ReportTab, StatementKind> = { "laba-rugi": "labaRugi", neraca: "neraca" };

/** The pages that hold a POSITION — today's, whatever period is on screen. */
const POSITION_PAGES: RowsPage[] = ["liability", "products", "accounts", "settlementAwaiting"];
const EXPENSE_PAGES: RowsPage[] = ["expenses", "expensesAds", "expensesPayroll", "expensesOperational", "expensesOther", "expensesStockLoss"];

/**
 * The pages of the root team's money family (RootTeamScope's ROOT_MONEY_SCOPE: Akun, Laporan Akun, Biaya, this page) —
 * the only ones a line links to when the statement is read through the root team (⚠ my spec, #451): any other page
 * would read the root team itself, not the team on the statement.
 */
const ROOT_MONEY_PAGES: RowsPage[] = [...EXPENSE_PAGES, "accountReport", "accounts", "labaRugi"];

export interface FinancialReportViewProps {
  /** The team the statements are of — its name on the badge; its type draws the rows until the read names it. */
  team: { name: string; teamType: TeamType | undefined };
  /** The tab and the period, as the address holds them (useReportAddress). */
  address: ReportAddress;
  /** The month the page offers last — this month, in Jakarta. */
  thisMonth: string;
  /** The open tab's statement — undefined until its first read answers. */
  statement: StatementAnswer | undefined;
  /** The first read has not answered yet: the statement's shape, never an empty one. */
  loading: boolean;
  /** A newer answer is on its way while the last one stays on screen (the RefreshOverlay). */
  refreshing: boolean;
  /** The read failed — the reason, in a person's words (rpcError). */
  error?: string;
  /**
   * Today, in Jakarta (`yyyy-mm-dd`) — the last day Harian offers, and the day still running: its column reads
   * *· berjalan* (harian-is-a-period-beside-bulanan-and-tahunan, *As drawn* 6).
   */
  today: string;
}

export function FinancialReportView({ team, address, thisMonth, statement, loading, refreshing, error, today }: FinancialReportViewProps) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const { current: reader } = useTeam();
  // Through the root team — its own statement, or a team it picked (RootTeamScope, ROOT_MONEY_SCOPE) — every link goes
  // through the pick, and only to the family's pages.
  const scoped = useScopedPath();
  const pick = useTeamPick();
  const throughRoot = pick !== 0n || reader?.teamType === TeamType.ROOT;
  const [exporting, setExporting] = useState(false);

  const { tab, setTab, period, pick: pickPeriod } = address;
  const before = previousPeriod(period);
  const kind = KIND_OF[tab];
  // The rows the read drew its figures for — the answer's team type (the root team's own; a picked team's).
  const rows = statementRows(statement?.teamType ?? team.teamType, kind);
  const current = statement?.current ?? null;
  const previous = statement?.previous ?? null;
  const empty = !loading && statement !== undefined && current === null;
  // A day still running — today — says so on its column (*As drawn* 6): its figures are the day so far.
  const running = period.grain === "day" && period.key === today ? ` · ${t("financialReport.period.running")}` : "";
  const labels: [string, string] =
    kind === "neraca"
      ? [periodEndLabel(period) + running, periodEndLabel(before)]
      : [periodLabel(period) + running, periodLabel(before)];

  // A LINE'S ROWS (a-line-opens-its-rows) — the page, and the period it opens on where that page reads one.
  const linkOf = (row: Extract<StatementRow, { kind: "line" }>): LineLink | undefined => {
    if (!row.link) return undefined;
    if (throughRoot && !ROOT_MONEY_PAGES.includes(row.link)) return undefined;
    const page = t(ROWS_PAGE_NAME[row.link]);
    const href = scoped(rowsPageHref(row.link, period));
    if (POSITION_PAGES.includes(row.link)) return { href, hint: t("financialReport.opensNow", { page }) };
    // A year opens Biaya on its December (#451's `?month=` link); a day, on the same day (its `?range=`, since #460).
    const opensOn = period.grain === "year" && EXPENSE_PAGES.includes(row.link) ? { grain: "month" as const, key: `${period.key}-12` } : period;

    return { href, hint: t("financialReport.opens", { page, period: periodLabel(opensOn) }) };
  };

  const tabLabel = t(kind === "neraca" ? "financialReport.tabs.neraca" : "financialReport.tabs.labaRugi");
  const canExport = !loading && current !== null;
  const runExport = () => {
    if (!current) return;
    setExporting(true);
    const sheet = statementSheet(t, `${tabLabel} ${period.key}`, rows, labels, current, previous);
    void downloadStatement(sheet, `laporan-keuangan-${tab}-${period.key}.xlsx`).finally(() => setExporting(false));
  };

  return (
    <Stack gap="section" animationStyle="enter" data-testid="financial-report-page">
      {/* THE HEADER — the account report's: the title with the team's badge, one line under it; Unduh on its right. */}
      <Flex gap="3" align="start" justify="space-between" wrap={isMobile ? "nowrap" : "wrap"}>
        <Stack gap="1" flex="1" minW="0">
          <HStack gap="2" wrap="wrap">
            <Heading size="md" data-testid="financial-report-title">
              {t("financialReport.title")}
            </Heading>
            <Badge colorPalette="brand" data-testid="financial-report-team">
              {team.name}
            </Badge>
          </HStack>
          <Text fontSize="sm" color="fg.muted" data-testid="financial-report-subtitle">
            {t("financialReport.subtitle")}
          </Text>
          {/* LAPORAN AKUN STAYS THE CASH-FLOW VIEW — the decision links it rather than drawing an Arus Kas here. */}
          <Link asChild fontSize="sm" alignSelf="start" variant="underline" color="brand.fg">
            <RouterLink to={scoped("/financial-accounts/report")} data-testid="financial-report-cash-flow">
              {t("financialReport.cashFlow")}
            </RouterLink>
          </Link>
        </Stack>
        {isMobile ? (
          <CompactActions
            menuLabel={t("common.actions")}
            actions={[
              {
                id: "export",
                label: t("financialReport.export"),
                icon: Download,
                testId: "financial-report-export",
                disabled: !canExport || exporting,
                onClick: runExport,
              },
            ]}
          />
        ) : (
          <Button
            variant="outline"
            colorPalette="gray"
            disabled={!canExport}
            loading={exporting}
            onClick={runExport}
            data-testid="financial-report-export"
          >
            <Icon as={Download} boxSize="4" />
            {t("financialReport.export")}
          </Button>
        )}
      </Flex>

      <Tabs.Root value={tab} onValueChange={(e) => setTab(e.value as ReportTab)} lazyMount unmountOnExit data-testid="financial-report-tabs">
        <Stack gap="section">
          <Tabs.List>
            <Tabs.Trigger value="laba-rugi" data-testid="financial-report-tab-laba-rugi">
              {t("financialReport.tabs.labaRugi")}
            </Tabs.Trigger>
            <Tabs.Trigger value="neraca" data-testid="financial-report-tab-neraca">
              {t("financialReport.tabs.neraca")}
            </Tabs.Trigger>
            <Tabs.Indicator />
          </Tabs.List>

          <PeriodPicker period={period} thisMonth={thisMonth} today={today} onChange={pickPeriod} />

          {error && (
            <Text fontSize="sm" color="fg.error" data-testid="financial-report-error">
              {error}
            </Text>
          )}

          {REPORT_TABS.map((value) => (
            <Tabs.Content key={value} value={value} p="0" animationStyle="swap">
              {loading ? (
                // The statement's shape on the first load, never an empty statement before anything was read.
                <ListSkeleton rows={10} testId="financial-report-loading" />
              ) : empty ? (
                <EmptyHint
                  icon={FileChartColumn}
                  title={t("financialReport.empty.title")}
                  description={t("financialReport.empty.description")}
                  testId="financial-report-empty"
                />
              ) : current !== null ? (
                <RefreshOverlay busy={refreshing}>
                  <StatementTable
                    rows={rows}
                    current={current}
                    previous={previous}
                    currentLabel={labels[0]}
                    previousLabel={labels[1]}
                    linkOf={linkOf}
                    footnotes={statementFootnotes(statement?.teamType ?? team.teamType, kind)}
                    testId={`statement-${value}`}
                  />
                </RefreshOverlay>
              ) : null}
            </Tabs.Content>
          ))}
        </Stack>
      </Tabs.Root>
    </Stack>
  );
}
