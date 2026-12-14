import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";
import { Badge, Button, Flex, HStack, Heading, Icon, Link, Stack, Tabs, Text } from "@chakra-ui/react";
import { Download } from "lucide-react";

import { rpcError } from "../../api/clients";
import { FilterBar, FilterField } from "../../components/chrome/FilterBar";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import type { SortState } from "../../components/chrome/SortableHeader";
import { DateRangePicker, type DateRange, LAST_MONTH } from "../../components/datetime/DateRangePicker";
import { PERIOD_GRAINS, PeriodGrainPicker } from "../../components/datetime/PeriodGrainPicker";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import {
  type AccountReportGroupRow,
  useAccountReportGroups,
  useAccountReportSeries,
  useAccountReportSummary,
} from "../../features/financialAccount/analytics";
import { useFinancialAccounts } from "../../features/financialAccount/queries";
import { useAccountReportExport } from "../../features/financialAccount/exports";
import { PROVIDER_KEY, accountName } from "../../features/financialAccount/vocab";
import { useShopOptions } from "../../features/shops/queries";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useScopedPath } from "../../features/team/RootTeamScope";
import { FinancialAccountStatus } from "../../gen/warehouse/financial_account/v1/financial_account_pb";
import { jakartaWindowOf } from "../../lib/jakartaDay";
import { MAX_PERIOD_DAYS, type PeriodGrain, spanDays } from "../../lib/period";
import { dateRangeCodec, idCodec, oneOfCodec, sortCodec, useUrlState } from "../../lib/urlState";
import { AccountFilter } from "./components/AccountFilter";
import { Breakdown } from "./components/Breakdown";
import { SeriesTable } from "./components/SeriesTable";
import { ChangeDetailDialog } from "./components/ChangeDetailDialog";
import { type Mover, MoversDialog } from "./components/MoversDialog";
import { ReportSummary } from "./components/ReportSummary";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { useIsMobile } from "../../layouts/shell";
import { CompactActions } from "../../components/chrome/CompactActions";

const PAGE_SIZE_OPTIONS = [10, 20, 50];
const DEFAULT_RANGE: DateRange = LAST_MONTH;
const DEFAULT_SERIES_SORT: SortState<"period"> = { by: "period", dir: "desc" };
const SERIES_SORT_CODEC = sortCodec(["period"] as const);
const GRAIN_CODEC = oneOfCodec(PERIOD_GRAINS);

const isDefaultRange = (range: DateRange) => range.kind === "relative" && range.months === 1;

/** The page's two views — the periods, and the breakdown by account, provider and type. */
type ReportView = "period" | "breakdown";

