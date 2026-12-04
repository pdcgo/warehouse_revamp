import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, userEvent, waitFor, within } from "storybook/test";

import { noAccountForStory, unlinkShopForStory } from "../../../.storybook/financialAccountStub";
import { callsOf } from "../../../.storybook/holdRpc";
import { financialAccountClient } from "../../api/clients";
import { toaster } from "../../components/feedback/Toaster";
import { ShopAccountDialog } from "./ShopAccountDialog";

// THE AKUN TOKO DIALOG (the-withdrawal-account-is-set-from-the-shop-side) — the shop side's door to
// FinancialAccountShopSet, opened by the Shops list's row menu and the shop page's card. The stub's team 12 (Toko
// Melati): Melati Official (21) withdraws into BCA Operasional (1301); its active accounts are BCA Operasional, BCA
// Gaji (1302), ShopeePay Melati (1303) and Kas Melati (1309); 1304 and 1310 are `unknown`, BNI Lama (1305) archived.

const OFFICIAL = { id: 21n, name: "Melati Official" };
const STORE = { id: 22n, name: "Melati Store" };

function Open({ shop }: { shop: { id: bigint; name: string } }) {
  const [open, setOpen] = useState(true);

  return open ? <ShopAccountDialog teamId={12n} shop={shop} onClose={() => setOpen(false)} /> : <p data-testid="dialog-gone" />;
}

const meta = {
  title: "Features/FinancialAccount/ShopAccountDialog",
  component: ShopAccountDialog,
  args: { teamId: 12n, shop: OFFICIAL, onClose: () => {} },
  render: () => <Open shop={OFFICIAL} />,
} satisfies Meta<typeof ShopAccountDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

async function dialog() {
  const box = await screen.findByTestId("shop-account", {}, { timeout: 4000 });
  await waitFor(() => expect(box).toBeVisible(), { timeout: 5000 });

  return within(box);
}

/** Opens the picker and picks one account by id — the listbox is inline in the dialog (no portal). */
async function pick(d: ReturnType<typeof within>, accountId: bigint) {
  await userEvent.click(d.getByTestId("shop-account-select"));
  const option = await d.findByTestId(`shop-account-select-option-${accountId}`);
  await waitFor(() => expect(option).toBeVisible(), { timeout: 5000 });
  await userEvent.click(option);
}

/** Centred, titled for the shop; the picker offers the team's ACTIVE accounts only — never an `unknown` one, never an
 * archived one, never another team's (any-active-account-pays). Save waits for a pick. */
export const OffersTheActiveAccounts: Story = {
  name: "Active accounts only",
  play: async () => {
    const d = await dialog();

    await expect(d.getByText("Shop Account for Melati Official")).toBeVisible();
    await expect(d.getByTestId("shop-account-save")).toBeDisabled();
    // Centred: the dialog's middle sits on the window's.
    const box = screen.getByTestId("shop-account").getBoundingClientRect();
    await expect(Math.abs(box.left + box.width / 2 - window.innerWidth / 2)).toBeLessThan(4);

    await userEvent.click(d.getByTestId("shop-account-select"));
    await waitFor(() => expect(d.getByTestId("shop-account-select-option-1301")).toBeVisible(), { timeout: 5000 });
    const offered = d
      .getAllByRole("option")
      .map((o) => o.getAttribute("data-testid"))
      .filter((id): id is string => id !== null);
    await expect(offered.sort()).toEqual(
      ["1301", "1302", "1303", "1309"].map((id) => `shop-account-select-option-${id}`).sort(),
    );
    await expect(d.queryByTestId("shop-account-none")).toBeNull();
  },
};

/** A shop that names no account yet: the account page's own *first* line, then Save points it there — one ShopSet for
 * this shop and that account, the toast *{shop} withdraws into {account} now*, and the dialog closes. */
