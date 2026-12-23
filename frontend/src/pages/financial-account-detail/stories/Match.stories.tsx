import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor } from "storybook/test";

import { account, expectedBalance } from "../../../../.storybook/financialAccountFixtures";
import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { FinancialAccountDetailPage } from "../index";
import { ACCOUNT_DETAIL_META, AtBcaGaji, BCA_GAJI, loaded, rp } from "./kit";

// ACCOUNT DETAIL — the MATCH BALANCE dialog as the given's `selling:owner` (adjustment-is-for-reconciling-only): the
// difference worked out before saving, a reason needed before a difference posts, and a cash box asked what it COUNTS —
// acceptance financial_account/reconcile.md 3, 6 and 7. The stub's BCA Gaji (Rp 600.000) stands in for the case's
// Account 1, so its bank figure is the case's difference away from it.

const meta = {
  title: "Pages/Every Team/Accounts/Detail/Match",
  ...ACCOUNT_DETAIL_META,
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const KAS_MELATI = account("Kas Melati");

// Built ONCE, at module scope (pageStory.tsx).
const AtKasMelati = routedPage(
  [{ path: "/financial-accounts/:accountId", element: <FinancialAccountDetailPage /> }],
  `/financial-accounts/${KAS_MELATI.id}`,
);

async function openMatch(canvas: Awaited<ReturnType<typeof loaded>>, id: bigint) {
  await userEvent.click(canvas.getByTestId(`account-reconcile-button-${id}`));
  const actual = await screen.findByTestId("reconcile-actual");
  await waitFor(() => expect(actual).toBeVisible());

  return actual;
}

/** reconcile.md 3 — `selling:owner` wants the books to match the bank (books Rp 1.000.000, bank app shows Rp 990.000, reason "bank fee") → difference −Rp 10.000 shown before saving. */
export const TheDifferenceIsShownBeforeSaving: Story = {
  name: "reconcile 3 · difference shown before saving",
  render: () => <AtBcaGaji />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, expectedBalance["1302"]!);

    const actual = await openMatch(canvas, BCA_GAJI.id);
    await expect(screen.getByTestId("reconcile-books")).toHaveTextContent(rp(600_000));
    await userEvent.type(actual, "590000", { delay: 20 });
    await userEvent.type(screen.getByTestId("reconcile-note"), "bank fee", { delay: 10 });

    // Shown while the dialog is still open — nothing saved yet.
    await expect(screen.getByTestId("reconcile-difference")).toHaveTextContent(`Difference −${rp(10_000)}`);
    await expect(screen.getByTestId("reconcile")).toBeVisible();
    await expect(canvas.getByTestId("account-detail-balance")).toHaveTextContent(rp(600_000));
  },
};

/** reconcile.md 6 — `selling:owner` wants the books to match the bank (books Rp 1.000.000, bank app shows Rp 990.000, no reason) → cannot match, says a reason is needed. */
export const ADifferenceNeedsAReason: Story = {
  name: "reconcile 6 · a difference needs a reason",
  render: () => <AtBcaGaji />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, expectedBalance["1302"]!);

    const actual = await openMatch(canvas, BCA_GAJI.id);
    await userEvent.type(actual, "590000", { delay: 20 });

    // Cannot match: the save is held back, the reason is asked for — and says why it is needed.
    const save = screen.getByTestId("reconcile-save");
    await expect(save).toBeDisabled();
    await expect(screen.getByTestId("reconcile-note")).toBeRequired();
    await expect(screen.getByTestId("reconcile")).toHaveTextContent("Needed when there is a difference");

    // A reason lets it through.
    await userEvent.type(screen.getByTestId("reconcile-note"), "bank fee", { delay: 10 });
    await expect(save).not.toBeDisabled();
  },
};

/** reconcile.md 7 — `selling:owner` wants the books to match the bank (Account 4 cash, books Rp 500.000, box counts Rp 480.000, reason "change given out") → asks what the box counts, not the bank. The stub's cash box is Kas Melati. */
export const ACashBoxIsAskedWhatItCounts: Story = {
  name: "reconcile 7 · a cash box asks what it counts",
  render: () => <AtKasMelati />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, expectedBalance[KAS_MELATI.id.toString()]!);

    await openMatch(canvas, KAS_MELATI.id);
    const dialog = screen.getByTestId("reconcile");
    await expect(dialog).toHaveTextContent("What does the box count?");
    await expect(dialog).not.toHaveTextContent("What does the bank app show?");
  },
};
