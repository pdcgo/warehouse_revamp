import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { Box, Button, Flex, Grid, Heading, Icon, IconButton, Spacer, Stack, Text } from "@chakra-ui/react";
import { ArrowDownLeft, ArrowLeft, ArrowUpRight, BellRing, Inbox, Plus, ScrollText, Send } from "lucide-react";

import { rpcError } from "../../api/clients";
import { LimitSetOnYou } from "./components/LimitSetOnYou";
import { LimitYouSet } from "./components/LimitYouSet";
import { LiabilityLedgerTable } from "./components/LiabilityLedgerTable";
import { RejectPaymentDialog } from "../../features/liability/RejectPaymentDialog";
import { AcceptPaymentDialog } from "../../features/liability/AcceptPaymentDialog";
import { PaymentRows, TEAM_PAGE_PAYMENT_IDS } from "../../features/liability/PaymentRows";
import { PaymentRequestNotice } from "./components/PaymentRequestNotice";
import { MakePaymentDialog } from "../../features/liability/MakePaymentDialog";
import { PairSummary } from "./components/PairSummary";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import { canCancelPayment, canRequestPayment, canSetLiabilityTerms } from "../../lib/roles";
import { useTeamsByIds } from "../../features/teams/queries";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import {
  LiabilityLogDirection,
  LiabilityPaymentSide,
  type LiabilityPayment,
} from "../../gen/warehouse/liability/v1/liability_pb";
import { formatRupiah, signOfRupiah } from "../../lib/money";
import { ALL_DATES, DateRangePicker, isAllDates, type DateRange } from "../../components/datetime/DateRangePicker";
import { dateRangeCodec, useUrlState } from "../../lib/urlState";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import {
  liabilityPeriod,
  useLiabilityLogs,
  useLiabilityPayments,
  useCancelPayment,
  useLiabilityPosition,
  useRequestPayment,
} from "../../features/liability/queries";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { FilterBar, FilterField } from "../../components/chrome/FilterBar";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { useIsMobile, useIsWide } from "../../layouts/shell";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { CompactActions } from "../../components/chrome/CompactActions";
import { SectionNav, type NavSection } from "../../components/chrome/SectionNav";

const ENTRY_PAGE_SIZE = 50;
const PAYMENT_PAGE_SIZE = 50;

// THE FIVE VIEWS OF THE PAIR, in the nav's order — All first and the default (the-team-balance-screens-are-accepted).
type View = "all" | "receivable" | "payable" | "mine" | "team";

// What each view says when it has nothing.
const EMPTY_KEY: Record<View, string> = {
  all: "liabilityDetail.emptyAll",
  receivable: "liabilityDetail.emptyReceivable",
  payable: "liabilityDetail.emptyPayable",
  mine: "liabilityDetail.emptyMine",
  team: "liabilityDetail.emptyTeam",
};

// ⚠ THE COLUMN BESIDE THE NAV IS NARROWER THAN THE SCREEN the cards and the meter size themselves by — SummaryStrip
// takes four shares from `lg`, LimitYouSet a third from `md`, both read off the SCREEN's width. At 1024 beside the open
// sidebar the column is ~490px: four shares cut *Rp 8.700.000* to "Rp…" and the meter wrapped every line. So the column
// is a size container, and below 44rem OF COLUMN the strip fits its cards to the room (auto-fit of 9rem — three across)
// and the meter takes the row. From ~1280 beside the open sidebar the column is wider, and both draw as they always did.
const NARROW_COLUMN = {
  containerType: "inline-size",
  "@container (max-width: 44rem)": {
    "& [data-testid='liability-detail-summary']": { gridTemplateColumns: "repeat(auto-fit, minmax(9rem, 1fr))" },
    "& [data-limit-meter] > *": { gridTemplateColumns: "minmax(0, 1fr)" },
  },
} as const;

// WHICH CUT EACH TAB READS (backlog #34) — a ledger tab's direction and a payment tab's side, sent to the server, so each
// tab is its own filtered page rather than a cut of one loaded page. A tab with no cut of its own reads All / both.
function directionOf(tab: string): LiabilityLogDirection {
  if (tab === "receivable") return LiabilityLogDirection.RECEIVABLE;
  if (tab === "payable") return LiabilityLogDirection.PAYABLE;
  return LiabilityLogDirection.UNSPECIFIED;
}

