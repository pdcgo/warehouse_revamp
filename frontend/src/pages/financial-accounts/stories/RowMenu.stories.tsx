import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { account } from "../../../../.storybook/financialAccountFixtures";
import { dialogGivesTheFocusBack, openRowMenu, openRowSheet, pickRowMenuItem, rightClickOpensNothing, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { ACCOUNTS_META, BCA_GAJI, BCA_OPS, UNKNOWN, loaded } from "./kit";

// ACCOUNTS — the row's actions on the shared row menu (#216): the every-screen rule
// (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click) read for an account, which has no status steps —
// the frequent pair stays on the row (transfer-and-reconcile-sit-on-the-row), NEVER also in the ⋯; the ⋯ at the row's
// right end holds the rest, Arsipkan last, red, after a rule, greyed with *hanya saat nol* after it while the balance is
// not zero (an-account-is-archived-only-at-zero; acceptance financial_account/account.md #25: *"only at zero" beside it*). A right-click opens nothing of ours; nothing here opens the account.
// A phone block's ⋯ is a bottom sheet with every action — it has no buttons. The page's stories are grouped by the part
// of the screen they are about (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/FinancialAccount/Accounts/RowMenu",
  ...ACCOUNTS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Mandiri Usaha — a Lainnya account a person opened, holding zero. */
const MANDIRI = account("Mandiri Usaha");

/** The test ids of the row's last cell, left to right — its buttons, then its ⋯. */
const lastCell = (row: HTMLElement) =>
  [...row.querySelectorAll("td:last-child [data-testid]")].map((el) => el.getAttribute("data-testid"));

/** The hint sits after the item's label, on its line (as the e2e's `archiveDisabledOnlyAtZero` reads it), smaller. */
async function expectTheHintAfterItsLabel(item: HTMLElement, hint: HTMLElement, label: string) {
  const name = within(item).getByText(label);
  const lb = name.getBoundingClientRect();
  const hb = hint.getBoundingClientRect();
  await expect(hb.left).toBeGreaterThanOrEqual(lb.right - 1);
  await expect(Math.abs(hb.top + hb.height / 2 - (lb.top + lb.height / 2))).toBeLessThan(lb.height / 2);
  await expect(parseFloat(getComputedStyle(hint).fontSize)).toBeLessThan(parseFloat(getComputedStyle(name).fontSize));
}

/**
 * AN ACTIVE ROW — [Transfer] [Match Balance] then its ⋯; the ⋯ holds the rest, in order, under the account's name:
 * Capital, Edit, a rule, Archive — greyed, red, *only at zero* after it while BCA Gaji holds 600.000. No Mark / Unmark
 * Operational (any-active-account-pays).
 * Neither Transfer nor Match Balance is in the ⋯. Archive picked while greyed does nothing; nothing opened the account.
 */
export const AnActiveRowKeepsItsPairAndTheDotsHoldTheRest: Story = {
  name: "Active row — the pair, then the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const id = BCA_GAJI.id;
    const row = canvas.getByTestId(`account-row-${id}`);

    await expect(lastCell(row)).toEqual([`account-transfer-button-${id}`, `account-reconcile-button-${id}`, `account-actions-${id}`]);
    await expect(within(row).getByTestId(`account-transfer-button-${id}`)).toHaveTextContent("Transfer");
    await expect(within(row).getByTestId(`account-reconcile-button-${id}`)).toHaveTextContent("Match Balance");

    // The right-click first (nothing of ours), then the ⋯ — a dropdown under it.
    const { menu, x, y } = await openRowMenu(row, `account-row-menu-${id}`);
    await waitFor(() => {
      const box = menu.getBoundingClientRect();
      expect(Math.abs(box.right - x)).toBeLessThanOrEqual(8);
      expect(box.top).toBeGreaterThanOrEqual(y - 1);
    });
    await expect(within(menu).getByTestId(`account-row-menu-${id}-title`)).toHaveTextContent("BCA Gaji");
    await expect(rowMenuOrder(menu)).toEqual([
      `account-row-menu-${id}-title`,
      `account-capital-${id}`,
      `account-edit-${id}`,
      `account-row-menu-${id}-rule`,
      `account-archive-${id}`,
      `account-archive-${id}-hint`,
    ]);
    // Never twice: the row's pair is not in the ⋯.
    await expect(within(menu).queryByText("Transfer")).toBeNull();
    await expect(within(menu).queryByText("Match Balance")).toBeNull();

    const archive = within(menu).getByTestId(`account-archive-${id}`);
    await expect(archive).toHaveAttribute("data-disabled");
    const hint = within(menu).getByTestId(`account-archive-${id}-hint`);
    await expect(hint).toHaveTextContent("only at zero");
    await expectTheHintAfterItsLabel(archive, hint, "Archive");
    // Red — not the plain items' colour.
    await expect(getComputedStyle(archive).color).not.toBe(getComputedStyle(within(menu).getByTestId(`account-edit-${id}`)).color);

    await userEvent.click(archive, { pointerEventsCheck: 0 });
    await new Promise((r) => setTimeout(r, 300));
    await expect(screen.queryByTestId("confirm-action")).toBeNull();
    await expect(canvas.queryByTestId("at-account-detail")).toBeNull();
  },
};

