import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { Box, Button, Flex, Grid, Heading, Icon, IconButton, Spacer, Stack, Text } from "@chakra-ui/react";
import { ArrowDownLeft, ArrowLeft, ArrowUpRight, BellRing, History, Plus, ScrollText } from "lucide-react";

import { rpcError } from "../../api/clients";
import { LimitSetOnYou, useLimitSetOnYou } from "./components/LimitSetOnYou";
import { LimitYouSet, useLimitYouSet } from "./components/LimitYouSet";
import { LiabilityLedgerTable } from "./components/LiabilityLedgerTable";
import { PaymentRequestNotice } from "./components/PaymentRequestNotice";
import { WaitingCards, waitingPaymentsHref } from "./components/WaitingCards";
import { MakePaymentDialog } from "../../features/liability/MakePaymentDialog";
import { ChangeLogPanel } from "../../features/liability/ChangeLogPanel";
import { PairSummary } from "./components/PairSummary";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import { canRequestPayment, canSetLiabilityTerms } from "../../lib/roles";
import { useTeamsByIds } from "../../features/teams/queries";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { LiabilityLogDirection } from "../../gen/warehouse/liability/v1/liability_pb";
import { formatRupiah, signOfRupiah } from "../../lib/money";
import { ALL_DATES, DateRangePicker, isAllDates, type DateRange } from "../../components/datetime/DateRangePicker";
import { dateRangeCodec, useUrlState } from "../../lib/urlState";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import {
  liabilityPeriod,
  useLiabilityLogs,
  useLiabilityPosition,
  useRequestPayment,
} from "../../features/liability/queries";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { FilterBar, FilterField } from "../../components/chrome/FilterBar";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { useIsMobile } from "../../layouts/shell";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { CompactActions } from "../../components/chrome/CompactActions";
import { SectionNav, type NavSection } from "../../components/chrome/SectionNav";

const ENTRY_PAGE_SIZE = 50;

// THE FOUR VIEWS OF THE PAIR, in the nav's order — All first and the default (the-team-balance-screens-are-accepted),
// then the ledger's two cuts and the pair's limit log (the-team-page-links-its-payments-to-pembayaran).
type View = "all" | "receivable" | "payable" | "limits";

// What each ledger view says when it has nothing. The limit log says it itself (ChangeLogPanel).
const EMPTY_KEY: Record<Exclude<View, "limits">, string> = {
  all: "liabilityDetail.emptyAll",
  receivable: "liabilityDetail.emptyReceivable",
  payable: "liabilityDetail.emptyPayable",
};

// ⚠ THE COLUMN BESIDE THE NAV IS NARROWER THAN THE SCREEN the cards size themselves by — SummaryStrip takes four shares
// from `lg`, read off the SCREEN's width. At 1024 beside the open sidebar the column is ~490px: four shares cut
// *Rp 8.700.000* to "Rp…". So the column is a size container, and below 44rem OF COLUMN the strips fit their cards to
// the room — the pair's three figures three across (auto-fit of 9rem); with a limit card among them (four or five) two
// across, so no card sits alone beside an empty two thirds and the limit's label and usage keep their lines; the two
// waiting cards two across, the same width. From ~1280 beside the open sidebar the column is wider, and both draw by
// their share as every strip does.
const NARROW_COLUMN = {
  containerType: "inline-size",
  "@container (max-width: 44rem)": {
    "& [data-testid='liability-detail-summary']": { gridTemplateColumns: "repeat(auto-fit, minmax(9rem, 1fr))" },
    "& [data-testid='liability-detail-summary']:has(> :nth-child(4))": { gridTemplateColumns: "repeat(2, minmax(0, 1fr))" },
    "& [data-testid='liability-detail-waiting']": { gridTemplateColumns: "repeat(2, minmax(0, 1fr))" },
  },
} as const;

// WHICH CUT EACH LEDGER VIEW READS (backlog #34) — its direction, sent to the server, so each view is its own filtered
// page rather than a cut of one loaded page. All — and the limit log, which reads no ledger cut — reads every entry.
function directionOf(tab: View): LiabilityLogDirection {
  if (tab === "receivable") return LiabilityLogDirection.RECEIVABLE;
  if (tab === "payable") return LiabilityLogDirection.PAYABLE;
  return LiabilityLogDirection.UNSPECIFIED;
}

