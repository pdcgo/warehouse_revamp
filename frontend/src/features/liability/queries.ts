import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { liabilityClient, liabilityPaymentClient, liabilityTermsClient } from "../../api/clients";
import { key, listQuery } from "../../api/queryClient";
import {
  LiabilityLogDirection,
  LiabilityPaymentSide,
  LiabilityPaymentStatus,
} from "../../gen/warehouse/liability/v1/liability_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import {
  creditRowData,
  creditsFromByIds,
  logsFromList,
  logRowData,
  pairRowData,
  paymentsFromList,
  paymentRowData,
  positionRowData,
  positionsFromList,
  termsChangeRowData,
  termsChangesFromList,
  termsFromList,
  termsRowData,
  waitingFromList,
} from "./adapt";
import type { DateRange } from "../../components/datetime/DateRangePicker";
import { jakartaWindowOf } from "../../lib/jakartaDay";

// The Liability screens' reads (#185).
//
// Reads only, and that is the design rather than a stage of it: the ledger's WRITE path is a domain
// function called in-process, because nothing outside this system may assert that one team owes
// another. Payments (#188) and terms (#189) will add writes of their own — postings will not.

// A picked date range → the `yyyy-mm-dd` pair the Team Balance lists filter on (backlog #34); "" is an open end, and
// ALL_DATES is two of them. The server reads each day as a JAKARTA day (the-liability-day-is-the-jakarta-day).
//
// A RELATIVE range ("last 7 days") carries no dates, only the count — `jakartaWindowOf` resolves it against JAKARTA's
// today (backlog #37), so the days asked for are the server's days whatever the viewer's clock says.
export function liabilityPeriod(range: DateRange): { from: string; to: string } {
  return jakartaWindowOf(range);
}

// THE PAIR PAGE'S PREVIOUS ROWS, KEPT ONLY FOR THE SAME PAIR. A new tab, page or date range refines the same question,
// so the rows on screen stay while the next ones load (`listQuery`, HARD RULE 10) — but another pair is a different
// subject, and its rows (and its balance) must never be drawn under this pair's name for a beat.
function keepWithinPair(counterpartyId: bigint) {
  return <T>(previous: T | undefined, previousQuery: { queryKey: readonly unknown[] } | undefined): T | undefined => {
    const params = previousQuery?.queryKey[2] as { counterpartyId?: string } | undefined;

    return params?.counterpartyId === counterpartyId.toString() ? previous : undefined;
  };
}

// THE ROW FILTERS ARE THE SERVER'S (backlog #34): the search over the counterparty's name and code, its team type and
// "awaiting my confirmation" narrow BEFORE the page, so a match on page 2 is found and the pager counts the matches.
// They used to cut the 20 loaded rows here, which reported "no team found" while the team sat on page 2. The summary
// tiles still read the whole set — a search is not a scope (the-summary-is-tiles-on-the-list).
export function useLiabilityPositions(args: {
  teamId: bigint | undefined;
  page: number;
  pageSize: number;
  unsettledOnly: boolean;
  /** The search, already trimmed and debounced. */
  q?: string;
  counterpartyType?: TeamType;
  awaitingOnly?: boolean;
}) {
  const {
    teamId,
    page,
    pageSize,
    unsettledOnly,
    q = "",
    counterpartyType = TeamType.UNSPECIFIED,
    awaitingOnly = false,
  } = args;

  return useQuery({
    // ⚠ `listQuery` — a page turn or a filter flip REFINES THE SAME QUESTION, so the previous rows stay
    // on screen while the next ones load (HARD RULE 10). Without it the table tears down on every
    // interaction, which is strictly worse than the staleness it was replacing.
    ...listQuery,
    queryKey: key.liability(teamId, { page, pageSize, unsettledOnly, q, counterpartyType, awaitingOnly }),
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await liabilityClient.liabilityPositionList({
        teamId: teamId!,
        filter: { unsettledOnly, q, counterpartyType, awaitingOnly },
        dataRequest: positionRowData(),
        page: { page, limit: pageSize },
      });

      return {
        positions: positionsFromList(res.items, res.ids),
        totalItems: Number(res.pageInfo?.totalItems ?? 0n),
        awaitingConfirmation: res.awaitingConfirmation,
        // SUMMARIZE ALL BALANCE — computed by the SERVER over every counterparty
        // (the-summary-is-tiles-on-the-list). ⚠ Never re-derive these from `positions`: that is one
        // page, and reducing it is the exact bug these fields exist to retire.
        summary: {
          totalReceivable: res.totalReceivable,
          totalPayable: res.totalPayable,
          oldestCounterpartyId: res.oldestUnsettledCounterpartyId,
          oldestUnsettledAtUnix: res.oldestUnsettledAtUnix,
        },
      };
    },
  });
}