export const AFirstLink: Story = {
  name: "First link",
  render: () => <Open shop={STORE} />,
  beforeEach: () => {
    unlinkShopForStory(22n);
    const write = spyOn(financialAccountClient, "financialAccountShopSet");

    return () => write.mockRestore();
  },
  play: async () => {
    toaster.remove();
    const d = await dialog();

    await pick(d, 1301n);
    const line = await d.findByTestId("shop-account-current", {}, { timeout: 4000 });
    await expect(line).toHaveTextContent("Melati Store names no account yet — its withdrawals start landing here.");
    await waitFor(() => expect(d.getByTestId("shop-account-save")).toBeEnabled());

    await userEvent.click(d.getByTestId("shop-account-save"));
    await waitFor(() => expect(screen.getByTestId("dialog-gone")).toBeInTheDocument(), { timeout: 5000 });
    await expect(callsOf(financialAccountClient.financialAccountShopSet)).toHaveLength(1);
    await expect(callsOf(financialAccountClient.financialAccountShopSet)[0]![0]).toMatchObject({ teamId: 12n, shopId: 22n, accountId: 1301n });
    await waitFor(() => expect(screen.getByText("Melati Store withdraws into BCA Operasional now")).toBeVisible(), { timeout: 5000 });
  },
};

/** A shop that withdraws elsewhere: the line says where it withdraws now and that it moves (a shop names ONE account,
 * a-shop-has-one-account) — in the warning role — and Save moves it. */
export const AMoveOffTheOldAccount: Story = {
  name: "Moves",
  play: async () => {
    toaster.remove();
    const d = await dialog();

    await pick(d, 1302n);
    const line = await d.findByTestId("shop-account-current", {}, { timeout: 4000 });
    await expect(line).toHaveTextContent("Melati Official withdraws into BCA Operasional now — it moves to BCA Gaji.");
    await expect(getComputedStyle(line).color).toBe(tokenColor(line, "fg-warning"));

    await waitFor(() => expect(d.getByTestId("shop-account-save")).toBeEnabled());
    await userEvent.click(d.getByTestId("shop-account-save"));
    await waitFor(() => expect(screen.getByText("Melati Official withdraws into BCA Gaji now")).toBeVisible(), { timeout: 5000 });
    await expect(screen.getByTestId("dialog-gone")).toBeInTheDocument();
  },
};

/** The account it already withdraws into: nothing to do — the line says so and Save stays off. */
export const AlreadyThere: Story = {
  name: "Already",
  play: async () => {
    const d = await dialog();

    await pick(d, 1301n);
    const line = await d.findByTestId("shop-account-current", {}, { timeout: 4000 });
    await expect(line).toHaveTextContent("Melati Official already withdraws here.");
    await new Promise((resolve) => setTimeout(resolve, 200));
    await expect(d.getByTestId("shop-account-save")).toBeDisabled();
  },
};

/** A team with no active account has nothing to pick: the dialog says so and links to Financial Accounts in a NEW tab
 * (a-helper-link-opens-a-new-tab); no line, and Save stays off. */
export const NoActiveAccount: Story = {
  name: "No account",
  beforeEach: () => noAccountForStory(12n),
  play: async () => {
    const d = await dialog();

    const none = await d.findByTestId("shop-account-none-text", {}, { timeout: 4000 });
    await expect(none).toHaveTextContent("This team has no active account yet — open one in Financial Accounts, then choose it here.");
    const link = d.getByTestId("shop-account-open-accounts");
    await expect(link).toHaveAttribute("href", "/financial-accounts");
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveTextContent("Open Financial Accounts");
    await expect(d.queryByTestId("shop-account-current")).toBeNull();
    await expect(d.getByTestId("shop-account-save")).toBeDisabled();
  },
};

/** On a phone the same centred dialog, the line under the pick. */
export const OnAPhone: Story = {
  name: "Phone",
  globals: { viewport: { value: "mobile2" } },
  play: async () => {
    const d = await dialog();

    await pick(d, 1302n);
    await expect(await d.findByTestId("shop-account-current", {}, { timeout: 4000 })).toHaveTextContent("it moves to BCA Gaji");
    const box = screen.getByTestId("shop-account").getBoundingClientRect();
    await expect(box.left).toBeGreaterThanOrEqual(0);
    await expect(box.right).toBeLessThanOrEqual(window.innerWidth);
  },
};

// The colour a theme token paints, read off a probe beside the element (liability-list's Summary stories do the same).
function tokenColor(beside: HTMLElement, token: string): string {
  const probe = document.createElement("span");
  probe.style.color = `var(--chakra-colors-${token})`;
  beside.parentElement!.appendChild(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}
