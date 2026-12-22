import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

// ── Kewajiban ▸ Pembayaran, opened on ONE team's payments ─────────────────────────────────────────────────────────────
//
// Since #458 (docs/technical/balance/team_balance_design_decision.md#the-team-page-links-its-payments-to-pembayaran) the
// team page (/liability/:id) lists no payment: its *My payment history* / *Team payment history* items, their rows and
// their Accept / Reject / Cancel are gone, and every payment is read and decided on Pembayaran (/liability/payments),
// filtered by the team (`?team=`, LiabilityPaymentListFilter.counterparty_id). A spec that read a pair's payments on the
// team page reads them here: `mine` = the payments this team made to `teamId` (My Payment), `other` = the ones `teamId`
// made to this team (Other Team Payment). The rows carry Pembayaran's ids (PAYMENTS_PAGE_IDS in
// frontend/src/features/liability/PaymentRows.tsx): `liability-payments-row|status|by|reason|step|actions|accept|
// reject|cancel-<id>`; a row's proof links keep `liability-detail-proof-<doc>` (PaymentProof.tsx).

export type PaymentSide = "mine" | "other";
export type PaymentStatusTab = "all" | "waiting" | "accepted" | "rejected" | "cancelled";

// A payment's row on Pembayaran — its ⋯ menu carries `liability-payments-row-menu-<id>`, so it is left out.
export const PAYMENT_ROWS = '[data-testid^="liability-payments-row-"]:not([data-testid^="liability-payments-row-menu-"])';

export const paymentRows = (list: Locator) => list.locator(PAYMENT_ROWS);

// Where the team page's waiting cards (and its Make Payment) land: the side, the *Pending* (Menunggu) status tab, the
// team — `waitingPaymentsHref` in pages/liability-detail/components/WaitingCards.tsx.
export const paymentsUrl = (side: PaymentSide, teamId: string, status?: PaymentStatusTab) => {
  const query = new URLSearchParams({ tab: side });
  if (status && status !== "all") query.set("status", status);
  query.set("team", teamId);

  return `/liability/payments?${query.toString()}`;
};

// Pembayaran on `side`, filtered by `teamId` (and a status tab, when given) — returns the side's list once it has drawn
// a row or its empty line, so a `toHaveCount(0)` read after it is never a read of a list still on its way.
export async function openPayments(page: Page, side: PaymentSide, teamId: string, status?: PaymentStatusTab): Promise<Locator> {
  await page.goto(paymentsUrl(side, teamId, status));
  await expect(page.getByTestId("liability-payments-page")).toBeVisible();
  await expect(page.getByTestId(`liability-payments-tab-${side}`)).toHaveAttribute("aria-selected", "true");
  const list = page.getByTestId(`liability-payments-${side}`);
  await expect(list.locator(`${PAYMENT_ROWS}, [data-testid="liability-payments-empty"]`).first()).toBeVisible();

  return list;
}