// THE MENU'S COUNT — payments waiting for THIS team to confirm, across every counterparty (owner,
// `the-sidebar-is-in-sections`). The response's `awaiting_confirmation` is whole-set — it ignores the page — so a
// one-row page carries it. Under `key.liability`, so recording, confirming or rejecting a payment refreshes it.
export function useLiabilityAwaiting(teamId: bigint | undefined, enabled: boolean) {
  return useQuery({
    queryKey: key.liability(teamId, { awaiting: true }),
    enabled: enabled && teamId !== undefined,
    queryFn: async () => {
      const res = await liabilityClient.liabilityPositionList({
        teamId: teamId!,
        filter: { unsettledOnly: false },
        dataRequest: positionRowData(),
        page: { page: 1, limit: 1 },
      });

      return res.awaitingConfirmation;
    },
  });
}

// ONE PAIR'S BALANCE LOG, one tab's cut of it (backlog #34): the period — `yyyy-mm-dd` Jakarta days, "" an open end —
// and the direction narrow on the SERVER before the page, so each tab reads its own page and its own count. Each row's
// *Balance after* is the server's stored running balance of the WHOLE ledger, and `balance` the pair's now, whatever
// the cut (the-team-balance-screens-are-accepted).
export function useLiabilityLogs(args: {
  teamId: bigint | undefined;
  counterpartyId: bigint;
  page: number;
  pageSize: number;
  from?: string;
  to?: string;
  direction?: LiabilityLogDirection;
}) {
  const {
    teamId,
    counterpartyId,
    page,
    pageSize,
    from = "",
    to = "",
    direction = LiabilityLogDirection.UNSPECIFIED,
  } = args;

  return useQuery({
    placeholderData: keepWithinPair(counterpartyId),
    queryKey: key.liability(teamId, {
      counterpartyId: counterpartyId.toString(),
      page,
      pageSize,
      from,
      to,
      direction,
    }),
    enabled: teamId !== undefined && counterpartyId > 0n,
    queryFn: async () => {
      const res = await liabilityClient.liabilityLogList({
        teamId: teamId!,
        filter: { counterpartyId, from, to, direction },
        dataRequest: logRowData(),
        page: { page, limit: pageSize },
      });

      return {
        entries: logsFromList(res.items, res.ids),
        // The cut these rows were read for — while the next tab's page loads, the kept rows are another cut's, and the
        // screen must not draw them under this tab.
        direction,
        balance: res.balance,
        totalItems: Number(res.pageInfo?.totalItems ?? 0n),
      };
    },
  });
}

