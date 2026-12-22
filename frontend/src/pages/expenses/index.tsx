import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { Badge, Collapsible, Flex, HStack, Heading, Icon, Button, Spacer, Stack, Table, Text, Box } from "@chakra-ui/react";
import { Ban, Download, SlidersHorizontal } from "lucide-react";

import { rpcError } from "../../api/clients";
import type { ExpenseRecord } from "../../gen/warehouse/expense/v1/expense_pb";
import { ExpenseKind, ExpenseType } from "../../gen/warehouse/expense/v1/expense_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { COST_FILTER_KINDS } from "../../components/pickers/ExpenseKindSelect";
import { FinancialAccountSelect } from "../../components/pickers/FinancialAccountSelect";
import { ShopSelect } from "../../components/pickers/ShopSelect";
import { CompactActions } from "../../components/chrome/CompactActions";
import { FilterBar, FilterField, SettledSearch } from "../../components/chrome/FilterBar";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { StatsToggle } from "../../components/chrome/StatsToggle";
import { DateRangePicker, type DateRange } from "../../components/datetime/DateRangePicker";
import { RowMenu, RowMenuButton, RowMenuDots } from "../../components/chrome/RowMenu";
import type { RowMenuItem } from "../../components/chrome/RowMenu";
import { toaster } from "../../components/feedback/Toaster";
import { formatRupiah, formatSignedRupiah } from "../../lib/money";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useIsMobile } from "../../layouts/shell";
import { formatDayShort } from "../../lib/datetime";
import { jakartaWindowOf } from "../../lib/jakartaDay";
import { monthRange, thisMonth } from "../../lib/period";
import { canMoveExpenses } from "../../lib/roles";
import { type UrlCodec, dateRangeCodec, enumCodec, idCodec, textCodec, useUrlState } from "../../lib/urlState";
import { xlsxFile } from "../../lib/xlsxFile";
import { financialAccountsByIdsQuery } from "../../features/financialAccount/queries";
import { shopsByIdsQuery, useShopsByIds } from "../../features/shops/queries";
import { actorsQuery, useActors } from "../../features/users/queries";
import { ActorName } from "../../components/entity/ActorName";
import { personName } from "../../lib/users";
import { AdjustExpenseDialog } from "./components/AdjustExpenseDialog";
import { ExpenseStrip } from "./components/ExpenseStrip";
import { RecordExpenseDialog } from "./components/RecordExpenseDialog";
import { useExpenseAccountNames } from "./components/accountName";
import { expenseFileSheet } from "./listShape";
import { fetchEveryExpense, useAdjustExpense, useExpenses } from "./queries";
import { EXPENSE_TYPES, fullTypeLabel, recordableTypes, typeDef } from "../../features/expense/expenseTypes";
import {
  ExpenseKindText,
  ExpenseOriginLine,
  ExpenseTypeFilter,
  ExpenseTypeMarks,
  amountTone,
} from "./components/ExpenseTypeParts";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

// An OLD LINK's month — `?month=2026-10` (Laporan Keuangan's *Buka Biaya*); anything else is no month. "" = none.
const MONTH_CODEC: UrlCodec<string> = {
  encode: (v) => v,
  decode: (raw) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(raw) ? raw : undefined),
};
const KIND_CODEC = enumCodec(COST_FILTER_KINDS);
// ONE TYPE of the group (expense-types-sit-under-groups) — `?type=`, beside `?kind=`.
const TYPE_CODEC = enumCodec(EXPENSE_TYPES.map((d) => d.id));

/** A month as the date range's value — the period an old `?month=` link opens, and this month's the page opens on. */
const monthAsRange = (month: string): DateRange => ({ kind: "absolute", ...monthRange(month) });

