import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asAdminTeam, asRole } from "../../../../.storybook/sessionScenario";
import { liabilityPaymentScenario } from "../../../../.storybook/liabilityScenario";
import { openRowMenu, pickRowMenuItem } from "../../../components/chrome/rowMenuStory";
import { toastSays } from "../../../components/feedback/toastStory";
import { toaster } from "../../../components/feedback/Toaster";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { LiabilityPaymentsPage } from "../index";
import { AtPayments, GUDANG_PUSAT, MELATI, ROWS_META, listedAt, openPopup, rowIds } from "./kit";

// KEWAJIBAN ▸ PEMBAYARAN — THE ROWS: the Team column, the row's step and ⋯ (Accept · Reject on a payment waiting for this
// team, Cancel on its own pending one), who may act, the row's click and its team's link. Gudang Pusat's Owner reads
// the fixtures' three payments and the kit's OTHER_PAIRS (704–707).

const meta = {
  title: "Pages/Every Team/Liability/Payments/Rows",
  component: LiabilityPaymentsPage,
  render: () => <AtPayments />,
  ...ROWS_META,
} satisfies Meta<typeof LiabilityPaymentsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** …its ⋯: *Accept Payment*, then *Reject Payment* — never Cancel, it is not this team's payment to take back. */
export const TheWaitingRowsMenu: Story = {
  name: "The waiting row's menu",
  play: async ({ canvasElement }) => {
    const canvas = await listedAt(canvasElement, 602);

    const { menu } = await openRowMenu(canvas.getByTestId("liability-payments-row-602"), "liability-payments-row-menu-602");
    await expect(within(menu).getByTestId("liability-payments-accept-602")).toBeVisible();
    await expect(within(menu).getByTestId("liability-payments-reject-602")).toBeVisible();
    await expect(within(menu).queryByTestId("liability-payments-cancel-602")).toBeNull();
  },
};

/** *Accept* opens the team page's own Accept dialog — the account the money landed in, then final. */
export const AcceptOpensTheAcceptDialog: Story = {
  name: "Accept opens the accept dialog",
  play: async ({ canvasElement }) => {
    const canvas = await listedAt(canvasElement, 602);

    await userEvent.click(canvas.getByTestId("liability-payments-step-602"));
    await waitFor(() => expect(screen.getByTestId("liability-detail-confirm-submit")).toBeVisible());
    // The step's click stops at the step — the row's popup stays shut.
    await expect(screen.queryByTestId("payment-detail")).toBeNull();
  },
};

/** *Reject* from the ⋯ opens the reject dialog — the reason the payer will read. */
export const RejectOpensTheRejectDialog: Story = {
  name: "Reject opens the reject dialog",
  play: async ({ canvasElement }) => {
    const canvas = await listedAt(canvasElement, 602);

    const { menu } = await openRowMenu(canvas.getByTestId("liability-payments-row-602"), "liability-payments-row-menu-602");
    await pickRowMenuItem(menu, "liability-payments-reject-602");
    await waitFor(() => expect(screen.getByTestId("liability-detail-reject-submit")).toBeVisible());
  },
};

/**
 * A ROW OPENS ITS PAYMENT'S POPUP (a-payment-opens-in-a-popup — it opened the team page before); the row's TEAM NAME is
 * the link to the team page of its pair, and its click opens the team page, never the popup.
 */
export const TheTeamNameOpensItsTeamPage: Story = {
  name: "A row opens its popup, its team name the team page",
  play: async ({ canvasElement }) => {
    const canvas = await listedAt(canvasElement, 602);

    const layer = await openPopup(canvas.getByTestId("liability-payments-status-705"));
    await expect(within(layer).getByTestId("payment-detail-amount")).toHaveTextContent("1.000.000");
    await expect(canvas.queryByTestId("at-pair-detail")).toBeNull();
    await userEvent.click(within(layer).getByTestId("payment-detail-close"));
    await waitFor(() => expect(screen.queryByTestId("payment-detail")).toBeNull());

    const link = canvas.getByTestId("liability-payments-team-705");
    await expect(link.tagName).toBe("A");
    // The link's click stops at the link — held back from navigating once, it opens no popup either.
    link.addEventListener("click", (e) => e.preventDefault(), { once: true });
    await userEvent.click(link);
    // A beat for a popup that would open — then none is there.
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(screen.queryByTestId("payment-detail")).toBeNull();
    await expect(canvas.queryByTestId("at-pair-detail")).toBeNull();

    await userEvent.click(link);
    await expect(await canvas.findByTestId("at-pair-detail")).toBeInTheDocument();
    await expect(screen.queryByTestId("payment-detail")).toBeNull();
  },
};