// THE PAYMENTS WITH EVERY TEAM — Kewajiban ▸ Pembayaran (liability-is-its-own-menu-of-three): `counterparty_id = 0` lists
// every pair this team is on (payment_list.go), one SIDE per tab — My Payment (PAID) or Other Team Payment (RECEIVED) —
// the STATUS tab under it (each-payment-tab-splits-by-status: Semua is UNSPECIFIED, every status) and the period on the
// day each was recorded, all narrowed on the SERVER before the page, newest first — so each status tab is the server's
// own page and count, never a cut of the side's page.
//
// `listQuery` — a page turn, a period, a tab or a status refines the same question (HARD RULE 10). The kept rows can be
// another tab's or status's for a beat, so the answer carries the side and the status it was read for and the page draws
// only its own (as the team page's payment tabs do).
export function useEveryTeamPayments(args: {
  teamId: bigint | undefined;
  side: LiabilityPaymentSide;
  status?: LiabilityPaymentStatus;
  /**
   * THE TEAM FILTER (the-team-page-links-its-payments-to-pembayaran) — one other team's payments only, either side; 0n
   * is every team. The server's own `counterparty_id`, narrowing before the page.
   */
  counterpartyId?: bigint;
  page: number;
  pageSize: number;
  from?: string;
  to?: string;
}) {
  const {
    teamId,
    side,
    status = LiabilityPaymentStatus.UNSPECIFIED,
    counterpartyId = 0n,
    page,
    pageSize,
    from = "",
    to = "",
  } = args;

  return useQuery({
    ...listQuery,
    queryKey: key.liability(teamId, {
      payments: true,
      counterpartyId: counterpartyId === 0n ? "all" : counterpartyId.toString(),
      side,
      status,
      page,
      pageSize,
      from,
      to,
    }),
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await liabilityPaymentClient.liabilityPaymentList({
        teamId: teamId!,
        filter: { counterpartyId, awaitingMyConfirmation: false, from, to, side, status },
        dataRequest: paymentRowData(),
        page: { page, limit: pageSize },
      });

      return {
        payments: paymentsFromList(res.items, res.ids),
        side,
        status,
        counterpartyId,
        totalItems: Number(res.pageInfo?.totalItems ?? 0n),
      };
    },
  });
}

// THE TEAMS THIS TEAM TRADES WITH — Pembayaran's team filter offers them (the-team-page-links-its-payments-to-pembayaran:
// *"the teams this one has payments with"*). A payment is only ever recorded on a pair, so every team this one has a
// payment with is among its pairs — the position list's ids, every pair, square ones included, as one large first
// page. Only the ids: TeamSelect reads their names and types itself (`onlyTeamIds`). The plain default: a new pair (the
// first order with a new team) shows in the filter on the next read, and every liability write re-reads it. Asked only
// once the filter's list is first opened (`enabled`) — a filter most loads never touch reads nothing on load
// (a-slice-fixes-the-speed-regression-it-caused).
export function usePairTeams(teamId: bigint | undefined, enabled: boolean) {
  return useQuery({
    queryKey: key.liability(teamId, { pairTeams: true }),
    enabled: enabled && teamId !== undefined,
    queryFn: async (): Promise<bigint[]> => {
      const res = await liabilityClient.liabilityPositionList({
        teamId: teamId!,
        filter: { unsettledOnly: false },
        dataRequest: positionRowData(),
        page: { page: 1, limit: OWED_TEAMS_LIMIT },
      });

      return res.ids;
    },
  });
}

// The contract's ceiling on one page (CommonPagination.limit) — and TeamByIds's on the names that follow.
const OWED_TEAMS_LIMIT = 200;

/** A team this team OWES — its id and what it owes, in rupiah, a positive figure. */
export interface OwedPosition {
  teamId: bigint;
  owed: number;
}

// THE TEAMS THIS TEAM OWES — Buat Pembayaran's first field on Kewajiban ▸ Pembayaran (each-payment-tab-splits-by-status:
// *"only the teams this one owes, Utang Rp … beside each, from the server"*). `owed_only` narrows on the SERVER before
// the page, by the same rule LiabilityPaymentRecord refuses with — so a team owed is never cut off by a page of pairs
// that owe this team instead (HARD RULE 9). A picker's feed, read as one large first page. Each pair's balance is from
// this team's side, negative where it owes: what it owes is -balance.
//
// ⚠ THE PLAIN DEFAULT — neither `listQuery` nor `referenceQuery`: these figures are MONEY the person pays against, so
// they are never served five minutes old (useLiabilityCredit's reason), and the key carries the team, whose kept rows
// would be another team's debts.
export function useOwedTeams(teamId: bigint | undefined, enabled: boolean) {
  return useQuery({
    queryKey: key.liability(teamId, { owedTeams: true }),
    enabled: enabled && teamId !== undefined,
    queryFn: async (): Promise<OwedPosition[]> => {
      const res = await liabilityClient.liabilityPositionList({
        teamId: teamId!,
        filter: { owedOnly: true },
        dataRequest: positionRowData(),
        page: { page: 1, limit: OWED_TEAMS_LIMIT },
      });

      return positionsFromList(res.items, res.ids).map((p) => ({ teamId: p.counterpartyId, owed: -p.balance }));
    },
  });
}

