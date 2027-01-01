import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { expectedBalance } from "../../../../.storybook/financialAccountFixtures";
import { FinancialAccountProvider } from "../../../gen/warehouse/financial_account/v1/financial_account_pb";
import { pickOption } from "../../../components/chrome/layerStory";
import { fillIn } from "../../../components/inputs/fillInStory";
import { userEvent } from "../../../lib/userEventStory";
import { ACCOUNT_DETAIL_META, AtUnknown, BCA_GAJI, BCA_OPS, UNKNOWN, firstRow, loaded, rp } from "./kit";

// ACCOUNT DETAIL — an unknown account — what it says, and Set Account: fill in or move in. The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Every Team/Accounts/Detail/Unknown",
  ...ACCOUNT_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Set account — in the menu, not a button (the-unknown-row-warns-and-sets-from-the-menu). */
async function openSetAccount(canvas: ReturnType<typeof within>) {
  await userEvent.click(canvas.getByTestId(`account-actions-${UNKNOWN.id}`));
  const item = await screen.findByTestId(`account-identify-${UNKNOWN.id}`);
  await waitFor(() => expect(item).toBeVisible());
  await expect(item).toHaveTextContent("Set Account");
  await userEvent.click(item);
}

/**
 * The account number in one go, read back. Its stories pick the provider first with `pickOption`, which returns once the
 * shut list has handed the focus back to its trigger: picked with a bare click and typed key by key at once, the keys
 * after that frame went to the provider ("7778" kept of 7778889990 — #588, the late-frame probe).
 */
async function giveNumber(digits: string) {
  const number = screen.getByTestId("identify-number");
  await fillIn(number, digits);
  await waitFor(() => expect(number).toHaveValue(digits));
}

// a-shop-with-no-account-gets-an-unknown-one: the page says how it came to be, offers Set account in its menu
// (the-unknown-row-warns-and-sets-from-the-menu) — and no reconcile, since there is no statement to read.
export const AnUnknownAccountExplainsItself: Story = {
  name: "Explains itself",
  render: () => <AtUnknown />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, expectedBalance["1304"]!);

    await expect(canvas.getByTestId("account-unknown-explained")).toHaveTextContent("Melati TikTok");
    // Shown by its shop's name, no "Unknown —" (the-unknown-account-reads-lainnya).
    await expect(canvas.getByTestId("account-name-heading")).toHaveTextContent(/^Melati TikTok$/);
    await openSetAccount(canvas);
    await expect(canvas.queryByTestId(`account-reconcile-button-${UNKNOWN.id}`)).toBeNull();
    await expect(canvas.getByTestId("account-detail-checked")).toHaveTextContent("No statement to check");
  },
};

// an-unknown-account-is-filled-in-or-moved-in — FILL IN: the account becomes the real one, rows kept.
export const FillInTheUnknownAccount: Story = {
  name: "Fill in",
  render: () => <AtUnknown />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, expectedBalance["1304"]!);

    await openSetAccount(canvas);
    const provider = await screen.findByTestId("identify-provider");
    await waitFor(() => expect(provider).toBeVisible());
    await userEvent.click(provider);
    const bca = await screen.findByTestId("identify-provider-option-2");
    await waitFor(() => expect(bca).toBeVisible());
    await pickOption(provider, bca);
    await giveNumber("7778889990");
    await userEvent.type(screen.getByTestId("identify-name"), "BCA TikTok", { delay: 20 });
    await userEvent.click(screen.getByTestId("identify-save"));

    await waitFor(() => expect(canvas.getByTestId("account-name-heading")).toHaveTextContent("BCA TikTok"));
    await expect(canvas.queryByTestId("account-unknown-explained")).toBeNull();
    // The two withdrawals are still its rows, each on its own day.
    await expect(within(canvas.getByTestId("account-log-table")).getAllByRole("row")).toHaveLength(1 + 2);
  },
};

