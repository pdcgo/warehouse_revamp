import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Flex, Heading, Spacer, Stack, Tabs, Text } from "@chakra-ui/react";
import { Plus } from "lucide-react";

import { rpcError } from "../../api/clients";
import { LiabilityPaymentSide, type LiabilityPayment } from "../../gen/warehouse/liability/v1/liability_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { AcceptPaymentDialog } from "../../features/liability/AcceptPaymentDialog";
import { MakePaymentDialog, type OwedTeam } from "../../features/liability/MakePaymentDialog";
import { PAYMENTS_PAGE_IDS, PaymentRows, counterpartyOf, type PaymentSideTab } from "../../features/liability/PaymentRows";
import {
  PAYMENT_STATUS_TABS,
  emptyKeyOf,
  paymentStatusTabCodec,
  statusOfTab,
  type PaymentStatusTab,
} from "../../features/liability/paymentStatusTabs";
import { RejectPaymentDialog } from "../../features/liability/RejectPaymentDialog";
import {
  liabilityPeriod,
  useCancelPayment,
  useEveryTeamPayments,
  useLiabilityAwaiting,
  useOwedTeams,
  usePairTeams,
} from "../../features/liability/queries";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { canCancelPayment, isTeamManager } from "../../lib/roles";
import { formatRupiah } from "../../lib/money";
import { dateRangeCodec, idCodec, nullableCodec, oneOfCodec, useUrlState } from "../../lib/urlState";
import { ALL_DATES, DateRangePicker, isAllDates, type DateRange } from "../../components/datetime/DateRangePicker";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { toaster } from "../../components/feedback/Toaster";
import { FilterBar, FilterField } from "../../components/chrome/FilterBar";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { HeaderActions } from "../../components/chrome/HeaderActions";
import { useIsMobile, useIsWide } from "../../layouts/shell";

const PAGE_SIZE = 50;

function teamKindKey(type: TeamType): string {
  switch (type) {
    case TeamType.WAREHOUSE:
      return "liability.kindWarehouse";
    case TeamType.SELLING:
      return "liability.kindSelling";
    default:
      return "liability.kindOther";
  }
}

/**
 * The tab the page opens on — ⚠ my spec (liability-is-its-own-menu-of-three): *Other Team Payment* while something waits
 * for this team to accept (the work the sidebar's count points at), else *My Payment*, the owner's first tab.
 */
export function openingTab(awaiting: number): PaymentSideTab {
  return awaiting > 0 ? "other" : "mine";
}

// `?tab=` — the outer tab the reader picked, or the one a link opened on (the team page's waiting cards and its Buat
// Pembayaran — the-team-page-links-its-payments-to-pembayaran); none until then, and the opening rule above decides.
const SIDE_TAB_CODEC = nullableCodec(oneOfCodec(["mine", "other"] as const));

