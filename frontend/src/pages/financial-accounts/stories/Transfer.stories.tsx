import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor } from "storybook/test";

import { fillIn } from "../../../components/inputs/fillInStory";
import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { layerHears } from "../../../components/chrome/layerStory";
import { pickShownAccount } from "../../../components/pickers/financialAccountStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { ACCOUNTS_META, BCA_GAJI, BCA_OPS, SHOPEEPAY, UNKNOWN, loaded, rp } from "./kit";

// ACCOUNTS — TRANSFER as the given's `selling:owner`: below zero is warned before saving and never refused
// (below-zero-is-warned-never-refused), and the *To* picker never offers an unknown account (an unknown account is
// only ever transferred out of) — acceptance financial_account/transfer.md 3 and 8.

const meta = {
  title: "Pages/Every Team/Accounts/List/Transfer",
  ...ACCOUNTS_META,
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function openTransfer(canvas: Awaited<ReturnType<typeof loaded>>, from: bigint) {
  await userEvent.click(canvas.getByTestId(`account-transfer-button-${from}`));
  const to = await screen.findByTestId("transfer-to");
  await waitFor(() => expect(to).toBeVisible());
  // A click inside the dialog lands once its layer has armed (layerHears).
  await layerHears(to);

  return to;
}

/** Picks the *To* account; the amount is typed once the picked list has handed the focus back (pickShownAccount, #408). */
async function pickTo(to: HTMLElement, id: bigint) {
  await userEvent.click(to);
  const target = await screen.findByTestId(`transfer-to-option-${id}`);
  await waitFor(() => expect(target).toBeVisible());
  await pickShownAccount(target);
}

/**
 * transfer.md 3 — `selling:owner` wants to move money between accounts (Account 1 Rp 100.000, Rp 300.000 from Account 1
 * to Account 3) → warned before saving that Account 1 will be below zero; saved, Account 1 −Rp 200.000 marked below zero.
 * The stub's BCA Gaji holds 600.000, so 500.000 goes out first to bring it to the case's Rp 100.000.
 */
export const ATransferPastZeroIsWarnedThenSaved: Story = {
  name: "transfer 3 · warned, saved, marked below zero",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // The case: BCA Gaji at Rp 100.000.
    await pickTo(await openTransfer(canvas, BCA_GAJI.id), BCA_OPS.id);
    await fillIn(screen.getByTestId("transfer-amount"), "500000");
    await userEvent.click(screen.getByTestId("transfer-save"));
    await waitFor(() => expect(canvas.getByTestId(`account-balance-${BCA_GAJI.id}`)).toHaveTextContent(rp(100_000)));
    await waitFor(() => expect(screen.queryByTestId("transfer")).toBeNull());

    // The when: Rp 300.000 out of it.
    await pickTo(await openTransfer(canvas, BCA_GAJI.id), SHOPEEPAY.id);
    await fillIn(screen.getByTestId("transfer-amount"), "300000");

    // Warned BEFORE saving, naming the account — and the save still offered.
    const warning = screen.getByTestId("transfer-below-zero");
    await expect(warning).toBeVisible();
    await expect(warning).toHaveTextContent(`${BCA_GAJI.name} will be below zero`);
    await expect(screen.getByTestId("transfer-save")).not.toBeDisabled();
    await userEvent.click(screen.getByTestId("transfer-save"));

    // Saved: −Rp 200.000, marked below zero.
    await waitFor(() => expect(canvas.getByTestId(`account-balance-${BCA_GAJI.id}`)).toHaveTextContent(rp(-200_000)));
    await expect(canvas.getByTestId(`account-balance-${BCA_GAJI.id}-below-zero`)).toBeVisible();
  },
};

/** transfer.md 8 — `selling:owner` wants to move money between accounts (transfer from Account 1, an unknown account made by Shop 1's withdrawal) → the unknown account cannot be picked as the account to transfer to. */
export const TheUnknownAccountIsNeverATarget: Story = {
  name: "transfer 8 · no unknown account in To",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    // The unknown account is on the list — it just is not a place to send money.
    await expect(canvas.getByTestId(`account-row-${UNKNOWN.id}`)).toBeVisible();

    const to = await openTransfer(canvas, BCA_OPS.id);
    await userEvent.click(to);

    // The picker has answered: the team's other accounts are offered…
    for (const offered of [BCA_GAJI.id, SHOPEEPAY.id]) {
      const option = await screen.findByTestId(`transfer-to-option-${offered}`);
      await waitFor(() => expect(option).toBeVisible());
    }

    // …the unknown one is not.
    await expect(screen.queryByTestId(`transfer-to-option-${UNKNOWN.id}`)).toBeNull();
  },
};