// bank-and-wallet-offer-other: Set Account's fill-in offers the same lists, each ending with its other provider — a
// Mandiri account becomes a *Bank lain* one, the name's example saying which bank, its rows kept.
export const FillInAsABankOutsideTheList: Story = {
  name: "Fill in as other bank",
  render: () => <AtUnknown />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, expectedBalance["1304"]!);

    await openSetAccount(canvas);
    const provider = await screen.findByTestId("identify-provider");
    await waitFor(() => expect(provider).toBeVisible());
    await userEvent.click(provider);
    const other = await screen.findByTestId(`identify-provider-option-${FinancialAccountProvider.OTHER_BANK}`);
    await waitFor(() => expect(other).toBeVisible());
    const banks = screen.getAllByTestId(/^identify-provider-option-/).map((o) => o.textContent?.trim());
    await expect(banks).toEqual(["BCA", "BNI", "Jago", "Other bank"]);
    await pickOption(provider, other);

    await expect(screen.getByTestId("identify-name")).toHaveAttribute("placeholder", "e.g. Mandiri TikTok");
    await giveNumber("1370000098");
    await userEvent.type(screen.getByTestId("identify-name"), "Mandiri TikTok", { delay: 20 });
    await userEvent.click(screen.getByTestId("identify-save"));

    await waitFor(() => expect(canvas.getByTestId("account-name-heading")).toHaveTextContent("Mandiri TikTok"));
    await expect(canvas.queryByTestId("account-unknown-explained")).toBeNull();
    await expect(within(canvas.getByTestId("account-log-table")).getAllByRole("row")).toHaveLength(1 + 2);
  },
};

// FILL IN a number that is already recorded is refused — and the refusal points at MOVE IN.
export const FillingInARecordedNumberIsRefused: Story = {
  name: "Number refused",
  render: () => <AtUnknown />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, expectedBalance["1304"]!);

    await openSetAccount(canvas);
    const provider = await screen.findByTestId("identify-provider");
    await waitFor(() => expect(provider).toBeVisible());
    await userEvent.click(provider);
    const bca = await screen.findByTestId("identify-provider-option-2");
    await waitFor(() => expect(bca).toBeVisible());
    await pickOption(provider, bca);
    await giveNumber(BCA_GAJI.accountNumber);
    await userEvent.type(screen.getByTestId("identify-name"), "BCA TikTok", { delay: 20 });
    await userEvent.click(screen.getByTestId("identify-save"));

    await expect(await screen.findByTestId("identify-error")).toHaveTextContent("move the money into it");
  },
};

// MOVE IN: the balance transfers into the real account, the shop re-points, the unknown is archived at zero.
export const MoveTheUnknownAccountIn: Story = {
  name: "Move in",
  render: () => <AtUnknown />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, expectedBalance["1304"]!);

    await openSetAccount(canvas);
    const move = await screen.findByTestId("identify-move");
    await waitFor(() => expect(move).toBeVisible());
    // What each does on the pill, when to pick it under (set-account-reads-lengkapi-data-or-pindah-saldo).
    await expect(screen.getByTestId("identify-fill")).toHaveTextContent("Complete details");
    await expect(move).toHaveTextContent("Move balance");
    await userEvent.click(move);
    await expect(screen.getByTestId("identify-when")).toHaveTextContent("already in the list");
    await userEvent.click(screen.getByTestId("identify-into"));
    const into = await screen.findByTestId(`identify-into-option-${BCA_OPS.id}`);
    await waitFor(() => expect(into).toBeVisible());
    await userEvent.click(into);
    await expect(screen.getByTestId("identify-move-summary")).toHaveTextContent("Melati TikTok withdraws there");
    await userEvent.click(screen.getByTestId("identify-save"));

    await waitFor(() => expect(canvas.getByTestId("account-detail-balance")).toHaveTextContent(rp(0)));
    await expect(firstRow(canvas)).toHaveTextContent(`To ${BCA_OPS.name}`);
    await expect(canvas.getByText("Archived")).toBeVisible();
  },
};