/** *My Payment*: what Gudang Pusat paid every team — its pending one to Kenanga waits there, with nothing to take back. */
export const AWarehousesOwnPayments: Story = {
  name: "Warehouse — my payment",
  play: async ({ canvasElement }) => {
    const canvas = await listedAt(canvasElement, 602);

    await userEvent.click(canvas.getByTestId("liability-payments-tab-mine"));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["704", "601"]));
    await expect(canvas.getByTestId("liability-payments-status-704")).toHaveTextContent("Pending");
    await expect(canvas.queryByTestId("liability-payments-actions-704")).toBeNull();
    await expect(canvas.queryByTestId("liability-payments-step-704")).toBeNull();
  },
};

/**
 * A SELLING TEAM, NOTHING WAITING: it opens on *My Payment* — what it paid every team — and its own pending payment's ⋯
 * holds *Cancel Payment* (a selling team's Owner and Admin take a pending claim back); confirmed, the row reads Cancelled.
 */
export const ASellingTeamCancelsItsPendingPayment: Story = {
  name: "Selling — cancel the pending one",
  beforeEach: () => {
    asTeam(MELATI)();
    asRole(Role.SELLING_OWNER)();
    toaster.remove();
  },
  play: async ({ canvasElement }) => {
    const canvas = await listedAt(canvasElement, 602);

    await expect(canvas.getByTestId("liability-payments-tab-mine")).toHaveAttribute("aria-selected", "true");
    await expect(canvas.queryByTestId("liability-payments-tab-other-count")).toBeNull();
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["707", "603", "602"]));
    // Its own payment carries no step — taking it back is not the next step, it is in the ⋯.
    await expect(canvas.queryByTestId("liability-payments-step-602")).toBeNull();

    const { menu } = await openRowMenu(canvas.getByTestId("liability-payments-row-602"), "liability-payments-row-menu-602");
    await expect(within(menu).queryByTestId("liability-payments-accept-602")).toBeNull();
    await pickRowMenuItem(menu, "liability-payments-cancel-602");
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);
    await toastSays("Payment cancelled");

    await waitFor(() => expect(canvas.getByTestId("liability-payments-status-602")).toHaveTextContent("Cancelled"));
    await waitFor(() => expect(canvas.queryByTestId("liability-payments-actions-602")).toBeNull());
  },
};

/** A selling team's CS reads the payments and is offered nothing on them. */
export const ASellingCsReadsOnly: Story = {
  name: "Selling CS — reads only",
  beforeEach: () => {
    asTeam(MELATI)();
    asRole(Role.SELLING_CS)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await listedAt(canvasElement, 602);

    await expect(canvas.queryByTestId("liability-payments-actions-602")).toBeNull();
  },
};

/** AN EMPTY TAB says so with the list's hint — Toko Anggrek (15) has paid nobody and been paid by nobody. */
export const AnEmptyTab: Story = {
  name: "Selling — an empty tab",
  beforeEach: () => {
    asTeam(15n)();
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("liability-payments-empty", {}, { timeout: 5000 })).toHaveTextContent(
      "You have not recorded a payment in this range.",
    );
    await expect(canvas.getByTestId("liability-payments-tab-mine")).toHaveAttribute("aria-selected", "true");
  },
};

/** Between 1024 and 1440 the step leaves the row — the ⋯ alone holds Accept (a-rows-button-shows-only-from-1440). */
export const At1024TheMenuHoldsAccept: Story = {
  name: "1024 — the ⋯ alone",
  globals: { viewport: { value: "desktop" } },
  play: async ({ canvasElement }) => {
    const canvas = await listedAt(canvasElement, 602);

    await expect(canvas.queryByTestId("liability-payments-step-602")).toBeNull();
    const { menu } = await openRowMenu(canvas.getByTestId("liability-payments-row-602"), "liability-payments-row-menu-602");
    await expect(within(menu).getByTestId("liability-payments-accept-602")).toBeVisible();
  },
};

// ── WHO MAY TAKE A PENDING PAYMENT BACK (a-pending-payment-is-cancelled-by-its-selling-team) ───────────────────────────
//
// These read the same rules on the team page's payment tabs until the team page stopped listing payments
// (the-team-page-links-its-payments-to-pembayaran): the paying selling team's Owner or Admin cancels its pending claim
// through a confirmation — never its CS, never a warehouse payer, never a monitor, never the creditor. Toko Melati's (12)
// pending 2.000.000 to Gudang Pusat is payment 602.

const asMelati = (role: Role) => () => {
  asTeam(MELATI)();
  asRole(role)();
};

/** The selling ADMIN may too — the decision names the owner or admin. */
export const ASellingAdminMayCancel: Story = {
  name: "Selling Admin — may cancel",
  beforeEach: asMelati(Role.SELLING_ADMIN),
  play: async ({ canvasElement }) => {
    const canvas = await listedAt(canvasElement, 602);

    const { menu } = await openRowMenu(canvas.getByTestId("liability-payments-row-602"), "liability-payments-row-menu-602");
    await expect(within(menu).getByTestId("liability-payments-cancel-602")).toBeVisible();
  },
};