/**
 * A ROW THE FIXTURES STILL CARRY AS MARKED reads no *Unmark Operational* in its ⋯ — the same items as any other row —
 * and a picked item opens its dialog beside the row: Edit opens the account's form; a click inside it, and closing it,
 * never open the account.
 */
export const AnItemOpensItsDialogNotTheAccount: Story = {
  name: "An item — its dialog, never the account",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const id = BCA_OPS.id;
    const row = canvas.getByTestId(`account-row-${id}`);

    const { menu } = await openRowMenu(row, `account-row-menu-${id}`);
    await expect(rowMenuOrder(menu)).toEqual([
      `account-row-menu-${id}-title`,
      `account-capital-${id}`,
      `account-edit-${id}`,
      `account-row-menu-${id}-rule`,
      `account-archive-${id}`,
      `account-archive-${id}-hint`,
    ]);
    await pickRowMenuItem(menu, `account-edit-${id}`);
    await waitFor(() => expect(screen.queryByTestId(`account-row-menu-${id}`)).toBeNull());

    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(dialog).toBeVisible(), { timeout: 5000 });
    await userEvent.click(within(dialog).getAllByRole("heading")[0]!);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(canvas.queryByTestId("at-account-detail")).toBeNull();

    // A click on a button of the row is the button's, not the row's.
    await userEvent.click(within(row).getByTestId(`account-reconcile-button-${id}`));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeVisible(), { timeout: 5000 });
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(canvas.queryByTestId("at-account-detail")).toBeNull();
  },
};

/**
 * A LAINNYA ROW — [Transfer Out] then its ⋯: Set Account, a rule, Archive (greyed, *only at zero*: it holds the shop's
 * 4.200.000). No Match Balance anywhere, Transfer Out not in the ⋯.
 */
export const ALainnyaRowKeepsTransferOut: Story = {
  name: "Lainnya row — Transfer Out, then the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const id = UNKNOWN.id;
    const row = canvas.getByTestId(`account-row-${id}`);

    await expect(lastCell(row)).toEqual([`account-transfer-button-${id}`, `account-actions-${id}`]);
    await expect(within(row).getByTestId(`account-transfer-button-${id}`)).toHaveTextContent("Transfer Out");

    const { menu } = await openRowMenu(row, `account-row-menu-${id}`);
    await expect(within(menu).getByTestId(`account-row-menu-${id}-title`)).toHaveTextContent("Melati TikTok");
    await expect(rowMenuOrder(menu)).toEqual([
      `account-row-menu-${id}-title`,
      `account-identify-${id}`,
      `account-row-menu-${id}-rule`,
      `account-archive-${id}`,
      `account-archive-${id}-hint`,
    ]);
    await expect(within(menu).getByTestId(`account-archive-${id}`)).toHaveAttribute("data-disabled");
    await expect(within(menu).queryByText("Transfer Out")).toBeNull();
    await expect(within(menu).queryByText("Match Balance")).toBeNull();
  },
};

/** AT ZERO ARCHIVE IS LIVE — Mandiri Usaha holds nothing: no hint, and Archive asks to confirm; the account stays shut. */
export const ArchiveIsLiveAtZero: Story = {
  name: "At zero — Archive live",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const id = MANDIRI.id;
    const row = canvas.getByTestId(`account-row-${id}`);
    await waitFor(() => expect(within(row).getByTestId(`account-balance-${id}`)).toHaveTextContent("Rp"));

    const { menu } = await openRowMenu(row, `account-row-menu-${id}`);
    const archive = within(menu).getByTestId(`account-archive-${id}`);
    await expect(archive).not.toHaveAttribute("data-disabled");
    await expect(within(menu).queryByTestId(`account-archive-${id}-hint`)).toBeNull();

    await userEvent.click(archive);
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible(), { timeout: 5000 });
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("confirm-action")).toBeNull());
    await expect(canvas.queryByTestId("at-account-detail")).toBeNull();
  },
};