// ExpensesPage lists the money a team spent that no order caused (#170) — in the LIST SHAPE (the-expenses-list-takes-the-
// list-shape, accepted 2026-12-15): the card strip, the filter bar (search · period · Jenis · Dibayar dari · Toko ·
// Reset) in the address, the table, the growing pager; Ekspor and Catat Biaya in the header. On a phone the strip is
// shut behind 📊 beside Filter, and its figures are not even asked for until it is opened.
export function ExpensesPage() {
  const { current } = useTeam();
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();

  // ── THE FILTERS — every one in the address (a-lists-filters-live-in-the-url) ───────────────────────────────────────
  // THE PERIOD — the order list's date range (owner A), opening on THIS month; `?range=` in the address. AN OLD
  // `?month=` LINK opens that month: it is the period while it is the address's, and writing a range drops it — the
  // address never holds a month and a range that disagree.
  const [month, setMonth] = useUrlState("month", "", MONTH_CODEC);
  const thisMonthRange = monthAsRange(thisMonth());
  const [rangeParam, setRangeParam] = useUrlState<DateRange>("range", thisMonthRange, dateRangeCodec);
  const range = month !== "" ? monthAsRange(month) : rangeParam;
  const setRange = (next: DateRange) => {
    setRangeParam(next);
    setMonth("");
  };
  const [kind, setKind] = useUrlState<ExpenseKind>("kind", ExpenseKind.UNSPECIFIED, KIND_CODEC);
  // The filter's one type — picking one also sets its group, so an old `?kind=` link still opens the whole group.
  const [type, setType] = useUrlState<ExpenseType>("type", ExpenseType.UNSPECIFIED, TYPE_CODEC);
  // The account that paid (Dibayar dari), and words in the note.
  const [accountId, setAccountId] = useUrlState<bigint>("account", 0n, idCodec);
  const [search, setSearch] = useUrlState("q", "", textCodec);
  // One shop — a selling team's (only its Iklan names one).
  const [shopId, setShopId] = useUrlState<bigint>("shop", 0n, idCodec);
  // The page and its size are the page's own state, as on the other lists.
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  // THE PHONE'S 📊 — shut on every visit, page state only (the-statistics-are-shut-and-read-when-opened).
  const [statsOpen, setStatsOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [adjusting, setAdjusting] = useState<ExpenseRecord | null>(null);
  // The row whose Batalkan is being confirmed. The confirm is the PAGE's, not the menu item's: the menu closes on select
  // like every other item, so it is not left open behind the dialog (nor after it, refused or not).
  const [cancelling, setCancelling] = useState<ExpenseRecord | null>(null);

  const teamId = current?.teamId;
  const isSelling = current?.teamType === TeamType.SELLING;
  // A WAREHOUSE's Biaya (a-warehouse-records-its-expenses) and the ROOT team's (the-root-team-manages-its-own-and-every-
  // teams-money, its own money): the same screen — its Record offers Gaji, Operasional and Lainnya only; a warehouse's
  // automatic stock-loss rows list as inventory posts them. Iklan and the capital pair are a selling team's alone.
  // What this team may use — the record dialog's picker, the filter and the strip all read it, so a warehouse's or the
  // root team's Biaya draws no Iklan card and no Modal at Rp 0 (a group or a figure it can never use).
  const teamTypes = recordableTypes(current?.teamType);

  // WHO MAY MOVE A COST — expense.proto's ExpenseCreate/ExpenseAdjust policy, and not a monitor. canWrite first: a
  // monitor's role is the screen role, which alone would offer the Owner's writes. Customer service is in no expense
  // policy at all, so it is offered neither Record nor a row's actions (the server would refuse every one).
  const mayMove = canWrite(current) && canMoveExpenses(current?.role);

  const { from, to } = jakartaWindowOf(range);
  // The search answers as it is typed, a beat behind. Settled by the search box itself (SettledSearch, #501): a word is
  // one read, and a key draws the box alone, never this page.
  const term = search.trim();
  // A stale `?shop=` on a team with no shops narrows nothing.
  const shopFilter = isSelling ? shopId : 0n;
  const filters = { from, to, kind, type, shopId: shopFilter, accountId, search: term };

  // THE CARD STRIP'S FIGURES are asked only while it is drawn: always on a desktop; on a phone only while 📊 is open —
  // the same read, the flag in its key (one call, not a second read).
  const query = useExpenses({ teamId, ...filters, page, pageSize, withTotals: !isMobile || statsOpen });
  const adjustExpense = useAdjustExpense();

  const expenses = query.data?.expenses ?? [];
  const totals = query.data?.totals;
  const totalItems = query.data?.totalItems ?? 0;
  const loading = query.isPending;
  const refreshing = query.isFetching && !query.isPending;
  const error = query.isError ? rpcError(query.error) : "";

  // THE PAYING ACCOUNT, BY NAME (an-expense-must-name-the-account-that-paid) — the accounts' own read, one per page. An
  // expense made before Paid from names none, and says so.
  const accountNames = useExpenseAccountNames(
    teamId,
    expenses.map((e) => e.financeAccountId),
  );
  // The shop a row names — an Ads expense's, or an older row's from before a shop was for ads only. An ads expense for
  // no single shop names none, and reads *Tanpa toko* (an-expense-names-a-shop-only-for-ads, its 🔄 of 2026-11-30).
  const shopNames = useShopsByIds({ shopIds: expenses.map((e) => e.shopId) }).data;
  // WHO RECORDED IT (an-override-shows-a-platform-badge: a record that named nobody gains the name, and the badge on an
  // override — the-override-badge-is-accepted-as-by-root-team: a Recorded by column, a line on phones). One UserByIDs
  // for the page's people.
  const creators = useActors(expenses.map((e) => e.createdBy)).data;
  const creatorOf = (cost: ExpenseRecord) =>
    personName(creators?.get(cost.createdBy.toString()), `#${cost.createdBy}`);

  // `mutateAsync`, not `mutate`, because ConfirmDialog AWAITS its onConfirm to hold the button in its
  // loading state — a fire-and-forget `mutate` would resolve instantly and the dialog would close
  // while the write was still in flight. mutateAsync REJECTS on failure, so the catch is not optional
  // here the way it would be with mutate's onError.
  //
  // BATALKAN is an adjustment of minus what the expense still counts for (every-correction-is-a-signed-adjustment) —
  // the whole of it, so nobody types it. Its net, not its original amount: an expense already corrected down is
  // cancelled by what is left.
  async function cancelCost(cost: ExpenseRecord) {
    if (teamId === undefined) return;

    try {
      await adjustExpense.mutateAsync({
        teamId,
        expenseId: cost.id,
        amount: -cost.netAmount,
        note: t("expenses.cancelNote"),
      });
      toaster.create({ type: "success", title: t("expenses.toast.cancelled") });
    } catch (err) {
      toaster.create({
        type: "error",
        title: t("expenses.toast.cancelFailed"),
        description: rpcError(err),
      });
    }
  }

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("expenses.title")}</Heading>
        <Text color="fg.muted" data-testid="expenses-no-team">
          {t("expenses.selectTeam")}
        </Text>
      </Stack>
    );
  }

  // The row being cancelled AS THE LIST HOLDS IT NOW, as Adjust is handed — after a refusal refetches, a second Batalkan
  // offers the figure the server holds.
  const cancelRow = cancelling ? (expenses.find((e) => e.id === cancelling.id) ?? cancelling) : null;

  // A ROW'S TWO ACTIONS, each with a leading icon — the same items on both drawings: the row's ⋯ (a right-click opens nothing)
  // on a desktop, the block's ⋯ (a bottom sheet) on a phone (backlog #208, a-rows-crucial-actions-sit-at-its-right-the-
  // rest-open-on-right-click: an expense has no status steps, so no button). Batalkan is not offered once the expense
  // counts for nothing: there is nothing left to cancel. An adjustment, an automatic row or a reader who may not move
  // money has none — no menu at all. Both dialogs are the page's own, below — beside the rows.
  function rowItems(cost: ExpenseRecord): RowMenuItem[] {
    if (cost.adjustsExpenseId !== 0n || isAutomatic(cost) || !mayMove) return [];

    const adjust: RowMenuItem = {
      id: "adjust",
      label: t("expenses.adjust"),
      icon: SlidersHorizontal,
      testId: `expense-adjust-${cost.id}`,
      onSelect: () => setAdjusting(cost),
    };
    // Cancelling moves a profit figure, so it confirms first — in the page's dialog, below.
    const cancel: RowMenuItem = {
      id: "cancel",
      label: t("expenses.cancel"),
      icon: Ban,
      danger: true,
      testId: `expense-cancel-${cost.id}`,
      onSelect: () => setCancelling(cost),
    };

    return cost.netAmount > 0n ? [adjust, cancel] : [adjust];
  }

  // The menu's first line names the row — its kind and its day (*Operasional · 3 Des*), as text: the row's own kind cell
  // keeps its test id to itself.
  const rowTitle = (cost: ExpenseRecord) => `${fullTypeLabel(t, cost.kind, typeDef(cost.type))} · ${formatDayShort(cost.occurredAt)}`;

  // What a row's amount reads — an adjustment signed, an expense its typed amount and, only when a correction moved it,
  // what it counts for now (the figure the totals hold), so an untouched expense stays one line.
  function amountOf(cost: ExpenseRecord, isAdjustment: boolean) {
    if (isAdjustment) {
      return (
        <Text whiteSpace="nowrap" data-testid={`expense-amount-${cost.id}`}>
          {formatSignedRupiah(cost.amount)}
        </Text>
      );
    }

    return (
      <Stack gap="0" align="end">
        <Text whiteSpace="nowrap" data-testid={`expense-amount-${cost.id}`}>
          {formatRupiah(cost.amount)}
        </Text>
        {cost.netAmount !== cost.amount && (
          <Text fontSize="xs" color="fg.muted" whiteSpace="nowrap" data-testid={`expense-net-${cost.id}`}>
            {t("expenses.netNow", { net: formatRupiah(cost.netAmount) })}
          </Text>
        )}
      </Stack>
    );
  }

  // Which account paid — its name, or, on an expense made before Paid from, that it names none.
  function accountOf(cost: ExpenseRecord) {
    const named = cost.financeAccountId !== 0n;

    return (
      <Text
        as="span"
        color={named ? undefined : "fg.muted"}
        data-testid={`expense-account-${cost.id}`}
        data-account-id={cost.financeAccountId.toString()}
      >
        {named ? (accountNames.get(cost.financeAccountId.toString()) ?? "…") : t("expenses.noAccount")}
      </Text>
    );
  }

  // A row shows a shop line when it names one, or when it is the marketplace's ads (the one type that may) naming none.
  const showsShop = (cost: ExpenseRecord) => cost.shopId !== 0n || typeDef(cost.type)?.namesShop === true;
  const shopOf = (cost: ExpenseRecord) =>
    cost.shopId === 0n ? t("expenses.noShop") : (shopNames?.get(cost.shopId.toString())?.name ?? "…");
  // STOCK WRITTEN OFF is inventory's row, never typed on Biaya (restock-is-never-typed-by-hand): it lists as it posts and
  // carries no Adjust / Cancel — a correction belongs to the stock, not to this screen.
  const isAutomatic = (cost: ExpenseRecord) => cost.kind === ExpenseKind.STOCK_LOSS;

  // Where a cancel's money goes back to — said in its confirm (a-correction-follows-the-expenses-account).
  function cancelMessage(cost: ExpenseRecord) {
    const net = formatRupiah(cost.netAmount);
    const where =
      cost.financeAccountId === 0n
        ? t("expenses.cancelNoAccount")
        : t("expenses.cancelAccount", { net, account: accountNames.get(cost.financeAccountId.toString()) ?? "…" });

    return `${t("expenses.cancelDialog.message", { net })} ${where}`;
  }

  const adjustmentBadge = (cost: ExpenseRecord) => (
    <Badge colorPalette="gray" data-testid={`expense-adjustment-${cost.id}`}>
      {t("expenses.adjustment")}
    </Badge>
  );

  // A PHONE READS EACH EXPENSE AS A BLOCK (a-phone-reads-each-line-as-a-block): the kind and the amount on the first
  // line — the amount never wraps its "Rp" off its figure — the day and the note under it, the corrected net under the
  // amount, and the ⋯ at the block's edge. An adjustment is the same block, muted, badged, with no ⋯.
  function phoneList() {
    return (
      <Stack gap="2" data-testid="expenses-table">
        {expenses.map((cost) => {
          const isAdjustment = cost.adjustsExpenseId !== 0n;

          return (
            <HStack
              key={String(cost.id)}
              data-testid={`expense-row-${cost.id}`}
              align="start"
              gap="2"
              borderWidth="1px"
              borderRadius="md"
              p="3"
              color={isAdjustment ? "fg.muted" : undefined}
            >
              <Stack gap="0.5" flex="1" minW="0">
                <HStack gap="2" wrap="wrap">
                  <Text fontWeight="medium">
                    <ExpenseKindText cost={cost} />
                  </Text>
                  <ExpenseTypeMarks cost={cost} />
                  {isAdjustment && adjustmentBadge(cost)}
                </HStack>
                {/* The day, then the account that paid — one muted line. */}
                <Text fontSize="sm" color="fg.muted" lineClamp={1}>
                  <Text as="span" data-testid={`expense-date-${cost.id}`}>
                    {formatDayShort(cost.occurredAt)}
                  </Text>
                  {" · "}
                  {accountOf(cost)}
                </Text>
                {showsShop(cost) && (
                  <Text
                    fontSize="sm"
                    color="fg.muted"
                    truncate
                    data-testid={`expense-shop-${cost.id}`}
                    data-shop-id={cost.shopId.toString()}
                  >
                    {shopOf(cost)}
                  </Text>
                )}
                {cost.note && (
                  <Text fontSize="sm" lineClamp={2}>
                    {cost.note}
                  </Text>
                )}
                <ExpenseOriginLine cost={cost} />
                <Text fontSize="xs" color="fg.muted" data-testid={`expense-by-${cost.id}`}>
                  <ActorName
                    name={t("expenses.recordedBy", { name: creatorOf(cost) })}
                    isOverride={cost.isOverride}
                    size="xs"
                  />
                </Text>
              </Stack>

              <Stack gap="0" align="end" flexShrink={0} color={amountTone(cost)}>
                {amountOf(cost, isAdjustment)}
              </Stack>

              {mayMove && (
                // The same width on every block, so the amounts line up down the list whether or not a row has a ⋯.
                <Flex w="8" flexShrink={0} justify="end" mt="-1" me="-1">
                  <RowMenuButton
                    title={rowTitle(cost)}
                    items={rowItems(cost)}
                    label={t("expenses.table.actions")}
                    testId={`expense-actions-${cost.id}`}
                    menuTestId={`expense-menu-${cost.id}`}
                  />
                </Flex>
              )}
            </HStack>
          );
        })}
      </Stack>
    );
  }

  function desktopTable() {
    return (
      <Table.Root size="sm" data-testid="expenses-table">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeader>{t("expenses.table.date")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("expenses.table.kind")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("expenses.table.paidFrom")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("expenses.table.note")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("expenses.table.recordedBy")}</Table.ColumnHeader>
            <Table.ColumnHeader textAlign="end">{t("expenses.table.amount")}</Table.ColumnHeader>
            <Table.ColumnHeader textAlign="end">{t("expenses.table.actions")}</Table.ColumnHeader>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {expenses.map((cost) => {
            // An ADJUSTMENT is a row of its own, on its expense's day (an-adjustment-counts-on-the-day-it-fixes) — the
            // correction, signed, muted, with no actions: a mistaken one is fixed by correcting the expense again.
            const isAdjustment = cost.adjustsExpenseId !== 0n;

            return (
              <RowMenu key={String(cost.id)} title={rowTitle(cost)} items={rowItems(cost)} testId={`expense-menu-${cost.id}`}>
              <Table.Row
                data-testid={`expense-row-${cost.id}`}
                color={isAdjustment ? "fg.muted" : undefined}
              >
                {/* The table cell's short day, "5 Nov" (a-table-date-is-short-and-every-time-is-wib). */}
                <Table.Cell whiteSpace="nowrap" data-testid={`expense-date-${cost.id}`}>
                  {formatDayShort(cost.occurredAt)}
                </Table.Cell>
                <Table.Cell>
                  <HStack gap="2" wrap="wrap">
                    <ExpenseKindText cost={cost} />
                    <ExpenseTypeMarks cost={cost} />
                    {isAdjustment && adjustmentBadge(cost)}
                  </HStack>
                  {/* The shop under the kind — an Ads expense's (*Tanpa toko* when it names none), or an older row's. */}
                  {showsShop(cost) && (
                    <Text
                      fontSize="xs"
                      color="fg.muted"
                      truncate
                      data-testid={`expense-shop-${cost.id}`}
                      data-shop-id={cost.shopId.toString()}
                    >
                      {shopOf(cost)}
                    </Text>
                  )}
                  <ExpenseOriginLine cost={cost} />
                </Table.Cell>
                <Table.Cell whiteSpace="nowrap">{accountOf(cost)}</Table.Cell>
                <Table.Cell>{cost.note}</Table.Cell>
                <Table.Cell data-testid={`expense-by-${cost.id}`}>
                  <ActorName name={creatorOf(cost)} isOverride={cost.isOverride} />
                </Table.Cell>
                <Table.Cell textAlign="end" color={amountTone(cost)}>
                  {amountOf(cost, isAdjustment)}
                </Table.Cell>

                {/* The row's ⋯ — nothing on a row with nothing to offer; it stops its own clicks. */}
                <Table.Cell textAlign="end">
                  <RowMenuDots label={t("expenses.table.actions")} testId={`expense-actions-${cost.id}`} />
                </Table.Cell>
              </Table.Row>
              </RowMenu>
            );
          })}
        </Table.Body>
      </Table.Root>
    );
  }

  const team = current;
  const periodMoved = dateRangeCodec.encode(range) !== dateRangeCodec.encode(thisMonthRange);
  // What narrows the list beyond its period — the empty list's words name them, not the period.
  const narrowing = [search.trim() !== "", kind !== ExpenseKind.UNSPECIFIED, accountId !== 0n, shopFilter !== 0n];
  // The phone's Filter button counts every control that narrows — the search and a moved period included.
  const count = [...narrowing, periodMoved].filter(Boolean).length;

  // Any change starts the list over at page 1 (a-date-range-filter-is-the-order-lists-picker).
  const pick = (apply: () => void) => {
    apply();
    setPage(1);
  };

  // RESET — every filter back to all and the period back to this month, at once
  // (a-list-search-fills-the-strip-and-reset-ends-it: there from the start, off while nothing narrows).
  const resetAll = () =>
    pick(() => {
      setSearch("");
      setKind(ExpenseKind.UNSPECIFIED);
      setType(ExpenseType.UNSPECIFIED);
      setAccountId(0n);
      setShopId(0n);
      setRange(thisMonthRange);
    });

  // EKSPOR — every row the filters select (Jenis too): the browser reads EVERY page of them and writes the file itself
  // (a-report-export-is-the-whole-view-as-a-file, the accept's README row 17). The names for EVERY row, not only the
  // page's — the accounts', shops' and people's reads, once for the whole set, through the page's own query options so
  // an answer already cached is reused.
  async function exportFile() {
    if (exporting) return;
    setExporting(true);
    try {
      const rows = await fetchEveryExpense({ teamId: team.teamId, ...filters });
      const accountIds = rows.map((r) => r.financeAccountId).filter((id) => id > 0n);
      const shopIds = rows.map((r) => r.shopId).filter((id) => id > 0n);
      const peopleIds = rows.map((r) => r.createdBy).filter((id) => id > 0n);
      const [accounts, shops, people] = await Promise.all([
        accountIds.length > 0 ? queryClient.fetchQuery(financialAccountsByIdsQuery(team.teamId, accountIds)) : undefined,
        shopIds.length > 0 ? queryClient.fetchQuery(shopsByIdsQuery(shopIds)) : undefined,
        peopleIds.length > 0 ? queryClient.fetchQuery(actorsQuery(peopleIds)) : undefined,
      ]);
      const sheet = expenseFileSheet(
        rows,
        {
          account: (r) => accounts?.get(r.financeAccountId.toString())?.name ?? `#${r.financeAccountId}`,
          shop: (r) => shops?.get(r.shopId.toString())?.name ?? `#${r.shopId}`,
          recordedBy: (r) => personName(people?.get(r.createdBy.toString()), `#${r.createdBy}`),
        },
        t,
      );
      xlsxFile.save(await xlsxFile.write(sheet), `biaya-${from || "awal"}-${to || "kini"}.xlsx`);
      toaster.create({ type: "success", title: t("expenses.shape.exported", { count: rows.length }) });
    } catch (err) {
      toaster.create({ type: "error", title: t("expenses.shape.exportFailed"), description: rpcError(err) });
    } finally {
      setExporting(false);
    }
  }

  // Ekspor reads what the list reads: a refused list has nothing to give it.
  const offersExport = !error;

  // THE STATISTIK BUTTON — on a phone an icon beside Filter (a-statistics-button-ends-the-tab-row); a desktop has none,
  // its strip always drawn.
  const statsToggle = (
    <StatsToggle
      open={statsOpen}
      onToggle={() => setStatsOpen((open) => !open)}
      label={t("expenses.shape.statistics")}
      compact
      testId="expenses-stats-toggle"
    />
  );

  const filterBar = (
    <FilterBar
      reset
      active={count > 0}
      count={count}
      onClear={resetAll}
      actions={isMobile && !error ? statsToggle : undefined}
      testId="expenses-filter-bar"
    >
      <SettledSearch
        fill
        word={search}
        onSearch={(word) => pick(() => setSearch(word))}
        placeholder={t("expenses.shape.search")}
        testId="expenses-filter-search"
      />
      <FilterField w="auto" testId="expenses-filter-period-field">
        <DateRangePicker
          value={range}
          full={isMobile}
          onChange={(next) => pick(() => setRange(next))}
          testId="expenses-filter-period"
        />
      </FilterField>
      <FilterField testId="expenses-filter-kind-field">
        <ExpenseTypeFilter
          clearable
          kind={kind}
          type={type}
          types={teamTypes}
          testId="expenses-filter-kind"
          onChange={(k, ty) =>
            pick(() => {
              setKind(k);
              setType(ty);
            })
          }
        />
      </FilterField>
      <FilterField testId="expenses-filter-account-field">
        <FinancialAccountSelect
          clearable
          // Archived accounts too, marked (README row 11 of the accept): an old expense may be paid from one.
          includeArchived
          teamId={team.teamId}
          value={accountId}
          placeholder={t("expenses.shape.anyAccount")}
          testId="expenses-filter-account"
          onChange={(id) => pick(() => setAccountId(id))}
        />
      </FilterField>
      {isSelling && (
        <FilterField testId="expenses-filter-shop-field">
          <ShopSelect
            asFilter
            teamId={team.teamId}
            value={shopId > 0n ? shopId : undefined}
            placeholder={t("expenses.shape.anyShop")}
            testId="expenses-filter-shop"
            onChange={(id) => pick(() => setShopId(id))}
          />
        </FilterField>
      )}
    </FilterBar>
  );

  const pagerKey = [from, to, kind, type, accountId, shopFilter, term, pageSize].join("|");

  return (
    <Stack gap="section" data-testid="expenses-page">
      {/* THE HEADER — Ekspor beside Catat Biaya (the accept's picture 11), as the order lists and Restok. A PHONE'S HEADER
          IS ONE ROW (the-phone-header-is-one-row): the title, the team, and each action its icon
          (a-phone-header-action-is-an-icon). */}
      {isMobile ? (
        <Flex align="center" gap="2" wrap="nowrap">
          <HStack gap="2" flex="1" minW="0">
            <Heading size="md" flexShrink={0}>
              {t("expenses.title")}
            </Heading>
            <Badge colorPalette="brand" truncate minW="0">
              {team.teamName}
            </Badge>
          </HStack>
          {offersExport && (
            <CompactActions
              menuLabel={t("expenses.table.actions")}
              actions={[
                {
                  id: "export",
                  label: t("expenses.shape.export"),
                  icon: Download,
                  testId: "expenses-export",
                  loading: exporting,
                  onClick: () => void exportFile(),
                },
              ]}
            />
          )}
          {mayMove && <RecordExpenseDialog teamId={team.teamId} compact teamType={team.teamType} />}
        </Flex>
      ) : (
        <Flex align="center" gap="card" wrap="wrap">
          <Heading size="md">{t("expenses.title")}</Heading>
          <Badge colorPalette="brand">{team.teamName}</Badge>
          <Spacer />
          <Flex gap="2" align="center">
            {offersExport && (
              <Button
                size="xs"
                variant="outline"
                colorPalette="gray"
                loading={exporting}
                data-testid="expenses-export"
                onClick={() => void exportFile()}
              >
                <Icon as={Download} boxSize="4" />
                {t("expenses.shape.export")}
              </Button>
            )}
            {mayMove && <RecordExpenseDialog teamId={team.teamId} teamType={team.teamType} />}
          </Flex>
        </Flex>
      )}

      {/* THE CARD STRIP — the period's figures over every row the filters select, Jenis aside (the server's
          ExpenseList.totals). A desktop always draws it, first; a refused read draws none. */}
      {!isMobile && !error && (
        <RefreshOverlay busy={refreshing && totals !== undefined}>
          <ExpenseStrip totals={totals} types={teamTypes} isMobile={false} />
        </RefreshOverlay>
      )}

      {filterBar}

      {/* A PHONE'S STATISTICS, SHUT under 📊 (the-statistics-are-shut-and-read-when-opened) — shut on every visit; opened,
          the list's read asks for its totals and the strip shows its shape until they land, then follows every filter. */}
      {isMobile && !error && (
        <Collapsible.Root open={statsOpen} lazyMount unmountOnExit>
          <Collapsible.Content>
            <Box data-testid="expenses-stats-panel">
              <RefreshOverlay busy={refreshing && totals !== undefined}>
                <ExpenseStrip totals={totals} types={teamTypes} isMobile />
              </RefreshOverlay>
            </Box>
          </Collapsible.Content>
        </Collapsible.Root>
      )}

      {error && (
        <Text color="error.fg" data-testid="expenses-error">
          {error}
        </Text>
      )}

      {/* A REFUSED READ shows the refusal alone — no empty table or pager under it to read as an empty period. The first
          load shows the list's shape; a later re-read keeps the rows up under RefreshOverlay (HARD RULE 10). */}
      {loading ? (
        <ListSkeleton testId="expenses-loading" />
      ) : (
        !error && (
          <>
            <RefreshOverlay busy={refreshing}>{isMobile ? phoneList() : desktopTable()}</RefreshOverlay>

            {expenses.length === 0 && (
              <Text color="fg.muted" data-testid="expenses-empty">
                {narrowing.some(Boolean) ? t("expenses.shape.emptyFiltered") : t("expenses.shape.empty")}
              </Text>
            )}

            {/* THE GROWING PAGER (every-list-pages-with-the-growing-pager) — always on screen; a new filter, period or
                page size starts its trail over. */}
            <GrowingPager
              page={page}
              onPageChange={setPage}
              hasNext={query.isPlaceholderData ? undefined : page * pageSize < totalItems}
              resetKey={pagerKey}
              pageSize={pageSize}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              onPageSizeChange={(n) => pick(() => setPageSize(n))}
              testId="expenses-pager"
            />
          </>
        )
      )}

      {/* A correction is a new row, written by its own dialog — the expense itself never changes. It is handed the row
          AS THE LIST HOLDS IT NOW, so a refetch (after a refusal, say) shows the dialog the figure the server holds. */}
      {adjusting && (
        <AdjustExpenseDialog
          teamId={team.teamId}
          expense={expenses.find((e) => e.id === adjusting.id) ?? adjusting}
          onClose={() => setAdjusting(null)}
        />
      )}

      {/* Batalkan moves a profit figure, so it confirms first. */}
      {cancelRow && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setCancelling(null)}
          title={t("expenses.cancelDialog.title")}
          message={cancelMessage(cancelRow)}
          confirmLabel={t("expenses.cancelDialog.confirm")}
          onConfirm={() => cancelCost(cancelRow)}
        />
      )}
    </Stack>
  );
}