// Record a payment YOU are sending — you are the payer, the counterparty is the creditor. NO ledger
// effect until they confirm it arrived (two-phase, #188). Every liability read is invalidated on
// success so the new pending row appears without a manual refetch.
export function useRecordPayment() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (args: {
      teamId: bigint;
      creditorTeamId: bigint;
      amount: number;
      note: string;
      // ⚠ AT LEAST ONE, and the server refuses without (a-payment-must-carry-proof). Each must
      // already be SHARED with the creditor — see useProofUpload, which does both.
      documentIds: string[];
      // *Paid from* — one of the payer's own active accounts (a-team-payment-posts-on-accept). The
      // server asks the financial accounts and refuses any other.
      fromAccountId: bigint;
    }) =>
      liabilityPaymentClient.liabilityPaymentRecord({
        teamId: args.teamId,
        creditorTeamId: args.creditorTeamId,
        amount: args.amount,
        note: args.note,
        documentIds: args.documentIds,
        fromAccountId: args.fromAccountId,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["liability"] });
    },
  });
}

// Confirm a payment the counterparty recorded — only the creditor (you) may, because only the
// creditor sees the money arrive. THIS is what posts the settling entry to the ledger, so it
// invalidates the entry reads as well as the payment reads.
export function useConfirmPayment() {
  const qc = useQueryClient();

  return useMutation({
    // `toAccountId` — *Received into*, one of the creditor's own active accounts. Accepting is final, so it
    // is required and never defaulted (a-team-payment-posts-on-accept).
    mutationFn: (args: { teamId: bigint; paymentId: bigint; toAccountId: bigint }) =>
      liabilityPaymentClient.liabilityPaymentConfirm({
        teamId: args.teamId,
        paymentId: args.paymentId,
        toAccountId: args.toAccountId,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["liability"] });
    },
  });
}

// Reject a payment the counterparty recorded — the `no` arm of `balance_context.md` §Payment Flow.
//
// ⚠ IT POSTS NOTHING, which is why it is a separate mutation from `useConfirmPayment` rather than a
// flag on it. Rejecting refuses a CLAIM that never reached the ledger; reversing undoes a
// CONFIRMATION that did. Sharing one hook would invite sharing one code path, and the two failures
// must not.
//
// It still invalidates every liability read: the row's status changes, and so does the creditor's
// awaiting-confirmation count and the nav badge that shows it.
export function useRejectPayment() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (args: { teamId: bigint; paymentId: bigint; reason: string }) =>
      liabilityPaymentClient.liabilityPaymentReject({
        teamId: args.teamId,
        paymentId: args.paymentId,
        reason: args.reason,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["liability"] });
    },
  });
}

// Cancel a payment THIS team recorded, while it is still pending (a-pending-payment-is-cancelled-by-its-selling-team) —
// the payer's own act, never the creditor's.
//
// ⚠ IT POSTS NOTHING, like a rejection: a pending claim never moved money. It still invalidates every liability read —
// the row's status changes, and the creditor's awaiting count and nav badge drop it.
export function useCancelPayment() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (args: { teamId: bigint; paymentId: bigint }) =>
      liabilityPaymentClient.liabilityPaymentCancel({
        teamId: args.teamId,
        paymentId: args.paymentId,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["liability"] });
    },
  });
}

// ─── the debtor's side of a limit ───────────────────────────────────────────────────────────────

// The contract's bound on one ask (LiabilityCreditByIdsFilter.ids).
const CREDIT_IDS_MAX = 50;