/** AN ARCHIVED ROW — [Restore] alone: no ⋯, and a right-click opens nothing. */
export const AnArchivedRowOffersRestoreAlone: Story = {
  name: "Archived row — Restore alone",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("open-archived-accounts"));
    const bni = account("BNI Lama");
    const row = await canvas.findByTestId(`account-row-${bni.id}`);

    await expect(lastCell(row)).toEqual([`account-restore-button-${bni.id}`]);
    await rightClickOpensNothing(row, `account-row-menu-${bni.id}`);
    await expect(canvas.queryByTestId("at-account-detail")).toBeNull();
  },
};

/**
 * ON A PHONE — the block's ⋯ opens a bottom sheet with EVERY action (a block has no buttons): Transfer and Match Balance
 * first, then the rest, Archive last after a rule, greyed with its hint; a picked item opens its dialog, not the account.
 */
export const OnAPhoneTheSheetHoldsEveryAction: Story = {
  name: "Phone — the ⋯ sheet",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const id = BCA_GAJI.id;
    await expect(canvas.queryByTestId(`account-transfer-button-${id}`)).toBeNull();

    const sheet = await openRowSheet(canvas.getByTestId(`account-actions-${id}`), `account-row-menu-${id}`);
    await waitFor(() => expect(Math.abs(sheet.getBoundingClientRect().bottom - window.innerHeight)).toBeLessThanOrEqual(2));
    await expect(within(sheet).getByTestId(`account-row-menu-${id}-title`)).toHaveTextContent("BCA Gaji");
    await expect(rowMenuOrder(sheet)).toEqual([
      `account-row-menu-${id}-title`,
      `account-transfer-${id}`,
      `account-reconcile-${id}`,
      `account-capital-${id}`,
      `account-edit-${id}`,
      `account-row-menu-${id}-rule`,
      `account-archive-${id}`,
      `account-archive-${id}-hint`,
    ]);
    const archive = within(sheet).getByTestId(`account-archive-${id}`);
    await expect(archive).toBeDisabled();
    const hint = within(sheet).getByTestId(`account-archive-${id}-hint`);
    await expect(hint).toHaveTextContent("only at zero");
    await expectTheHintAfterItsLabel(archive, hint, "Archive");
    await userEvent.click(archive, { pointerEventsCheck: 0 });
    await new Promise((r) => setTimeout(r, 300));
    await expect(screen.queryByTestId("confirm-action")).toBeNull();

    await pickRowMenuItem(sheet, `account-reconcile-${id}`);
    await waitFor(() => expect(screen.queryByTestId(`account-row-menu-${id}`)).toBeNull());
    await waitFor(() => expect(screen.getByRole("dialog")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(within(screen.getByRole("dialog")).getAllByRole("heading")[0]!);
    await expect(canvas.queryByTestId("at-account-detail")).toBeNull();
  },
};

/** A PHONE'S LAINNYA BLOCK — Set Account, Transfer Out, a rule, Archive. */
export const OnAPhoneALainnyaSheet: Story = {
  name: "Phone — a Lainnya sheet",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const id = UNKNOWN.id;
    const sheet = await openRowSheet(canvas.getByTestId(`account-actions-${id}`), `account-row-menu-${id}`);
    await expect(rowMenuOrder(sheet)).toEqual([
      `account-row-menu-${id}-title`,
      `account-identify-${id}`,
      `account-transfer-${id}`,
      `account-row-menu-${id}-rule`,
      `account-archive-${id}`,
      `account-archive-${id}-hint`,
    ]);
    await expect(within(sheet).getByTestId(`account-transfer-${id}`)).toHaveTextContent("Transfer Out");
    await expect(canvas.queryByTestId("at-account-detail")).toBeNull();
  },
};

/**
 * EDIT'S DIALOG GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#240): BCA Operasional's ⋯ → Edit, then Esc, three times
 * over with the pointer left where the item was; the focus is back on the ⋯ each time, never on the page.
 */
export const EditGivesTheFocusBack: Story = {
  name: "Desktop — Edit's dialog gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const id = BCA_OPS.id;
    await dialogGivesTheFocusBack(canvas.getByTestId(`account-row-${id}`), `account-row-menu-${id}`, `account-edit-${id}`);
  },
};