function sideOf(tab: string): LiabilityPaymentSide {
  // Their payments — the counterparty paid THIS team, the creditor, who alone accepts them. Mine is the default, so the
  // payment read on the other tabs is the one My payments will show.
  return tab === "team" ? LiabilityPaymentSide.RECEIVED : LiabilityPaymentSide.PAID;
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
// payable directions — and the payment records split by who recorded them (mine — you paid them — and theirs, which only
// you accept). The limit's terms and its change log are NOT here any more: they moved to Kewajiban ▸ Batas & Ketentuan
// (owner B, liability-is-its-own-menu-of-three — reversing terms-live-on-the-pair-detail), and the page keeps the limit's
// METER under the position cards (LimitYouSet), so credit_limit.md's *limit shown on the team* still holds.
//
// A PHONE GETS ITS OWN ARRANGEMENT (the-team-balance-phone-layout-is-accepted) — a JS breakpoint, never CSS hiding: a
// one-row header, the position card full width, the date range in the Filter sheet, the five views as chips scrolling
// in one row, and every ledger entry and payment a block.
//
// THE FIVE VIEWS ARE A LEFT NAV, like the other detail pages (owner: *"layouting vertical tab like other detail"* —
// the-team-page-tabs-are-a-left-nav): SectionNav in its `select` shape as the page's left column FROM THE TOP, as rack,
// batch and order detail place theirs (owner *"yes"* to it beside rack detail's), and to its right the header, the
// position cards and the limit meter, then the date range and the chosen view. ⚠ my spec: an item SWITCHES the view —
// one table at a time, each its own server page — and never scrolls one long page: All, Receivable and Payable are cuts
// of ONE ledger, so stacked they would list every entry twice. On a phone the nav is the other details' chip strip under
// the header.
//
// THE PAYMENT TABS DRAW KEWAJIBAN ▸ PEMBAYARAN'S ROWS (owner A, the prototype's accept): one table for both pages
// (features/liability/PaymentRows) — a waiting payment's *Terima* on the row from 1440, its ⋯ *Terima* · *Tolak*; our
// own pending payment's ⋯ *Batalkan*. The inline buttons are gone.
export function LiabilityDetailPage() {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const wide = useIsWide();
  const { current } = useTeam();
  const navigate = useNavigate();
  const params = useParams();

  const counterpartyId = BigInt(params.counterpartyId ?? "0");

  // Two lists share this screen — entries and payments — and each pages on its own: one shared page number would turn
  // to page 2 of a list the reader is not looking at.
  const [entryPage, setEntryPage] = useState(1);
  const [paymentPage, setPaymentPage] = useState(1);
  // THE DATE RANGE LIVES IN THE URL (a-lists-filters-live-in-the-url) — it narrows every tab, so a refresh keeps it.
  // The tabs are views of the pair, not filters, and stay where they are.
  const [dateRange, setDateRangeRaw] = useUrlState("range", ALL_DATES, dateRangeCodec);
  // ALL IS FIRST AND THE DEFAULT (the-team-balance-screens-are-accepted) — the whole running ledger, so a payment and a
  // reversal sit in their place and *Balance after* runs row to row.
  // ⚠ NOT IN THE ADDRESS, as the tabs never were: the views switch to a different list, not narrow one
  // (a-lists-filters-live-in-the-url's *not in the URL*), and the nav changes no URL, as the other details' does not.
  const [tab, setTabRaw] = useState<View>("all");

  // A NEW RANGE OR A NEW TAB IS A NEW RESULT SET (backlog #34), so every pager it narrows starts again at page 1 — page 3
  // of the unfiltered ledger is not page 3 of one week of it.
  const setDateRange = (next: DateRange) => {
    setDateRangeRaw(next);
    setEntryPage(1);
    setPaymentPage(1);
  };
  const setTab = (next: View) => {
    setTabRaw(next);
    setEntryPage(1);
    setPaymentPage(1);
  };
  const { from, to } = liabilityPeriod(dateRange);
  const direction = directionOf(tab);
  const side = sideOf(tab);
  // Where the chosen view starts — its History row, over the date range and the table.
  const viewTop = useRef<HTMLDivElement>(null);
  // The nav's own box — the sticky column on a desktop, the sticky strip on a phone.
  const navBox = useRef<HTMLDivElement>(null);

  const [recordOpen, setRecordOpen] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<LiabilityPayment | null>(null);
  // ⚠ A SEPARATE TARGET from confirm, not a mode flag on one. The two acts are different failures —
  // reject refuses a claim and posts nothing, confirm posts money — and one piece of state holding
  // both is how a mis-click becomes a settlement.
  const [rejectTarget, setRejectTarget] = useState<LiabilityPayment | null>(null);
  // THE PAYER'S CANCEL — its own target too (a-pending-payment-is-cancelled-by-its-selling-team): a different act by the
  // other side of the pair, on a payment the creditor's two targets never hold.
  const [cancelTarget, setCancelTarget] = useState<LiabilityPayment | null>(null);
  const [requestOpen, setRequestOpen] = useState(false);

  const teamId = current?.teamId;

  // THE OPEN TAB'S OWN PAGE, filtered on the SERVER (backlog #34): the date range and the tab's direction or side go
  // with each read. They were one read each, cut here over the 50 rows loaded — so a range reaching past page 1 showed
  // only what page 1 held, and Their payments drew empty under a page of My payments. The ledger read also carries the
  // pair's balance (the WHOLE pair's, whatever the cut), so it runs on every tab.
  const entriesQuery = useLiabilityLogs({
    teamId,
    counterpartyId,
    page: entryPage,
    pageSize: ENTRY_PAGE_SIZE,
    from,
    to,
    direction,
  });
  const paymentsQuery = useLiabilityPayments({
    teamId,
    counterpartyId,
    awaitingMyConfirmation: false,
    page: paymentPage,
    pageSize: PAYMENT_PAGE_SIZE,
    from,
    to,
    side,
  });

  // THE OPEN PAYMENT REQUEST, either way (a-creditor-may-request-payment) — read off the pair's position row.
  const positionQuery = useLiabilityPosition(teamId, counterpartyId);
  const requestPayment = useRequestPayment();
  const cancelPayment = useCancelPayment();

  // The counterparty is another team — resolve its name and kind (#142). A name lookup (useTeamsByIds, `referenceQuery`,
  // keyed `key.teams` by the id set — #122), shared with every screen that names the same team.
  const teamQuery = useTeamsByIds({ ids: [counterpartyId] });
  const counterparty = teamQuery.data?.[counterpartyId.toString()];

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

  // THE OPEN TAB'S ROWS, or undefined while its own page loads. A tab switch keeps the previous read on screen
  // (`placeholderData`, same pair only) — that is another cut's rows, so the tab shows its skeleton instead of them.
  // The balance above is the whole pair's in every cut, so it may stay.
  const entries = entriesQuery.data?.direction === direction ? entriesQuery.data.entries : undefined;
  const balance = entriesQuery.data?.balance ?? 0;
  const entriesTotal = entriesQuery.data?.totalItems ?? 0;

  const payments = paymentsQuery.data?.side === side ? paymentsQuery.data.payments : undefined;
  const paymentsTotal = paymentsQuery.data?.totalItems ?? 0;

  const name = counterparty?.name ?? t("liabilityDetail.teamFallback", { id: counterpartyId.toString() });

  // ⚠ EACH TAB DRAWS THE SERVER'S PAGE AS IT IS — the open tab's cut, in the range. Nothing narrows `entries` or
  // `payments` in the browser any more (backlog #34); each row's *Balance after* is the true running balance of the
  // whole ledger, stored when it was posted. My payments are the ones this team paid; Their payments the ones it was
  // paid — the only ones it, the creditor, accepts or rejects.

  const loading = entriesQuery.isPending || paymentsQuery.isPending;
  const error = entriesQuery.isError
    ? rpcError(entriesQuery.error)
    : paymentsQuery.isError
      ? rpcError(paymentsQuery.error)
      : "";

  // ⚠ NARROWED ONCE, HERE. `current` is guarded above, but TypeScript drops that narrowing inside a
  // closure, and the proof links need a concrete reader team — a `?? 0n` fallback would send a
  // GetDownloadUrl for team 0 rather than fail loudly.
  const readerTeamId = current.teamId;

  // Pay, request, confirm and reject are all writes — none while the admin team monitors the team.
  const writable = canWrite(current);
  // REQUEST PAYMENT — the creditor's owner and admin, while the counterparty owes (a-creditor-may-request-payment).
  const mayRequest = writable && signOfRupiah(balance) > 0 && canRequestPayment(current.role);
  // MAKE PAYMENT — ONLY THE TEAM THAT OWES (the-debtor-claims-the-creditor-decides). The creditor, and a pair square
  // or owing this team, is offered none; the server refuses them as FailedPrecondition. Read off the loaded balance, so
  // it appears once the ledger has said this team owes — never offered on a guess.
  const mayPay = writable && !entriesQuery.isPending && signOfRupiah(balance) < 0;
  // CANCEL A PENDING PAYMENT — the paying SELLING team's Owner and Admin (a-pending-payment-is-cancelled-by-its-selling-team);
  // never its CS, never a warehouse payer, never a monitor. Offered on My payments' pending rows only.
  const mayCancel = writable && canCancelPayment(current.role, current.teamType);

  async function sendRequest() {
    try {
      await requestPayment.mutateAsync({ teamId: readerTeamId, debtorTeamId: counterpartyId });
      toaster.create({ type: "success", title: t("liabilityDetail.requestDone", { name }) });
    } catch (err) {
      toaster.create({ type: "error", title: t("liabilityDetail.requestFailed"), description: rpcError(err) });
    }
  }

  // The payer takes its claim back. Nothing posts, so the balance stays; the row stays in the history, marked.
  async function sendCancel() {
    if (!cancelTarget) return;

    try {
      await cancelPayment.mutateAsync({ teamId: readerTeamId, paymentId: cancelTarget.id });
      toaster.create({ type: "success", title: t("liabilityDetail.cancelDone") });
    } catch (err) {
      toaster.create({ type: "error", title: t("liabilityDetail.cancelFailed"), description: rpcError(err) });
    }
  }

  const paymentTable = (rows: LiabilityPayment[] | undefined, emptyKey: string, side: "mine" | "other") =>
    rows === undefined ? (
      <ListSkeleton testId="liability-detail-tab-loading" />
    ) : (
      <PaymentRows
        rows={rows}
        tab={side}
        teamId={readerTeamId}
        emptyText={t(emptyKey)}
        // A monitor reads; accepting and refusing are this team's, the creditor's, on its Team payments tab.
        mayDecide={writable}
        mayCancel={mayCancel}
        wide={wide}
        phone={phone}
        onAccept={setConfirmTarget}
        onReject={setRejectTarget}
        onCancel={setCancelTarget}
        ids={TEAM_PAGE_PAYMENT_IDS}
      />
    );

  // ⚠ THE LEDGER SCROLLS IN ITS OWN BOX, as the payment table does (PaymentRows): beside the nav, a 1024 screen with the
  // sidebar open leaves the view ~490px, under the table's ~560px — without the box it ran past the page's edge. A phone
  // draws blocks, which wrap.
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

  // Each tab's pager over its own filtered page; a new pair, range or cut starts it over.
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
  const paymentPager = (testId: string) => (
    <GrowingPager
      page={paymentPage}
      onPageChange={setPaymentPage}
      hasNext={paymentsQuery.isPlaceholderData ? undefined : paymentPage * PAYMENT_PAGE_SIZE < paymentsTotal}
      resetKey={[counterpartyId, from, to, side].join("|")}
      pageSize={PAYMENT_PAGE_SIZE}
      testId={testId}
    />
  );

  // THE NAV'S ITEMS — the five views, each with its icon. The waiting count rides on *Pembayaran tim*, where those
  // payments are accepted (⚠ my spec, the-team-page-tabs-are-a-left-nav): the position row's `awaiting_confirmation` —
  // the read the request notice already makes, so the count costs no request of its own.
  const waiting = positionQuery.data?.awaitingConfirmation ?? 0;
  const views: NavSection<View>[] = [
    { key: "all", label: t("liabilityDetail.tabAll"), icon: ScrollText },
    { key: "receivable", label: t("liabilityDetail.tabReceivable"), icon: ArrowDownLeft },
    { key: "payable", label: t("liabilityDetail.tabPayable"), icon: ArrowUpRight },
    { key: "mine", label: t("liabilityDetail.tabMine"), icon: Send },
    { key: "team", label: t("liabilityDetail.tabTeam"), icon: Inbox, count: waiting },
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
  const paymentView = tab === "mine" || tab === "team";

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

  const notice = <PaymentRequestNotice request={positionQuery.data?.paymentRequest} teamId={current.teamId} counterpartyName={name} />;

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
          position, then the history: the date range over the chosen view. On a phone the chips above stand in for it.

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
          {/* The position, as the order list's cards: the net figure leading, its two gross sides beside it. */}
          <Stack gap="card">
            <PairSummary balance={balance} phone={phone} />
            {/* THE LIMIT THEY SET ON YOU — only when this team is the debtor on the pair, so the creditor's
                view is untouched (the-debtor-sees-the-limits-set-on-it). */}
            <LimitSetOnYou teamId={current.teamId} creditorId={counterpartyId} creditorName={name} />
            {/* THE LIMIT THIS TEAM SET ON THEM — the meter the Terms tab drew, kept on the page now that the limits live
                on Batas & Ketentuan (liability-is-its-own-menu-of-three). A box of no box of its own (`contents`): the
                narrow column's rule finds the meter's grid under it, and an absent meter leaves no gap. */}
            <Box display="contents" data-limit-meter>
              <LimitYouSet
                teamId={current.teamId}
                counterpartyId={counterpartyId}
                debt={balance > 0 ? balance : 0}
                mayEdit={writable && canSetLiabilityTerms(current.role)}
              />
            </Box>
          </Stack>
          {/* The position row carries no oldest-unsettled timestamp — LiabilityLogList returns only the
              balance, so "oldest unsettled N days" is omitted here (it lives on the list's position row). */}

          {/* Date range — OUTSIDE the views: one filter over whichever is open. On a phone it opens from the sheet
              (a-phone-filters-from-a-sheet), the history's title beside the Filter button. */}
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
              mounting): All and the two cuts draw the same entries, and each reads only when it is opened. Keyed by the
              view, so a switch is a new panel — the fade, and nothing of the last view left in it.
              ⚠ NO *Limit changes* AND NO *Terms* VIEW any more — both live on Kewajiban ▸ Batas & Ketentuan (owner B,
              liability-is-its-own-menu-of-three, reversing terms-live-on-the-pair-detail). The limit's meter stays above
              (LimitYouSet), linking there for those who may set it. */}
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
              {paymentView
                ? paymentTable(payments, EMPTY_KEY[tab], tab === "mine" ? "mine" : "other")
                : ledgerTable(EMPTY_KEY[tab])}
              {paymentView ? paymentPager(`liability-detail-${tab}-pager`) : entryPager(`liability-detail-${tab}-pager`)}
            </Stack>
          )}
        </Stack>
      </Grid>

      {/* ACCEPT PAYMENT — it posts to the ledger and is final, and it names the account the money
          landed in (a-team-payment-posts-on-accept), so it is a dialog with a field, not a yes/no. */}
      <AcceptPaymentDialog
        target={confirmTarget}
        onClose={() => setConfirmTarget(null)}
        teamId={current.teamId}
      />

      <RejectPaymentDialog
        target={rejectTarget}
        onClose={() => setRejectTarget(null)}
        teamId={current.teamId}
      />

      {/* CANCEL — it posts nothing, but the claim is closed for good and leaves the creditor's list, so it is confirmed
          (destructive actions always confirm), saying what stays: the balance, and the row in the history. */}
      <ConfirmDialog
        open={cancelTarget !== null}
        onOpenChange={(open) => !open && setCancelTarget(null)}
        title={t("liabilityDetail.cancelTitle")}
        message={t("liabilityDetail.cancelMessage", {
          amount: formatRupiah(cancelTarget?.amount ?? 0),
          name,
        })}
        confirmLabel={t("liabilityDetail.cancelConfirm")}
        dismissLabel={t("liabilityDetail.cancelKeep")}
        onConfirm={sendCancel}
      />

      {/* It posts nothing and blocks nothing, but it is SENT to another team — so it is confirmed, with what it says. */}
      <ConfirmDialog
        open={requestOpen}
        onOpenChange={setRequestOpen}
        title={t("liabilityDetail.requestTitle")}
        message={t("liabilityDetail.requestMessage", { name, amount: formatRupiah(balance > 0 ? balance : 0) })}
        confirmLabel={t("liabilityDetail.requestConfirm")}
        onConfirm={sendRequest}
      />

      <MakePaymentDialog
        open={recordOpen}
        onOpenChange={setRecordOpen}
        payerTeamId={current.teamId}
        creditor={{ teamId: counterpartyId, name }}
        sheet={phone}
      />
    </Stack>
  );
}