// THE LIMITS OTHER TEAMS SET ON THIS ONE (the-debtor-sees-the-limits-set-on-it) — for each creditor, the limit it
// set on `teamId`, the debt `teamId` already carries toward it, and the state. ONE call for every creditor, keyed by
// creditor id; it is the same reading the order create's credit check makes, so the form and the create agree.
//
// The ids are made distinct and sorted, so the same creditors in another order are one cache entry; 0 and the team
// itself are dropped, as the server drops them — a team owes nobody by trading with itself. Past the contract's 50 the
// rest are not asked, and their rows read as "could not read" rather than as unlimited.
//
// ⚠ THE PLAIN DEFAULT — neither `listQuery` nor `referenceQuery`, deliberately (HARD RULE 10).
//   - Not `referenceQuery`: these figures do not LABEL anything, they DECIDE — the next order is refused at the
//     limit. A five-minute-old debt is exactly the stale stock count the always-fresh rule exists to stop.
//   - Not `listQuery`: its kept rows would be the previous KEY's, and the key carries the team. Switching team would
//     put one team's debt to Gudang Pusat on another team's form, under the same creditor row — a different subject
//     rendered as this one. A creditor joining the order shows its row reading for a beat instead.
export function useLiabilityCredit(teamId: bigint | undefined, creditorIds: bigint[]) {
  const ids = [
    ...new Set(creditorIds.filter((id) => id > 0n && id !== teamId).map((id) => id.toString())),
  ]
    .sort()
    .slice(0, CREDIT_IDS_MAX);

  return useQuery({
    queryKey: key.liability(teamId, { credit: ids }),
    enabled: teamId !== undefined && ids.length > 0,
    queryFn: async () => {
      const res = await liabilityClient.liabilityCreditByIds({
        teamId: teamId!,
        filter: { ids: ids.map((id) => BigInt(id)) },
        dataRequest: creditRowData(),
      });

      return creditsFromByIds(res.items);
    },
  });
}

// ─── terms (#189) ───────────────────────────────────────────────────────────────────────────────

// Every row of terms this team has SET — one per debtor, plus the DEFAULT row at counterparty 0.
//
// `listQuery` because a page turn refines the same question. ⚠ The list is a creditor's own
// configuration, so it is small in practice and paginated anyway (HARD RULE 9) — "returns a list" is
// the bar, not "is currently large".
export function useLiabilityTerms(args: {
  teamId: bigint | undefined;
  page: number;
  pageSize: number;
}) {
  const { teamId, page, pageSize } = args;

  return useQuery({
    ...listQuery,
    queryKey: key.liability(teamId, { terms: true, page, pageSize }),
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await liabilityTermsClient.liabilityTermsList({
        teamId: teamId!,
        dataRequest: termsRowData(),
        page: { page, limit: pageSize },
      });

      return {
        terms: termsFromList(res.items, res.ids),
        totalItems: Number(res.pageInfo?.totalItems ?? 0n),
      };
    },
  });
}

// The change log for ONE pair, or for every pair when `counterpartyId` is undefined.
//
// ⚠ `counterpartyId` is `bigint | undefined`, NOT `0n` for "all" — 0 is the default row, a real
// counterparty here. Sending 0 asks for the default row's history and nothing else.
//
// `from` / `to` — the pair page's one date range, as `yyyy-mm-dd` Jakarta days on the day a limit CHANGED, narrowing on
// the server before the page (backlog #34). "" leaves that end open.
export function useTermsHistory(args: {
  teamId: bigint | undefined;
  counterpartyId: bigint | undefined;
  page: number;
  pageSize: number;
  from?: string;
  to?: string;
}) {
  const { teamId, counterpartyId, page, pageSize, from = "", to = "" } = args;

  return useQuery({
    ...listQuery,
    queryKey: key.liability(teamId, {
      termsHistory: true,
      counterpartyId: counterpartyId === undefined ? "all" : counterpartyId.toString(),
      page,
      pageSize,
      from,
      to,
    }),
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await liabilityTermsClient.liabilityTermsHistoryList({
        teamId: teamId!,
        filter: { counterpartyId, from, to },
        dataRequest: termsChangeRowData(),
        page: { page, limit: pageSize },
      });

      return {
        changes: termsChangesFromList(res.items, res.ids),
        totalItems: Number(res.pageInfo?.totalItems ?? 0n),
      };
    },
  });
}