/** Keeping it changes nothing: the dismiss closes the dialog, and the claim is still pending with its ⋯. */
export const KeepingThePaymentChangesNothing: Story = {
  name: "Selling — keeping the payment changes nothing",
  beforeEach: asMelati(Role.SELLING_OWNER),
  play: async ({ canvasElement }) => {
    const canvas = await listedAt(canvasElement, 602);

    const { menu } = await openRowMenu(canvas.getByTestId("liability-payments-row-602"), "liability-payments-row-menu-602");
    await pickRowMenuItem(menu, "liability-payments-cancel-602");
    const keep = await screen.findByTestId("confirm-dismiss");
    await waitFor(() => expect(keep).toBeVisible());
    await expect(screen.getByRole("alertdialog")).toHaveTextContent("Rp 2.000.000");
    await userEvent.click(keep);

    await waitFor(() => expect(screen.queryByTestId("confirm-action")).toBeNull());
    await expect(canvas.getByTestId("liability-payments-status-602")).toHaveTextContent("Pending");
    await expect(canvas.getByTestId("liability-payments-actions-602")).toBeInTheDocument();
  },
};

/** The admin team MONITORS Toko Melati, read-only: the pending claim is there, and nothing to do with it. */
export const AMonitorIsOfferedNothing: Story = {
  name: "Monitor — offered nothing",
  beforeEach: [asAdminTeam(), asTeam(MELATI)],
  play: async ({ canvasElement }) => {
    const canvas = await listedAt(canvasElement, 602);

    await expect(canvas.getByTestId("liability-payments-status-602")).toHaveTextContent("Pending");
    await expect(canvas.queryByTestId("liability-payments-actions-602")).toBeNull();
  },
};

/** NOT A WAREHOUSE PAYER — Root acting inside Gudang Pusat, its own claim to Melati (601, made pending) offers no Cancel. */
export const RootInAWarehouseIsNotOfferedCancel: Story = {
  name: "Root in a warehouse — no cancel",
  beforeEach: () => {
    asTeam(GUDANG_PUSAT)();
    asRole(Role.ROOT)();
    liabilityPaymentScenario.statusOf["601"] = 1;
  },
  play: async ({ canvasElement }) => {
    const canvas = await listedAt(canvasElement, 602);

    await userEvent.click(canvas.getByTestId("liability-payments-tab-mine"));
    await waitFor(() => expect(canvas.getByTestId("liability-payments-status-601")).toHaveTextContent("Pending"));
    await expect(canvas.queryByTestId("liability-payments-actions-601")).toBeNull();
  },
};

/**
 * THE CREDITOR'S SIDE: once Melati has cancelled it, Gudang Pusat no longer has it to accept — the row stays in its
 * history, marked Cancelled, with neither step nor ⋯.
 */
export const ACancelledClaimLeavesTheCreditorNothingToDo: Story = {
  name: "Creditor — a cancelled claim, nothing to do",
  beforeEach: () => {
    liabilityPaymentScenario.statusOf["602"] = 5;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("liability-payments-tab-other", {}, { timeout: 5000 }));
    await waitFor(() => expect(canvas.getByTestId("liability-payments-status-602")).toHaveTextContent("Cancelled"));
    await expect(canvas.queryByTestId("liability-payments-actions-602")).toBeNull();
    await expect(canvas.queryByTestId("liability-payments-step-602")).toBeNull();
  },
};

/**
 * payment.md 2 — `selling:owner` makes a payment → payment can be cancelled UNTIL ACCEPTED: once Gudang Pusat accepted
 * Melati's 2.000.000 (602) the row reads Accepted and offers no Cancel (no step, no ⋯).
 */
export const AnAcceptedPaymentCannotBeCancelled: Story = {
  name: "2 · An accepted payment cannot be cancelled",
  beforeEach: [asMelati(Role.SELLING_OWNER), () => void (liabilityPaymentScenario.statusOf["602"] = 2)],
  play: async ({ canvasElement }) => {
    const canvas = await listedAt(canvasElement, 602);

    await waitFor(() => expect(canvas.getByTestId("liability-payments-status-602")).toHaveTextContent("Accepted"));
    await expect(canvas.queryByTestId("liability-payments-actions-602")).toBeNull();
  },
};

/**
 * payment.md 21 — `warehouse:owner` rejected Melati's payment with a reason → reason shown to the selling team: on
 * Melati's own Pembayaran Saya the claim reads Rejected with Gudang Pusat's words.
 */
export const TheRejectReasonReachesThePayer: Story = {
  name: "21 · The reject reason reaches the payer",
  beforeEach: asMelati(Role.SELLING_OWNER),
  play: async ({ canvasElement }) => {
    const canvas = await listedAt(canvasElement, 603);

    await expect(canvas.getByTestId("liability-payments-status-603")).toHaveTextContent("Rejected");
    await expect(canvas.getByTestId("liability-payments-reason-603")).toHaveTextContent(
      "no transfer of this amount reached our account",
    );
  },
};
