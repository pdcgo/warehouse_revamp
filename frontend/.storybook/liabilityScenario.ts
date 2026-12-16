import type {
  LiabilityLogListFilter,
  LiabilityPaymentListFilter,
  LiabilityPositionListFilter,
  LiabilityTermsHistoryListFilter,
} from "../src/gen/warehouse/liability/v1/liability_pb";

// THE TEAM BALANCE LISTS' REQUESTS, as the stub received them (backlog #34). The search, the team type, "awaiting only",
// the date range and each tab's direction or side are the SERVER's filters now, applied before the page — so a story's
// play() asserts the screen SENT them, not only that the rows narrowed. Its own module, beside sessionScenario, so a
// story imports it without pulling the whole stub transport into the app's type check. Reset per story
// (stubTransport's resetLiabilityPayments, from preview.tsx).
export const liabilityListCalls = {
  positions: [] as (LiabilityPositionListFilter | undefined)[],
  logs: [] as (LiabilityLogListFilter | undefined)[],
  payments: [] as (LiabilityPaymentListFilter | undefined)[],
  termsHistory: [] as (LiabilityTermsHistoryListFilter | undefined)[],
};

// A PAYMENT'S STATUS AS A STORY NEEDS IT before the page reads (a-pending-payment-is-cancelled-by-its-selling-team): the
// creditor's view of a claim its payer already cancelled, or a warehouse's own pending payment. Keyed by payment id;
// the stub applies it on its next payment call and empties it — set it in a story's `beforeEach`, which runs after
// preview.tsx's reset. Statuses are LiabilityPaymentStatus numbers (1 pending · 2 accepted · 4 rejected · 5 cancelled).
//
// `extra` — payments between pairs the fixtures do not hold (Gudang Pusat ↔ Kenanga, Melati ↔ Kenanga…), for Kewajiban ▸
// Pembayaran's every-team list (liability-is-its-own-menu-of-three). Added on the stub's next payment call, then emptied.
// ⚠ None may be a pending payment TO the team a story reads as: the sidebar's count is asked before any payment call.
export type ScenarioPayment = {
  id: bigint;
  payerTeamId: bigint;
  creditorTeamId: bigint;
  amount: number;
  status: number;
  note: string;
  recordedBy: bigint;
  recordedIsOverride: boolean;
  confirmedBy: bigint;
  createdAtUnix: bigint;
  confirmedAtUnix: bigint;
  documentIds: string[];
  reason: string;
  fromAccountId: bigint;
  toAccountId: bigint;
  // Who decided it and when, for EVERY decision (a-payment-opens-in-a-popup) — absent while it waits, and on a payment
  // decided before the stamp existed (served as 0).
  decidedBy?: bigint;
  decidedAtUnix?: bigint;
  decidedIsOverride?: boolean;
  // *Paid from* by name and number, when the story names an account the fixtures do not hold — else the stub reads them
  // from the financial account fixtures by `fromAccountId`, as LiabilityPaymentList reads financial_account_service.
  fromAccountName?: string;
  fromAccountNumber?: string;
};
export const liabilityPaymentScenario = {
  statusOf: {} as Record<string, number>,
  extra: [] as ScenarioPayment[],
};

// A TEAM'S OWN PAIRS AS A STORY NEEDS THEM (docs/acceptances/balance payment 9, position 3 and 8): the fixtures hold
// Gudang Pusat's (11) pairs only, and every other team reads its mirror — so a warehouse that owes a selling team after
// an overpayment, or a selling team another selling team owes, cannot be drawn from them. `positionsOf` replaces the
// rows LiabilityPositionList answers that team (and the pair page's balance with them); `termsOf` adds the limits that
// team set to its LiabilityTermsList. Keyed by team id; set in a story's `beforeEach`, reset per story.
export type ScenarioPosition = {
  counterpartyId: bigint;
  balance: number;
  oldestUnsettledAtUnix: bigint;
  awaitingConfirmation: number;
};
export type ScenarioTerms = { teamId: bigint; counterpartyId: bigint; creditLimit: number | undefined; reason: string };
export const liabilityPairScenario = {
  positionsOf: {} as Record<string, ScenarioPosition[]>,
  termsOf: {} as Record<string, ScenarioTerms[]>,
};

export function resetLiabilityListCalls() {
  liabilityListCalls.positions = [];
  liabilityListCalls.logs = [];
  liabilityListCalls.payments = [];
  liabilityListCalls.termsHistory = [];
  liabilityPaymentScenario.statusOf = {};
  liabilityPaymentScenario.extra = [];
  liabilityPairScenario.positionsOf = {};
  liabilityPairScenario.termsOf = {};
}