// Set one pair's terms — a CREATE-OR-UPDATE on (team, counterparty).
//
// ⚠ `creditLimit: undefined` means UNLIMITED and `0` means NO CREDIT AT ALL. They are opposites, so
// the caller must pass `undefined` deliberately rather than letting a blank input coerce to zero —
// that coercion is the bug the whole optional field exists to prevent.
export function useSetTerms() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (args: {
      teamId: bigint;
      counterpartyId: bigint;
      creditLimit: number | undefined;
      reason: string;
    }) =>
      liabilityTermsClient.liabilityTermsSet({
        teamId: args.teamId,
        counterpartyId: args.counterpartyId,
        creditLimit: args.creditLimit,
        reason: args.reason,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["liability"] });
    },
  });
}

// Delete one pair's terms, dropping that debtor back to the default row — or, with no default, to
// charging nothing and allowing anything.
//
// ⚠ THIS IS HOW "UNLIMITED" IS EXPRESSED once a limit exists, which makes it the most consequential
// write in this service rather than a tidy-up. It RAISES the ceiling, so the screen confirms it.
export function useDeleteTerms() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (args: { teamId: bigint; counterpartyId: bigint; reason: string }) =>
      liabilityTermsClient.liabilityTermsDelete({
        teamId: args.teamId,
        counterpartyId: args.counterpartyId,
        reason: args.reason,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["liability"] });
    },
  });
}

// ─── the payment request (a-creditor-may-request-payment) ───────────────────────────────────────

// ONE PAIR'S POSITION — what the pair detail reads for the open payment request, either way. The list filtered to one
// counterparty, square pairs included: a request outlives nothing but a payment, and the screen must see it.
//
// THE SAME READ CARRIES THE PAIR'S WAITING PAYMENTS, both ways (the WAITING slice — the team page's two cards,
// the-team-page-links-its-payments-to-pembayaran): this team's own still waiting on the counterparty, and the
// counterparty's waiting on this team, each a count and a total the SERVER summed — never a sum of a loaded page. One
// request for the notice, the nav and both cards. Under `key.liability`, so a payment recorded, accepted, rejected or
// cancelled anywhere re-reads it.
//
// The plain default, not `listQuery`: the key carries the counterparty, and keeping the previous key's row would show
// one pair's request under another pair's name.
export function useLiabilityPosition(teamId: bigint | undefined, counterpartyId: bigint) {
  return useQuery({
    queryKey: key.liability(teamId, { position: counterpartyId.toString(), waiting: true }),
    enabled: teamId !== undefined && counterpartyId > 0n,
    queryFn: async () => {
      const res = await liabilityClient.liabilityPositionList({
        teamId: teamId!,
        filter: { counterpartyId, unsettledOnly: false },
        dataRequest: pairRowData(),
        page: { page: 1, limit: 1 },
      });

      const waiting = waitingFromList(res.items).get(counterpartyId.toString());

      return {
        position: positionsFromList(res.items, res.ids)[0] ?? null,
        // A pair the server has no row for (never traded) has nothing waiting either way.
        waiting: {
          mineCount: waiting?.mineCount ?? 0,
          mineAmount: waiting?.mineAmount ?? 0,
          theirsCount: waiting?.theirsCount ?? 0,
          theirsAmount: waiting?.theirsAmount ?? 0,
        },
      };
    },
  });
}

// ASK A DEBTOR TO PAY — a notice on its balance. It POSTS NOTHING and BLOCKS NOTHING; sending again replaces the request
// with the moment's figure. Every liability read is invalidated so both the pair and the list show it.
export function useRequestPayment() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (args: { teamId: bigint; debtorTeamId: bigint }) =>
      liabilityPaymentClient.liabilityPaymentRequestSend({
        teamId: args.teamId,
        debtorTeamId: args.debtorTeamId,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["liability"] });
    },
  });
}