// The counterparty's kind, as a subtitle under its name.
function teamKindKey(type: TeamType): string {
  switch (type) {
    case TeamType.WAREHOUSE:
      return "liabilityDetail.kindWarehouse";
    case TeamType.SELLING:
      return "liabilityDetail.kindSelling";
    case TeamType.ROOT:
      return "liabilityDetail.kindRoot";
    default:
      return "liabilityDetail.kindOther";
  }
}

// LiabilityDetailPage is the running history of ONE relationship (#222/§5.1 B) — a PAGE, not a dialog
// (CLAUDE.md), reached by clicking a row on Piutang & Hutang. The balance log in three cuts of one read — ALL, the
// whole running ledger, first and the default (the-team-balance-screens-are-accepted), then the receivable and
// payable directions — and the pair's LIMIT log, *Perubahan batas*.
//
// THE PAGE LISTS NO PAYMENT (owner: *"remove my payment history and team payment history … add tab change log … add
// stat my pending payment and payment need accepted. and it link to payment and automatically filter by team"* —
// the-team-page-links-its-payments-to-pembayaran). Payments are read, accepted, rejected and cancelled on Kewajiban ▸
// Pembayaran and its popup; here two CARDS say what still waits on the pair, each way, from the server, and link there
// on the *Menunggu* tab, filtered by this team. *Buat Pembayaran* stays, and lands there too.
//
// THE LIMITS ARE CARDS in the pair's strip (the 🔄 *the credit limit is a stat card*): the limit this team set on the
// other (LimitYouSet, linking to Batas & Ketentuan for those who may set it) and the one set on it (LimitSetOnYou) — so
// credit_limit.md's *limit shown on the team* still holds; where it is set and its every-team log stay on Batas &
// Ketentuan (owner B, liability-is-its-own-menu-of-three).
//
// A PHONE GETS ITS OWN ARRANGEMENT (the-team-balance-phone-layout-is-accepted) — a JS breakpoint, never CSS hiding: a
// one-row header, the cards two to a row, the date range in the Filter sheet, the four views as chips scrolling in one
// row, and every ledger entry and limit change a block.
//
// THE VIEWS ARE A LEFT NAV, like the other detail pages (owner: *"layouting vertical tab like other detail"* —
// the-team-page-tabs-are-a-left-nav): SectionNav in its `select` shape as the page's left column FROM THE TOP, as rack,
// batch and order detail place theirs (owner *"yes"* to it beside rack detail's), and to its right the header, the
// cards, then the date range and the chosen view. ⚠ my spec: an item SWITCHES the view — one table at a time, each its
// own server page — and never scrolls one long page: All, Receivable and Payable are cuts of ONE ledger, so stacked
// they would list every entry twice. On a phone the nav is the other details' chip strip under the header.
export function LiabilityDetailPage() {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const { current } = useTeam();
  const navigate = useNavigate();
  const params = useParams();

  const counterpartyId = BigInt(params.counterpartyId ?? "0");

  // Two lists share this screen — the ledger and the limit log — and each pages on its own: one shared page number
  // would turn to page 2 of a list the reader is not looking at.
  const [entryPage, setEntryPage] = useState(1);
  const [limitPage, setLimitPage] = useState(1);
  // THE DATE RANGE LIVES IN THE URL (a-lists-filters-live-in-the-url) — it narrows every view, so a refresh keeps it.
  // The views are views of the pair, not filters, and stay where they are.
  const [dateRange, setDateRangeRaw] = useUrlState("range", ALL_DATES, dateRangeCodec);
  // ALL IS FIRST AND THE DEFAULT (the-team-balance-screens-are-accepted) — the whole running ledger, so a payment and a
  // reversal sit in their place and *Balance after* runs row to row.
  // ⚠ NOT IN THE ADDRESS, as the tabs never were: the views switch to a different list, not narrow one
  // (a-lists-filters-live-in-the-url's *not in the URL*), and the nav changes no URL, as the other details' does not.
  const [tab, setTabRaw] = useState<View>("all");

  // A NEW RANGE OR A NEW VIEW IS A NEW RESULT SET (backlog #34), so every pager it narrows starts again at page 1 — page
  // 3 of the unfiltered ledger is not page 3 of one week of it.
  const setDateRange = (next: DateRange) => {
    setDateRangeRaw(next);
    setEntryPage(1);
    setLimitPage(1);
  };
  const setTab = (next: View) => {
    setTabRaw(next);
    setEntryPage(1);
    setLimitPage(1);
  };
  const { from, to } = liabilityPeriod(dateRange);
  const direction = directionOf(tab);
  // Where the chosen view starts — its History row, over the date range and the table.
  const viewTop = useRef<HTMLDivElement>(null);
  // The nav's own box — the sticky column on a desktop, the sticky strip on a phone.
  const navBox = useRef<HTMLDivElement>(null);

  const [recordOpen, setRecordOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);

  const teamId = current?.teamId;

  // THE OPEN VIEW'S OWN PAGE, filtered on the SERVER (backlog #34): the date range and the view's direction go with each
  // read. The ledger read also carries the pair's balance (the WHOLE pair's, whatever the cut), so it runs on every
  // view — the limit log's too, whose cards and buttons need the balance.
  const entriesQuery = useLiabilityLogs({
    teamId,
    counterpartyId,
    page: entryPage,
    pageSize: ENTRY_PAGE_SIZE,
    from,
    to,
    direction,
  });

  // THE PAIR'S POSITION ROW — the open payment request, either way (a-creditor-may-request-payment), and in the SAME
  // read the payments still waiting on the pair, both ways: the two waiting cards' counts and totals, the server's.
  const positionQuery = useLiabilityPosition(teamId, counterpartyId);
  const requestPayment = useRequestPayment();

  // The counterparty is another team — resolve its name and kind (#142). A name lookup (useTeamsByIds, `referenceQuery`,
  // keyed `key.teams` by the id set — #122), shared with every screen that names the same team.
  const teamQuery = useTeamsByIds({ ids: [counterpartyId] });
  const counterparty = teamQuery.data?.[counterpartyId.toString()];

  const balance = entriesQuery.data?.balance ?? 0;

  // THE LIMIT CARDS' READS — before the strip is drawn, so it counts only the cards that show. Each is the read its meter
  // made before (the terms rows, LiabilityCreditByIds); a pair with no debt and no limit has neither card.
  const youSet = useLimitYouSet(teamId, counterpartyId, balance > 0 ? balance : 0);
  const onYou = useLimitSetOnYou(teamId, counterpartyId);

  // THE TAB NAMES THE COUNTERPARTY (the-browser-tab-names-the-page-and-its-record) — the other team's name, as the
  // heading draws it, once its lookup has answered; the section alone while it loads, when it fails or finds no team
  // (the heading's *Team #<id>* fallback is not a name), and with no current team.
  usePageTitle({ record: current && counterparty ? counterparty.name : undefined });

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("liabilityDetail.title")}</Heading>
        <Text color="fg.muted">{t("liabilityDetail.selectTeamView")}</Text>
      </Stack>
    );
  }

  // THE OPEN VIEW'S ROWS, or undefined while its own page loads. A view switch keeps the previous read on screen
  // (`placeholderData`, same pair only) — that is another cut's rows, so the view shows its skeleton instead of them.
  // The balance above is the whole pair's in every cut, so it may stay.
  const entries = entriesQuery.data?.direction === direction ? entriesQuery.data.entries : undefined;
  const entriesTotal = entriesQuery.data?.totalItems ?? 0;

  const name = counterparty?.name ?? t("liabilityDetail.teamFallback", { id: counterpartyId.toString() });

  const loading = entriesQuery.isPending;
  const error = entriesQuery.isError ? rpcError(entriesQuery.error) : "";

  // ⚠ NARROWED ONCE, HERE. `current` is guarded above, but TypeScript drops that narrowing inside a closure.
  const readerTeamId = current.teamId;

  // Pay and request are writes — none while the admin team monitors the team.
  const writable = canWrite(current);
  // REQUEST PAYMENT — the creditor's owner and admin, while the counterparty owes (a-creditor-may-request-payment).
  const mayRequest = writable && signOfRupiah(balance) > 0 && canRequestPayment(current.role);
  // MAKE PAYMENT — ONLY THE TEAM THAT OWES (the-debtor-claims-the-creditor-decides). The creditor, and a pair square
  // or owing this team, is offered none; the server refuses them as FailedPrecondition. Read off the loaded balance, so
  // it appears once the ledger has said this team owes — never offered on a guess.
  const mayPay = writable && !entriesQuery.isPending && signOfRupiah(balance) < 0;

  async function sendRequest() {
    try {
      await requestPayment.mutateAsync({ teamId: readerTeamId, debtorTeamId: counterpartyId });
      toaster.create({ type: "success", title: t("liabilityDetail.requestDone", { name }) });
    } catch (err) {
      toaster.create({ type: "error", title: t("liabilityDetail.requestFailed"), description: rpcError(err) });
    }
  }

  // ⚠ THE LEDGER SCROLLS IN ITS OWN BOX: beside the nav, a 1024 screen with the sidebar open leaves the view ~490px,
  // under the table's ~560px — without the box it ran past the page's edge. A phone draws blocks, which wrap.
  const ledgerTable = (emptyKey: string) =>
    entries === undefined ? (
      <ListSkeleton testId="liability-detail-tab-loading" />
    ) : phone ? (
      <LiabilityLedgerTable rows={entries} emptyText={t(emptyKey)} phone />
    ) : (
      <Box overflowX="auto" w="full" maxW="full" minW="0" data-testid="liability-detail-ledger-scroll">
        <LiabilityLedgerTable rows={entries} emptyText={t(emptyKey)} />
      </Box>
    );

  // Each ledger view's pager over its own filtered page; a new pair, range or cut starts it over.
  const entryPager = (testId: string) => (
    <GrowingPager
      page={entryPage}
      onPageChange={setEntryPage}
      hasNext={entriesQuery.isPlaceholderData ? undefined : entryPage * ENTRY_PAGE_SIZE < entriesTotal}
      resetKey={[counterpartyId, from, to, direction].join("|")}
      pageSize={ENTRY_PAGE_SIZE}
      testId={testId}
    />
  );

  // THE NAV'S ITEMS — the four views, each with its icon. *Perubahan batas* is the pair's LIMIT log (the
  // the-team-page-links-its-payments-to-pembayaran's point 3): ⚠ a DIFFERENT log from the ledger beside it — money that
  // MOVED there, a RULE that changed here; both belong on the page because "why is this team blocked" needs the two
  // together, and they never merge into one list.
  const views: NavSection<View>[] = [
    { key: "all", label: t("liabilityDetail.tabAll"), icon: ScrollText },
    { key: "receivable", label: t("liabilityDetail.tabReceivable"), icon: ArrowDownLeft },
    { key: "payable", label: t("liabilityDetail.tabPayable"), icon: ArrowUpRight },
    { key: "limits", label: t("liabilityDetail.tabLimits"), icon: History },
  ];

  // A VIEW PICKED FROM DEEP IN A LONG TABLE OPENS AT ITS TOP (⚠ my spec). The nav stays in reach while the page scrolls
  // (sticky, as the other details' does), so it can be clicked with the table's head scrolled away — the new view would
  // then open part-way down its list. Only when that top is out of sight, under the stuck nav: a click beside the cards
  // moves nothing.
  const pick = (next: View) => {
    setTab(next);

    const top = viewTop.current;
    const nav = navBox.current;
    if (!top || !nav) return;

    const box = nav.getBoundingClientRect();
    if (top.getBoundingClientRect().top < (phone ? box.bottom : box.top)) {
      top.style.scrollMarginTop = `${(phone ? box.height : 0) + 16}px`;
      top.scrollIntoView({ block: "start" });
    }
  };

  // The one nav — a column on a desktop, the chip strip on a phone (exactly one mounted, SectionNav's rule). Its items keep
  // the tabs' test ids, which the e2e and the stories read.
  const nav = (
    <SectionNav
      select
      compact={phone}
      sections={views}
      active={tab}
      onSelect={pick}
      ariaLabel={t("liabilityDetail.navLabel")}
      testIdOf={(key) => `liability-detail-tab-${key}`}
    />
  );

  const back = (
    <IconButton
      size="xs"
      variant="ghost"
      aria-label={t("liabilityDetail.back")}
      data-testid="liability-detail-back"
      onClick={() => navigate("/liability")}
    >
      <Icon as={ArrowLeft} boxSize="4" />
    </IconButton>
  );

  // A phone's header action is its icon (a-phone-header-action-is-an-icon).
  const compactActions = (
    <CompactActions
      menuLabel={t("common.actions")}
      actions={[
        mayRequest && { id: "request", label: t("liabilityDetail.requestPayment"), icon: BellRing, testId: "liability-detail-request-payment", onClick: () => setRequestOpen(true) },
        mayPay && { id: "pay", label: t("liabilityDetail.makePayment"), icon: Plus, primary: true, testId: "liability-detail-make-payment", onClick: () => setRecordOpen(true) },
      ]}
    />
  );

  const header = phone ? (
    // THE PHONE HEADER IS ONE ROW (the-phone-header-is-one-row) — back, the name and its kind, the actions' icons.
    <Flex align="center" gap="2" wrap="nowrap" data-testid="liability-detail-header">
      {back}
      <Stack gap="0" flex="1" minW="0">
        <Heading size="md" truncate>
          {name}
        </Heading>
        {counterparty && (
          <Text color="fg.subtle" fontSize="xs" truncate>
            {t(teamKindKey(counterparty.type))}
          </Text>
        )}
      </Stack>
      {writable && compactActions}
    </Flex>
  ) : (
    <Flex align="flex-start" gap="card" wrap="wrap" data-testid="liability-detail-header">
      {back}
      <Stack gap="0">
        <Heading size="md">{name}</Heading>
        {counterparty && (
          <Text color="fg.subtle" fontSize="sm">
            {t(teamKindKey(counterparty.type))}
          </Text>
        )}
      </Stack>
      <Spacer />
      {writable && (
        <Flex gap="field">
          {mayRequest && (
            <Button variant="outline" data-testid="liability-detail-request-payment" onClick={() => setRequestOpen(true)}>
              <Icon as={BellRing} boxSize="4" />
              {t("liabilityDetail.requestPayment")}
            </Button>
          )}
          {mayPay && (
            <Button colorPalette="brand" data-testid="liability-detail-make-payment" onClick={() => setRecordOpen(true)}>
              <Icon as={Plus} boxSize="4" />
              {t("liabilityDetail.makePayment")}
            </Button>
          )}
        </Flex>
      )}
    </Flex>
  );

  const notice = (
    <PaymentRequestNotice request={positionQuery.data?.position?.paymentRequest} teamId={current.teamId} counterpartyName={name} />
  );

  // THE LIMIT CARDS THAT SHOW, in the strip after the three figures: the limit this team set (the creditor's), then the
  // one set on it (the debtor's). Each shows exactly when its meter did.
  const limitCards = [
    youSet.shows && (
      <LimitYouSet
        key="you-set"
        read={youSet}
        debt={balance > 0 ? balance : 0}
        mayEdit={writable && canSetLiabilityTerms(current.role)}
      />
    ),
    onYou.shows && <LimitSetOnYou key="on-you" read={onYou} creditorName={name} />,
  ].filter(Boolean);

  // The pair's waiting payments, both ways — zeros until the position read answers (the cards show at 0 all the same).
  const waiting = positionQuery.data?.waiting ?? { mineCount: 0, mineAmount: 0, theirsCount: 0, theirsAmount: 0 };

  return (
    // The page arrives — a fade and a short rise (`motion-is-small-quick-and-shared`).
    <Stack gap="section" animationStyle="enter" data-testid="liability-detail-page" data-layout={phone ? "phone" : undefined}>
      {/* ON A PHONE: the header, then the views as CHIPS UNDER IT (the other details' `SectionNav compact`) — there is no
          left — the strip STICKING to the top while a long table scrolls, as the shop page's does. ⚠ Its background is
          opaque, or the rows scroll visibly through it. A JS branch: exactly one nav is mounted. */}
      {phone && header}
      {phone && (
        <Box ref={navBox} position="sticky" top="0" zIndex={10} bg="bg" py="2" data-testid="liability-detail-nav-strip">
          {nav}
        </Box>
      )}
      {phone && notice}

      {/* THE NAV IS THE PAGE'S LEFT COLUMN FROM THE TOP (the-team-page-tabs-are-a-left-nav, owner *"yes"* to it beside
          rack detail's) — the other details' 13rem column, sticky; to its right the header, the request notice, the
          cards, then the history: the date range over the chosen view. On a phone the chips above stand in for it.

          ⚠ `minmax(0, 1fr)`, NOT `1fr`, so a wide table scrolls in its own box rather than pushing the page; and
          `alignItems="start"`, or the nav's cell stretches to the column's full height and `position: sticky` has
          nothing to stick within. */}
      <Grid
        templateColumns={phone ? "minmax(0, 1fr)" : "13rem minmax(0, 1fr)"}
        gap="section"
        alignItems="start"
        data-testid="liability-detail-body"
      >
        {!phone && (
          <Box ref={navBox} position="sticky" top="1rem">
            {nav}
          </Box>
        )}

        <Stack gap="section" minW="0" css={phone ? undefined : NARROW_COLUMN} data-testid="liability-detail-main">
          {!phone && header}
          {!phone && notice}
          {/* The position, as the order list's cards: the net figure leading, its two gross sides beside it, then the
              limits as cards; under them the two waiting-payment cards, linking to Pembayaran by this team. */}
          <Stack gap="card">
            <PairSummary balance={balance} limits={limitCards} phone={phone} />
            <WaitingCards waiting={waiting} counterpartyId={counterpartyId} />
          </Stack>
          {/* The position row carries no oldest-unsettled timestamp — LiabilityLogList returns only the
              balance, so "oldest unsettled N days" is omitted here (it lives on the list's position row). */}

          {/* Date range — OUTSIDE the views: one filter over whichever is open, the limit log's too. On a phone it opens
              from the sheet (a-phone-filters-from-a-sheet), the history's title beside the Filter button. */}
          <Flex ref={viewTop} align="center" gap="card" wrap="wrap" data-testid="liability-detail-history">
            <Text fontSize="sm" fontWeight="medium" color="fg.muted">
              {t("liabilityDetail.history")}
            </Text>
            <Spacer />
            {phone ? (
              <Box>
                <FilterBar
                  active={!isAllDates(dateRange)}
                  count={isAllDates(dateRange) ? 0 : 1}
                  onClear={() => setDateRange(ALL_DATES)}
                  testId="liability-detail-filters"
                >
                  <FilterField w="auto">
                    <DateRangePicker value={dateRange} onChange={setDateRange} testId="liability-detail-range" />
                  </FilterField>
                </FilterBar>
              </Box>
            ) : (
              <DateRangePicker value={dateRange} onChange={setDateRange} testId="liability-detail-range" />
            )}
          </Flex>

          {error && (
            <Text color="error.fg" data-testid="liability-detail-error">
              {error}
            </Text>
          )}

          {/* The ledger's shape while it loads; then the chosen view fades in where the last one was
              (motion-is-small-quick-and-shared). ONLY THE CHOSEN VIEW IS MOUNTED (a-page-picks-its-view-over-its-filters'
              mounting): All and the two cuts draw the same entries, and each reads only when it is opened — the limit
              log too. Keyed by the view, so a switch is a new panel — the fade, and nothing of the last view left in it. */}
          {loading ? (
            <ListSkeleton testId="liability-detail-loading" />
          ) : (
            <Stack
              key={tab}
              gap="card"
              role="tabpanel"
              aria-labelledby={`liability-detail-tab-${tab}`}
              animationStyle="swap"
              data-testid={`liability-detail-${tab}`}
            >
              {tab === "limits" ? (
                // THE PAIR'S LIMIT LOG — the domain panel Batas & Ketentuan reads across every team, here for this one
                // pair, narrowed by the page's one date range on the server (backlog #34).
                <ChangeLogPanel
                  teamId={current.teamId}
                  counterpartyId={counterpartyId}
                  nameOf={() => name}
                  page={limitPage}
                  onPageChange={setLimitPage}
                  from={from}
                  to={to}
                  phone={phone}
                />
              ) : (
                <>
                  {ledgerTable(EMPTY_KEY[tab])}
                  {entryPager(`liability-detail-${tab}-pager`)}
                </>
              )}
            </Stack>
          )}
        </Stack>
      </Grid>

      {/* It posts nothing and blocks nothing, but it is SENT to another team — so it is confirmed, with what it says. */}
      <ConfirmDialog
        open={requestOpen}
        onOpenChange={setRequestOpen}
        title={t("liabilityDetail.requestTitle")}
        message={t("liabilityDetail.requestMessage", { name, amount: formatRupiah(balance > 0 ? balance : 0) })}
        confirmLabel={t("liabilityDetail.requestConfirm")}
        onConfirm={sendRequest}
      />

      {/* BUAT PEMBAYARAN — recorded, the app goes to Pembayaran ▸ Pembayaran Saya on *Menunggu*, filtered by this team,
          the new payment on top (owner: *"when after make payment, navigate to my payment"*; *"A"* — the links land on
          Menunggu), and says so as the Pembayaran page's own Buat Pembayaran does. */}
      <MakePaymentDialog
        open={recordOpen}
        onOpenChange={setRecordOpen}
        payerTeamId={current.teamId}
        creditor={{ teamId: counterpartyId, name }}
        sheet={phone}
        onRecorded={(paid) => {
          toaster.create({ type: "success", title: t("liabilityPayments.addDone", { name: paid.name }) });
          navigate(waitingPaymentsHref("mine", counterpartyId));
        }}
      />
    </Stack>
  );
}