// KEWAJIBAN ▸ PEMBAYARAN (/liability/payments) — the payments with EVERY team on one page (owner,
// liability-is-its-own-menu-of-three: *"payment have tab My Payment, and Other Team Payment"*; the prototype accepted,
// owner *"A"*), each tab split by status and *Buat Pembayaran* on My Payment (owner, each-payment-tab-splits-by-status;
// the #452 mock accepted as drawn, owner *"A"*).
//
//   Pembayaran  [Gudang Pusat]  [1 menunggu konfirmasi Anda]   [＋ Buat Pembayaran] [ Semua tim ▾ ] [ periode ▾ ]
//   ┏ Pembayaran Saya ┓ Pembayaran Tim Lain (1)      ← enclosed, so they never read as one more status tab (`?tab=`)
//   Semua · Menunggu · Diterima · Ditolak · Dibatalkan   ← the status tabs, in the address (`?status=`)
//   Dicatat · Tim · Jumlah · Catatan · Bukti · Status · [Terima] [⋯]
//
// *My Payment* — what this team paid (side PAID); *Other Team Payment* — what other teams paid it (RECEIVED), the only
// ones it accepts or rejects. Under each, the STATUS tabs — Semua (every status, the waiting ones too) · Diterima ·
// Ditolak · Dibatalkan. Each is the server's own page (`LiabilityPaymentList`, `counterparty_id = 0`, the side and the
// status), newest first; the period — the day each was recorded — narrows both and lives in the address, as the status
// does. It opens on Other Team Payment while something waits there. A row opens its payment's popup and its team's name
// the team page of its pair; the acts sit on the row (PaymentRows, the table the team page's payment tabs draw too).
// *Buat Pembayaran* records a payment this team sent, to one of the teams it owes (the server's list). A phone gets each
// payment as a block, the period in the Filter sheet, and the form as a bottom sheet.
export function LiabilityPaymentsPage() {
  const { t } = useTranslation();
  const { current } = useTeam();
  const phone = useIsMobile();
  const wide = useIsWide();

  const teamId = current?.teamId;

  // WHAT WAITS FOR THIS TEAM — the sidebar's count (the same read, one cache entry), on the tab and in the header.
  const awaiting = useLiabilityAwaiting(teamId, teamId !== undefined).data ?? 0;

  // The tab the reader picked — or a link opened on — kept in the address (`?tab=`, as the transfer list keeps Keluar ·
  // Masuk); until then, the opening one — worked out again as the count arrives, so a page that loads before its count
  // still opens where the waiting payment is.
  const [picked, setPicked] = useUrlState<PaymentSideTab | null>("tab", null, SIDE_TAB_CODEC);
  const tab = picked ?? openingTab(awaiting);
  const side = tab === "other" ? LiabilityPaymentSide.RECEIVED : LiabilityPaymentSide.PAID;
  // THE PERIOD LIVES IN THE URL (a-lists-filters-live-in-the-url) — the day each payment was RECORDED, over both tabs.
  const [range, setRangeRaw] = useUrlState("range", ALL_DATES, dateRangeCodec);
  // THE STATUS TAB lives there too (`?status=`, *Semua* written as none) — kept across the two tabs, as the transfer
  // list keeps its status tab across Keluar and Masuk (the-warehouses-transfers-are-one-line-with-two-tabs).
  const [status, setStatus] = useUrlState<PaymentStatusTab>("status", "all", paymentStatusTabCodec);
  // THE TEAM FILTER (the-team-page-links-its-payments-to-pembayaran: *"payment must have team filter"*) — one other
  // team's payments, either side, in the address (`?team=`, none = every team) and kept across the two tabs and the
  // status tabs; the team page's two waiting cards and its Buat Pembayaran open the page on it.
  const [team, setTeamRaw] = useUrlState("team", 0n, idCodec);
  const [page, setPage] = useState(1);
  // A new period, tab, status or team is a new result set, so the pager starts again at page 1.
  const setRange = (next: DateRange) => {
    setRangeRaw(next);
    setPage(1);
  };
  const pick = (next: PaymentSideTab) => {
    setPicked(next);
    setPage(1);
  };
  const pickStatus = (next: PaymentStatusTab) => {
    setStatus(next);
    setPage(1);
  };
  const setTeam = (next: bigint) => {
    setTeamRaw(next);
    setPage(1);
  };
  const { from, to } = liabilityPeriod(range);

  // EACH STATUS TAB IS THE SERVER'S OWN PAGE (each-payment-tab-splits-by-status: *"on the server — a status filter on the
  // payment list"*) — Semua asks for every status; the team narrows on the server too (`counterparty_id`).
  const statusFilter = statusOfTab(status);
  const query = useEveryTeamPayments({
    teamId,
    side,
    status: statusFilter,
    counterpartyId: team,
    page,
    pageSize: PAGE_SIZE,
    from,
    to,
  });
  // The kept rows may be another tab's, status's or team's while this one loads — never drawn under this one.
  const rows =
    query.data?.side === side && query.data.status === statusFilter && query.data.counterpartyId === team
      ? query.data.payments
      : undefined;
  const total = query.data?.totalItems ?? 0;

  // THE TEAM FILTER'S TEAMS — this team's pairs (every team it has a payment with is among them), read only once the
  // list is first opened: a filter most loads never touch reads nothing on load (a-slice-fixes-the-speed-regression-
  // it-caused). Until then the field knows only the team in the address, named by the rows' own team read.
  const [teamListWanted, setTeamListWanted] = useState(false);
  const pairTeams = usePairTeams(teamId, teamListWanted).data;
  const offeredTeams = pairTeams ?? (teamListWanted ? null : team > 0n ? [team] : null);

  // Every other team on these rows, named in one batch (useTeamsByIds — #142).
  const ids = useMemo(
    () => (teamId === undefined ? [] : [...new Set((rows ?? []).map((p) => counterpartyOf(p, teamId)))]),
    [rows, teamId],
  );
  const teams = useTeamsByIds({ ids }).data ?? {};
  const nameOf = (id: bigint) => teams[id.toString()]?.name ?? t("liability.teamFallback", { id: id.toString() });
  const kindOf = (id: bigint) => {
    const team = teams[id.toString()];
    return team ? t(teamKindKey(team.type)) : undefined;
  };

  // BUAT PEMBAYARAN'S TEAMS — the teams this team owes, from the server (`owed_only`), each named through the same team
  // lookup as the rows. Only a manager records a payment (LiabilityPaymentRecord's role set), never while the admin team
  // monitors — so only they read them. Undefined while either read is out: the button waits, off, with no line.
  const mayRecord = current ? canWrite(current) && isTeamManager(current.role) : false;
  const owed = useOwedTeams(teamId, mayRecord).data;
  const owedIds = useMemo(() => (owed ?? []).map((o) => o.teamId), [owed]);
  const owedNames = useTeamsByIds({ ids: owedIds });
  const owedNamed = owedNames.data;
  const owedNamesPending = owedIds.length > 0 && owedNames.isPending;
  const owedTeams = useMemo((): OwedTeam[] | undefined => {
    if (owed === undefined || owedNamesPending) return undefined;

    return owed.map((o) => {
      const team = owedNamed?.[o.teamId.toString()];

      return {
        teamId: o.teamId,
        name: team?.name ?? t("liability.teamFallback", { id: o.teamId.toString() }),
        owed: o.owed,
      };
    });
  }, [owed, owedNamed, owedNamesPending, t]);

  const [acceptTarget, setAcceptTarget] = useState<LiabilityPayment | null>(null);
  const [rejectTarget, setRejectTarget] = useState<LiabilityPayment | null>(null);
  const [cancelTarget, setCancelTarget] = useState<LiabilityPayment | null>(null);
  const cancelPayment = useCancelPayment();
  const [addOpen, setAddOpen] = useState(false);

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("liabilityPayments.title")}</Heading>
        <Text color="fg.muted">{t("liability.selectTeamView")}</Text>
      </Stack>
    );
  }

  const readerTeamId = current.teamId;
  const writable = canWrite(current);
  // Accept and reject are the creditor's managers' (the payment RPCs' role set); never while the admin team monitors.
  const mayDecide = writable && isTeamManager(current.role);
  // Cancel — the paying SELLING team's Owner and Admin (a-pending-payment-is-cancelled-by-its-selling-team).
  const mayCancel = writable && canCancelPayment(current.role, current.teamType);

  // The payer takes its claim back. Nothing posts, so every balance stays; the row stays in the history, marked.
  async function sendCancel() {
    if (!cancelTarget) return;

    try {
      await cancelPayment.mutateAsync({ teamId: readerTeamId, paymentId: cancelTarget.id });
      toaster.create({ type: "success", title: t("liabilityDetail.cancelDone") });
    } catch (err) {
      toaster.create({ type: "error", title: t("liabilityDetail.cancelFailed"), description: rpcError(err) });
    }
  }

  // THE TEAM FILTER — the shared TeamSelect (the-liability-popups-pick-a-team-with-team-select) over this team's pairs,
  // beside the period; its × goes back to every team.
  const teamFilter = (
    <FilterField w="18rem" testId="liability-payments-filter-team-field">
      <TeamSelect
        value={team > 0n ? team : undefined}
        onChange={setTeam}
        placeholder={t("liabilityPayments.teamAll")}
        onlyTeamIds={offeredTeams}
        onOpen={() => setTeamListWanted(true)}
        testId="liability-payments-filter-team"
      />
    </FilterField>
  );

  const period = phone ? (
    <Box>
      <FilterBar
        active={!isAllDates(range) || team > 0n}
        count={(isAllDates(range) ? 0 : 1) + (team > 0n ? 1 : 0)}
        onClear={() => {
          setRange(ALL_DATES);
          setTeam(0n);
        }}
        testId="liability-payments-filters"
      >
        {teamFilter}
        <FilterField w="auto">
          <DateRangePicker value={range} onChange={setRange} testId="liability-payments-range" />
        </FilterField>
      </FilterBar>
    </Box>
  ) : (
    <>
      {teamFilter}
      <DateRangePicker value={range} onChange={setRange} testId="liability-payments-range" />
    </>
  );

  const tabTrigger = phone ? { flexShrink: "0" } : {};

  // BUAT PEMBAYARAN, on My Payment only: this team records a payment it sent (each-payment-tab-splits-by-status's 🔄 —
  // the owner's *"create payment"*). Only a manager (LiabilityPaymentRecord's role set), never while the admin team
  // monitors. While the teams it owes load the button waits, off, with no line; a team that owes nobody sees it off, with
  // its line saying why.
  const mayAdd = tab === "mine" && mayRecord;
  const owesNobody = owedTeams !== undefined && owedTeams.length === 0;
  const addAction = mayAdd && (
    <HeaderActions
      menuLabel={t("common.actions")}
      actions={[
        {
          id: "add",
          label: t("liabilityDetail.makePayment"),
          icon: Plus,
          primary: true,
          disabled: owedTeams === undefined || owesNobody,
          testId: "liability-payments-add",
          onClick: () => setAddOpen(true),
        },
      ]}
    />
  );
  const owesNobodyLine = mayAdd && owesNobody && (
    <Text fontSize="sm" color="fg.muted" data-testid="liability-payments-add-none">
      {t("liabilityPayments.addNothingOwed")}
    </Text>
  );

  // THE STATUS TABS, under whichever of the two tabs is open: *Semua* first and the default, then the three outcomes. No
  // count of their own. On a phone the row slides sideways and a tab never shrinks (the transfer list's status row).
  const statusRow = (value: PaymentSideTab) => (
    <Tabs.Root value={status} onValueChange={(e) => pickStatus(e.value as PaymentStatusTab)} variant="line">
      <Tabs.List
        aria-label={t("liabilityPayments.statusTabs")}
        overflowX="auto"
        overflowY="hidden"
        {...(phone ? { flexWrap: "nowrap", css: { scrollbarWidth: "none" } } : {})}
        data-testid={`liability-payments-${value}-status-tabs`}
      >
        {PAYMENT_STATUS_TABS.map((item) => (
          <Tabs.Trigger
            key={item.value}
            value={item.value}
            {...tabTrigger}
            data-testid={`liability-payments-status-${item.value}`}
          >
            {t(item.labelKey)}
          </Tabs.Trigger>
        ))}
        <Tabs.Indicator />
      </Tabs.List>
    </Tabs.Root>
  );

  return (
    // The page arrives — a fade and a short rise (`motion-is-small-quick-and-shared`).
    <Stack gap="section" animationStyle="enter" data-testid="liability-payments-page" data-layout={phone ? "phone" : undefined}>
      <Flex align="center" gap="card" wrap={phone ? "nowrap" : "wrap"}>
        <Heading size="md">{t("liabilityPayments.title")}</Heading>
        <Badge colorPalette="brand" {...(phone ? { minW: "0", truncate: true } : {})}>
          {current.teamName}
        </Badge>
        {awaiting > 0 && !phone && (
          <Badge colorPalette="purple" data-testid="liability-payments-awaiting">
            {t("liability.awaitingNav", { count: awaiting })}
          </Badge>
        )}
        <Spacer />
        {!phone && owesNobodyLine}
        {addAction}
        {period}
      </Flex>
      {phone && owesNobodyLine}

      {query.isError && (
        <Text color="error.fg" data-testid="liability-payments-error">
          {rpcError(query.error)}
        </Text>
      )}

      {/* The two tabs — ENCLOSED, the status tabs sitting under them, so they never read as one more status tab (the
          transfer list's Keluar · Masuk over its status row, the-warehouses-transfers-are-one-line-with-two-tabs). On a
          phone each keeps its width in one row — *Pembayaran Tim Lain* and its count would wrap in half a phone. */}
      <Tabs.Root value={tab} onValueChange={(e) => pick(e.value as PaymentSideTab)} variant="enclosed" lazyMount unmountOnExit>
        <Tabs.List {...(phone ? { overflowX: "auto", flexWrap: "nowrap", css: { scrollbarWidth: "none" } } : {})}>
          <Tabs.Trigger value="mine" {...tabTrigger} data-testid="liability-payments-tab-mine">
            {t("liabilityPayments.tabMine")}
          </Tabs.Trigger>
          <Tabs.Trigger value="other" {...tabTrigger} data-testid="liability-payments-tab-other">
            {t("liabilityPayments.tabOther")}
            {/* What waits for this team — the sidebar's count, on the tab it is answered in. */}
            {awaiting > 0 && (
              <Badge size="sm" variant="solid" rounded="full" colorPalette="brand" data-testid="liability-payments-tab-other-count">
                {awaiting}
              </Badge>
            )}
          </Tabs.Trigger>
        </Tabs.List>

        {(["mine", "other"] as const).map((value) => (
          <Tabs.Content key={value} value={value} animationStyle="swap">
            <Stack gap="card" data-testid={`liability-payments-${value}`}>
              {statusRow(value)}
              {rows === undefined ? (
                <ListSkeleton testId="liability-payments-loading" />
              ) : (
                // The kept rows dim while the next page, period or tab loads (HARD RULE 10).
                <RefreshOverlay busy={query.isFetching && !query.isPending}>
                  <PaymentRows
                    rows={rows}
                    tab={value}
                    teamId={readerTeamId}
                    // Each status tab empty in its own words; *Semua* keeps the tab's own line.
                    emptyText={t(emptyKeyOf(value, status))}
                    team={{ nameOf, kindOf }}
                    mayDecide={mayDecide}
                    mayCancel={mayCancel}
                    wide={wide}
                    phone={phone}
                    onAccept={setAcceptTarget}
                    onReject={setRejectTarget}
                    onCancel={setCancelTarget}
                    ids={PAYMENTS_PAGE_IDS}
                  />
                </RefreshOverlay>
              )}
              <GrowingPager
                page={page}
                onPageChange={setPage}
                hasNext={query.isPlaceholderData ? undefined : page * PAGE_SIZE < total}
                resetKey={[readerTeamId, from, to, side, status, team].join("|")}
                pageSize={PAGE_SIZE}
                testId={`liability-payments-${value}-pager`}
              />
            </Stack>
          </Tabs.Content>
        ))}
      </Tabs.Root>

      {/* The team page's dialogs, shared (features/liability): accepting posts and names the account it landed in;
          rejecting asks why; cancelling is confirmed, saying what stays. */}
      <AcceptPaymentDialog target={acceptTarget} onClose={() => setAcceptTarget(null)} teamId={readerTeamId} />
      <RejectPaymentDialog target={rejectTarget} onClose={() => setRejectTarget(null)} teamId={readerTeamId} />
      <ConfirmDialog
        open={cancelTarget !== null}
        onOpenChange={(open) => !open && setCancelTarget(null)}
        title={t("liabilityDetail.cancelTitle")}
        message={t("liabilityDetail.cancelMessage", {
          amount: formatRupiah(cancelTarget?.amount ?? 0),
          name: cancelTarget ? nameOf(cancelTarget.creditorTeamId) : "",
        })}
        confirmLabel={t("liabilityDetail.cancelConfirm")}
        dismissLabel={t("liabilityDetail.cancelKeep")}
        onConfirm={sendCancel}
      />

      {/* BUAT PEMBAYARAN: the team page's own payment form (features/liability, one component), its first field the team.
          Recorded, it waits at the top of *Semua* — the form's mutation re-reads every liability read, this list among
          them — so the page goes there and says so. A phone gets it as a bottom sheet. */}
      {mayRecord && owedTeams && (
        <MakePaymentDialog
          open={addOpen}
          onOpenChange={setAddOpen}
          payerTeamId={readerTeamId}
          owedTeams={owedTeams}
          sheet={phone}
          onRecorded={(paid) => {
            pickStatus("all");
            // A team filter on ANOTHER team would hide the new payment: it moves to the team just paid (⚠ my spec,
            // the-team-page-links-its-payments-to-pembayaran — the team page's landing does the same).
            if (team > 0n && team !== paid.teamId) setTeam(paid.teamId);
            toaster.create({ type: "success", title: t("liabilityPayments.addDone", { name: paid.name }) });
          }}
        />
      )}
    </Stack>
  );
}
