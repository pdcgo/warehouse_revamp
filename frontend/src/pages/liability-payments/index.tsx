import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Badge, Box, Flex, Heading, Spacer, Stack, Tabs, Text } from "@chakra-ui/react";

import { rpcError } from "../../api/clients";
import { LiabilityPaymentSide, type LiabilityPayment } from "../../gen/warehouse/liability/v1/liability_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { AcceptPaymentDialog } from "../../features/liability/AcceptPaymentDialog";
import { PAYMENTS_PAGE_IDS, PaymentRows, counterpartyOf, type PaymentSideTab } from "../../features/liability/PaymentRows";
import { RejectPaymentDialog } from "../../features/liability/RejectPaymentDialog";
import {
  liabilityPeriod,
  useCancelPayment,
  useEveryTeamPayments,
  useLiabilityAwaiting,
} from "../../features/liability/queries";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { canCancelPayment, isTeamManager } from "../../lib/roles";
import { formatRupiah } from "../../lib/money";
import { dateRangeCodec, useUrlState } from "../../lib/urlState";
import { ALL_DATES, DateRangePicker, isAllDates, type DateRange } from "../../components/datetime/DateRangePicker";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { toaster } from "../../components/feedback/Toaster";
import { FilterBar, FilterField } from "../../components/chrome/FilterBar";
import { GrowingPager } from "../../components/chrome/GrowingPager";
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

// KEWAJIBAN ▸ PEMBAYARAN (/liability/payments) — the payments with EVERY team on one page (owner,
// liability-is-its-own-menu-of-three: *"payment have tab My Payment, and Other Team Payment"*; the prototype accepted,
// owner *"A"*).
//
//   Pembayaran  [Gudang Pusat]  [1 menunggu konfirmasi Anda]                         [ periode ▾ ]
//   ┌ Pembayaran Saya │ Pembayaran Tim Lain (1) ┐
//   Dicatat · Tim · Jumlah · Catatan · Bukti · Status · [Terima] [⋯]
//
// *My Payment* — what this team paid (side PAID); *Other Team Payment* — what other teams paid it (RECEIVED), the only
// ones it accepts or rejects. Each tab is the server's own page (`LiabilityPaymentList`, `counterparty_id = 0`), newest
// first; the period — the day each was recorded — narrows both and lives in the address. It opens on Other Team Payment
// while something waits there. A row opens the team page of its pair; the acts sit on the row (PaymentRows, the table
// the team page's payment tabs draw too). Recording a payment (*Bayar*) stays on the team page — it pays what this team
// owes THAT team. A phone gets each payment as a block and the period in the Filter sheet.
export function LiabilityPaymentsPage() {
  const { t } = useTranslation();
  const { current } = useTeam();
  const navigate = useNavigate();
  const phone = useIsMobile();
  const wide = useIsWide();

  const teamId = current?.teamId;

  // WHAT WAITS FOR THIS TEAM — the sidebar's count (the same read, one cache entry), on the tab and in the header.
  const awaiting = useLiabilityAwaiting(teamId, teamId !== undefined).data ?? 0;

  // The tab the reader picked; until they pick, the opening one — worked out again as the count arrives, so a page that
  // loads before its count still opens where the waiting payment is.
  const [picked, setPicked] = useState<PaymentSideTab | null>(null);
  const tab = picked ?? openingTab(awaiting);
  const side = tab === "other" ? LiabilityPaymentSide.RECEIVED : LiabilityPaymentSide.PAID;
  // THE PERIOD LIVES IN THE URL (a-lists-filters-live-in-the-url) — the day each payment was RECORDED, over both tabs.
  const [range, setRangeRaw] = useUrlState("range", ALL_DATES, dateRangeCodec);
  const [page, setPage] = useState(1);
  // A new period or a new tab is a new result set, so the pager starts again at page 1.
  const setRange = (next: DateRange) => {
    setRangeRaw(next);
    setPage(1);
  };
  const pick = (next: PaymentSideTab) => {
    setPicked(next);
    setPage(1);
  };
  const { from, to } = liabilityPeriod(range);

  const query = useEveryTeamPayments({ teamId, side, page, pageSize: PAGE_SIZE, from, to });
  // The kept rows may be the other tab's while this one loads — never drawn under this tab.
  const rows = query.data?.side === side ? query.data.payments : undefined;
  const total = query.data?.totalItems ?? 0;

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

  const [acceptTarget, setAcceptTarget] = useState<LiabilityPayment | null>(null);
  const [rejectTarget, setRejectTarget] = useState<LiabilityPayment | null>(null);
  const [cancelTarget, setCancelTarget] = useState<LiabilityPayment | null>(null);
  const cancelPayment = useCancelPayment();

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

  const period = phone ? (
    <Box>
      <FilterBar
        active={!isAllDates(range)}
        count={isAllDates(range) ? 0 : 1}
        onClear={() => setRange(ALL_DATES)}
        testId="liability-payments-filters"
      >
        <FilterField w="auto">
          <DateRangePicker value={range} onChange={setRange} testId="liability-payments-range" />
        </FilterField>
      </FilterBar>
    </Box>
  ) : (
    <DateRangePicker value={range} onChange={setRange} testId="liability-payments-range" />
  );

  const tabTrigger = phone ? { flexShrink: "0" } : {};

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
        {period}
      </Flex>

      {query.isError && (
        <Text color="error.fg" data-testid="liability-payments-error">
          {rpcError(query.error)}
        </Text>
      )}

      <Tabs.Root value={tab} onValueChange={(e) => pick(e.value as PaymentSideTab)} variant="line" lazyMount unmountOnExit>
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
          <Tabs.Indicator />
        </Tabs.List>

        {(["mine", "other"] as const).map((value) => (
          <Tabs.Content key={value} value={value} animationStyle="swap">
            <Stack gap="card" data-testid={`liability-payments-${value}`}>
              {rows === undefined ? (
                <ListSkeleton testId="liability-payments-loading" />
              ) : (
                // The kept rows dim while the next page, period or tab loads (HARD RULE 10).
                <RefreshOverlay busy={query.isFetching && !query.isPending}>
                  <PaymentRows
                    rows={rows}
                    tab={value}
                    teamId={readerTeamId}
                    emptyText={t(value === "mine" ? "liabilityPayments.emptyMine" : "liabilityPayments.emptyOther")}
                    team={{ nameOf, kindOf }}
                    mayDecide={mayDecide}
                    mayCancel={mayCancel}
                    wide={wide}
                    phone={phone}
                    onAccept={setAcceptTarget}
                    onReject={setRejectTarget}
                    onCancel={setCancelTarget}
                    onOpenTeam={(id) => navigate(`/liability/${id}`)}
                    ids={PAYMENTS_PAGE_IDS}
                  />
                </RefreshOverlay>
              )}
              <GrowingPager
                page={page}
                onPageChange={setPage}
                hasNext={query.isPlaceholderData ? undefined : page * PAGE_SIZE < total}
                resetKey={[readerTeamId, from, to, side].join("|")}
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
    </Stack>
  );
}
