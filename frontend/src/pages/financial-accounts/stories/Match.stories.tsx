import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor } from "storybook/test";

import { fillIn } from "../../../components/inputs/fillInStory";
import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { ACCOUNTS_META, SHOPEEPAY, UNKNOWN, loaded, openMenu, rp } from "./kit";

// ACCOUNTS — MATCH BALANCE on the list, as the given's `selling:owner`: a below-zero account matched to what the bank
// shows loses its "below zero" (adjustment-is-for-reconciling-only), and an unknown account — no statement to read — is
// never matched: its row offers Set Account, Transfer Out and Archive, nothing else
// (the-unknown-row-warns-and-sets-from-the-menu) — acceptance financial_account/reconcile.md 9 and 12.

const meta = {
  title: "Pages/Every Team/Accounts/List/Match",
  ...ACCOUNTS_META,
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * reconcile.md 9 — `selling:owner` wants the books to match the bank (Account 1 books −Rp 50.000, bank app shows Rp 0,
 * reason "top-up recorded late") → "below zero" gone from its row. The stub's below-zero account is ShopeePay Melati.
 */
export const MatchingABelowZeroAccountClearsItsWarning: Story = {
  name: "reconcile 9 · below zero gone after a match",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId(`account-balance-${SHOPEEPAY.id}-below-zero`)).toBeVisible();

    await userEvent.click(canvas.getByTestId(`account-reconcile-button-${SHOPEEPAY.id}`));
    const actual = await screen.findByTestId("reconcile-actual");
    await waitFor(() => expect(actual).toBeVisible());
    await userEvent.type(actual, "0", { delay: 20 });
    await fillIn(screen.getByTestId("reconcile-note"), "top-up recorded late");
    await userEvent.click(screen.getByTestId("reconcile-save"));

    await waitFor(() => expect(canvas.getByTestId(`account-balance-${SHOPEEPAY.id}`)).toHaveTextContent(rp(0)));
    await expect(canvas.queryByTestId(`account-balance-${SHOPEEPAY.id}-below-zero`)).toBeNull();
  },
};

/** reconcile.md 12 — `selling:owner` wants the books to match the bank (unknown account holding Rp 300.000 withdrawn by Shop 1, its bank not named yet) → no Match Balance on the unknown account, only Set Account, Transfer Out and Archive. */
export const AnUnknownAccountIsNotMatched: Story = {
  name: "reconcile 12 · unknown: Set Account, Transfer Out, Archive only",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // On the row: Transfer Out, and no Match Balance.
    await expect(canvas.getByTestId(`account-transfer-button-${UNKNOWN.id}`)).toHaveTextContent("Transfer Out");
    await expect(canvas.queryByTestId(`account-reconcile-button-${UNKNOWN.id}`)).toBeNull();

    // In its ⋯: Set Account and Archive — nothing else.
    await openMenu(canvas, UNKNOWN.id);
    const items = screen.getAllByRole("menuitem");
    await expect(items.map((i) => i.getAttribute("data-testid"))).toEqual([`account-identify-${UNKNOWN.id}`, `account-archive-${UNKNOWN.id}`]);
    await expect(items[0]).toHaveTextContent("Set Account");
    await expect(items[1]).toHaveTextContent("Archive");
  },
};