// FinancialAccountReportPage — the team's money over a window, as five cards and one table of periods (owner,
// `the-report-is-five-cards-and-one-table`), and — as a second view, picked over the filters — the old ranking back as
// three tables on one page: Per Akun, Per Penyedia, Per Jenis (`the-report-is-two-views-periode-and-rincian`). The
// owner's six metrics (context.md lines 126–131) are all on it: daily, monthly and yearly as the table's grain; by
// change type behind the net change card and in Per Jenis, by account and by provider in their own cards and tables. Delivered the settlement way (analytics-are-delivered-the-settlement-way), read from one row per
// account per day (the-daily-row-is-one-account-one-day).
//
// Mounted at /financial-accounts/report, reached from the accounts page.
//
// Unlike settlement's report, nothing here lags: the daily row is written in the log row's own transaction
// (the-daily-row-is-written-with-the-log-row), so this page and the accounts page always agree. A row counts on the
// day the money MOVED, in Jakarta time (a-row-counts-on-the-day-the-money-moved) — a transfer typed today for
// yesterday lands in yesterday's row.
export function FinancialAccountReportPage() {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const { current } = useTeam();
  // The root team's pick rides the way back and each account's link (#177) — nothing elsewhere.
  const scoped = useScopedPath();

  // Periode or Rincian is a VIEW, not a filter — it stays on screen only.
  const [view, setView] = useState<ReportView>("period");
  // THE FILTERS AND THE PERIODS' ORDER LIVE IN THE URL (a-lists-filters-live-in-the-url) — a refresh opens the same report.
  const [grain, setGrain] = useUrlState<PeriodGrain>("grain", "day", GRAIN_CODEC);
  const [range, setRange] = useUrlState<DateRange>("range", DEFAULT_RANGE, dateRangeCodec);
  const [accountId, setAccountId] = useUrlState("account", 0n, idCodec);
  const [seriesSort, setSeriesSort] = useUrlState<SortState<"period">>("sort", DEFAULT_SERIES_SORT, SERIES_SORT_CODEC);
  const [seriesPage, setSeriesPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [detailOpen, setDetailOpen] = useState(false);
  const [moversOpen, setMoversOpen] = useState<"account" | "provider" | null>(null);

  const teamId = current?.teamId;
  // The report's days are JAKARTA days (the-system-runs-on-jakarta-time, backlog #37) — never the viewer's midnight.
  const { from, to } = jakartaWindowOf(range);
  // A YEAR AT MOST (a-metric-reads-at-most-a-year) — the Finance metrics refuse a longer range, so it is not sent.
  const span = from !== "" && to !== "" ? spanDays(from, to) : 0;
  const tooLong = span > MAX_PERIOD_DAYS;
  const valid = from !== "" && to !== "" && from <= to && !tooLong;

  // Every account the report can name — archived and Lainnya included, their past still happened.
  const accounts = useFinancialAccounts({ teamId, q: "", includeArchived: true, page: 1, pageSize: 200 });
  const shops = useShopOptions({ teamId: teamId ?? 0n });
  const nameOf = (shopId: bigint) => shops.data?.find((s) => s.id === shopId)?.name;
  // An unknown account is shown by its shop's name (the-unknown-account-reads-lainnya).
  const shownAccounts = (accounts.data?.accounts ?? []).map((a) => ({ ...a, name: accountName(a, nameOf) }));

  const summary = useAccountReportSummary({ teamId, from, to, valid, accountId });
  const series = useAccountReportSeries({
    teamId,
    from,
    to,
    valid,
    grain,
    accountId,
    page: seriesPage,
    pageSize,
    dir: seriesSort.dir,
  });

  // WHAT MOVED IT — the whole ranking in one page (an account list is small; there are six providers), asked only while
  // no account is picked: the contract's ranking is always the team's, and one account has nothing to rank.
  const ranking = {
    teamId,
    from,
    to,
    valid: valid && accountId === 0n,
    page: 1,
    pageSize: 200,
    sort: { by: "change", dir: "desc" },
  } as const;
  const byAccount = useAccountReportGroups({ ...ranking, groupBy: "account" });
  const byProvider = useAccountReportGroups({ ...ranking, groupBy: "provider" });

  // THE VIEW AS A FILE (a-report-export-is-the-whole-view-as-a-file): Periode — every period at the grain on screen, the
  // quiet ones included, in the heading's order; Rincian — one sheet per breakdown, every row. The window and the account
  // as filtered. It stores a file, so a monitored team's reader has no Export (the-admin-team-monitors-read-only).
  const writable = canWrite(current);
  const exporter = useAccountReportExport(teamId);
  const runExport = () => void exporter.start({ view, from, to, accountId, grain, dir: seriesSort.dir });

  const accountOf = (id: bigint) => shownAccounts.find((a) => a.id === id);
  const toMover = (row: AccountReportGroupRow): Mover => {
    const base = {
      id: `${row.key.case}-${String(row.key.value)}`,
      open: row.metric.openBalance,
      change: row.metric.change,
      close: row.metric.closeBalance,
    };
    if (row.key.case === "accountId") {
      const account = accountOf(row.key.value);

      return {
        ...base,
        name: account?.name ?? `#${row.key.value}`,
        provider: account?.provider,
        archived: account?.status === FinancialAccountStatus.ARCHIVED,
        to: scoped(`/financial-accounts/${row.key.value}`),
      };
    }
    if (row.key.case === "provider")
      return { ...base, name: t(PROVIDER_KEY[row.key.value] ?? ""), provider: row.key.value };

    return { ...base, name: "" };
  };
  const movers =
    accountId > 0n
      ? undefined
      : { account: byAccount.data?.rows.map(toMover), provider: byProvider.data?.rows.map(toMover) };

  if (!current) {
    return <Text color="fg.muted">{t("financialAccounts.selectTeam")}</Text>;
  }

  const error = [summary, series, byAccount, byProvider].find((query) => query.isError)?.error;

  // A narrowed account, a moved window, a coarser grain — each is a filter Clear puts back.
  // The grain only counts where it is on screen — the Periode view's.
  const filtering = [accountId > 0n, !isDefaultRange(range), view === "period" && grain !== "day"].filter(
    Boolean,
  ).length;
  const restart = () => setSeriesPage(1);

  return (
    // The page arrives — a fade and a short rise (`motion-is-small-quick-and-shared`).
    <Stack gap="section" animationStyle="enter" data-testid="account-report-page">
      <Link asChild fontSize="sm" color="fg.muted">
        <RouterLink to={scoped("/financial-accounts")}>← {t("financialAccounts.title")}</RouterLink>
      </Link>

      {/* THE SUBTITLE SITS UNDER THE TITLE — one block (`the-accounts-subtitle-sits-under-the-title`); the page's action
          on the title's row, as on the orders list. */}
      <Flex gap="3" align="start" justify="space-between" wrap={isMobile ? "nowrap" : "wrap"}>
        <Stack gap="1" flex="1" minW="0">
          <HStack gap="2" wrap="wrap">
            <Heading size="md">{t("financialAccounts.report.title")}</Heading>
            <Badge colorPalette="brand">{current.teamName}</Badge>
          </HStack>
          <Text fontSize="sm" color="fg.muted" data-testid="account-report-subtitle">
            {t("financialAccounts.report.subtitle")}
          </Text>
        </Stack>
        {/* EXPORT (owner: *"sama action export"* — the orders list's action; a-report-export-is-the-whole-view-as-a-file) —
            a grey outline, as the orders list's. Pressed, it streams the view on screen and reads its progress until the
            download starts. */}
        {!writable ? null : isMobile ? (
          // A phone's header action is its icon (a-phone-header-action-is-an-icon); the toast says when it downloads.
          <CompactActions
            menuLabel={t("common.actions")}
            actions={[
              {
                id: "export",
                label: t("financialAccounts.report.export"),
                icon: Download,
                testId: "account-report-export",
                disabled: !valid || exporter.running,
                onClick: runExport,
              },
            ]}
          />
        ) : (
          <Button
            variant="outline"
            colorPalette="gray"
            data-testid="account-report-export"
            disabled={!valid}
            loading={exporter.running}
            loadingText={
              exporter.progress
                ? t("common.export.running", { done: exporter.progress.done, total: exporter.progress.total })
                : undefined
            }
            onClick={runExport}
          >
            <Icon as={Download} boxSize="4" />
            {t("financialAccounts.report.export")}
          </Button>
        )}
      </Flex>

      <Tabs.Root
        value={view}
        onValueChange={(e) => setView(e.value as ReportView)}
        // Only the open view is mounted — its tables and its pager, never both.
        lazyMount
        unmountOnExit
        data-testid="account-report-tabs"
      >
        <Stack gap="section">
          {/* WHICH VIEW — over the filters (owner: *"di atas filter ada tab, periode dan rincian"*,
          `the-report-is-two-views-periode-and-rincian`): the view decides which filters there are, so it is picked before
          them, as the supplier statistics' (a-page-picks-its-view-over-its-filters). Line tabs in the main tone. */}
          <Tabs.List data-testid="account-report-views">
            <Tabs.Trigger value="period" data-testid="account-report-view-period">
              {t("financialAccounts.report.views.period")}
            </Tabs.Trigger>
            <Tabs.Trigger value="breakdown" data-testid="account-report-view-breakdown">
              {t("financialAccounts.report.views.breakdown")}
            </Tabs.Trigger>
            {/* The underline slides to the picked view, which fades in where the other was (motion-is-small-quick-and-shared). */}
            <Tabs.Indicator />
          </Tabs.List>

          {/* THE SHARED FILTER STRIP — Clear while anything is narrowed, a bottom sheet on a phone (a-phone-filters-from-a-sheet). */}
          <FilterBar
            active={filtering > 0}
            count={filtering}
            testId="account-report-filters"
            onClear={() => {
              setAccountId(0n);
              setRange(DEFAULT_RANGE);
              setGrain("day");
              restart();
            }}
          >
            <FilterField w="16rem" testId="account-report-account-field">
              <AccountFilter
                accounts={shownAccounts}
                loaded={accounts.isSuccess}
                value={accountId}
                onChange={(next) => {
                  setAccountId(next);
                  restart();
                }}
              />
            </FilterField>
            <FilterField w="auto">
              <DateRangePicker
                value={range}
                onChange={(next) => {
                  setRange(next);
                  restart();
                }}
                testId="account-report-range"
              />
            </FilterField>
            {/* A grain cuts a SERIES — the Rincian view reads the window as one figure per row, so it is Periode's only. */}
            {view === "period" && (
              <FilterField w="auto">
                <PeriodGrainPicker
                  value={grain}
                  onChange={(next) => {
                    setGrain(next);
                    restart();
                  }}
                  testId="account-report-grain"
                />
              </FilterField>
            )}
          </FilterBar>

          {!valid && (
            <Text fontSize="sm" color="fg.error" data-testid="account-report-range-invalid">
              {tooLong ? t("analytic.rangeTooLong", { days: span, max: MAX_PERIOD_DAYS }) : t("financialAccounts.report.rangeInvalid")}
            </Text>
          )}

          {error && (
            <Text fontSize="sm" color="fg.error" data-testid="account-report-error">
              {rpcError(error)}
            </Text>
          )}

          <RefreshOverlay busy={summary.isFetching && !summary.isPending}>
            {/* In Rincian, three plain cards — its tables are the breakdown (the-rincian-view-has-three-plain-cards). */}
            <ReportSummary
              metric={summary.data}
              from={from}
              to={to}
              onDetail={view === "period" ? () => setDetailOpen(true) : undefined}
              movers={view === "period" ? movers : undefined}
              onMovers={setMoversOpen}
            />
          </RefreshOverlay>

          {movers && (
            <MoversDialog
              open={moversOpen !== null}
              onOpenChange={(open) => {
                if (!open) setMoversOpen(null);
              }}
              kind={moversOpen ?? "account"}
              rows={(moversOpen === "provider" ? movers.provider : movers.account) ?? []}
              from={from}
              to={to}
            />
          )}

          <ChangeDetailDialog
            open={detailOpen}
            onOpenChange={setDetailOpen}
            metric={summary.data}
            from={from}
            to={to}
            scope={
              accountId > 0n
                ? (shownAccounts.find((a) => a.id === accountId)?.name ?? "")
                : t("financialAccounts.report.wholeTeam")
            }
          />

          {/* ONE TABLE OF PERIODS — the quiet ones included, newest first, every type a column, Saldo akhir held on the right. */}
          <Tabs.Content value="period" p="0" animationStyle="swap">
            <Stack gap="field">
              {/* The table's shape on the first load, never the empty hint before anything was asked (motion-is-small-quick-and-shared). */}
              {series.isPending && valid ? (
                <ListSkeleton testId="account-report-series-loading" />
              ) : (
                <RefreshOverlay busy={series.isFetching && !series.isPending}>
                  <SeriesTable
                    grain={grain}
                    points={series.data?.points ?? []}
                    sort={seriesSort}
                    onSortChange={(next) => {
                      setSeriesSort(next);
                      restart();
                    }}
                    stickyEdges
                  />
                </RefreshOverlay>
              )}
              {/* THE PAGES GROW AS THEY ARE OPENED, as on the accounts list (`the-accounts-pager-grows-with-the-pages-opened`).
            The contract has a total, so "is there a next" is exact; while the next page loads it is not known yet. */}
              <GrowingPager
                page={seriesPage}
                onPageChange={setSeriesPage}
                hasNext={series.isPlaceholderData ? undefined : seriesPage * pageSize < (series.data?.totalItems ?? 0)}
                resetKey={[from, to, grain, accountId, seriesSort.dir, pageSize].join("|")}
                pageSize={pageSize}
                pageSizeOptions={PAGE_SIZE_OPTIONS}
                onPageSizeChange={(n) => {
                  setPageSize(n);
                  restart();
                }}
                testId="account-report-pager"
              />
            </Stack>
          </Tabs.Content>

          {/* RINCIAN — the old ranking, its three groupings stacked on one page, no switch between them. */}
          <Tabs.Content value="breakdown" p="0" animationStyle="swap">
            {summary.isPending && valid ? (
              <ListSkeleton testId="account-report-breakdown-loading" />
            ) : (
              <RefreshOverlay busy={[summary, byAccount, byProvider].some((q) => q.isFetching && !q.isPending)}>
                <Breakdown
                  byAccount={movers?.account}
                  byProvider={movers?.provider}
                  metric={summary.data}
                  accountPicked={accountId > 0n}
                />
              </RefreshOverlay>
            )}
          </Tabs.Content>
        </Stack>
      </Tabs.Root>
    </Stack>
  );
}
