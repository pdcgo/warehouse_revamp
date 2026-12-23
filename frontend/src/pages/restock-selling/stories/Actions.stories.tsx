import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { dialogGivesTheFocusBack, openRowSheet, rightClickOpensNothing, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { RestockRequestStatus } from "../../../gen/warehouse/inventory/v1/restock_request_pb";
import { userEvent } from "../../../lib/userEventStory";
import { SELLING_META, closeMenu, loaded, menuOf } from "./kit";

// RESTOCK SELLING — the row's menu (its ⋯: a dropdown on a desktop, a sheet on a phone — backlog #208) — what each status
// offers, and the acts it runs from the row. The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Inventories/Restock/List/Actions",
  ...SELLING_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const OngoingRowMenu: Story = {
  name: "Ongoing menu",
  play: async ({ canvasElement }) => {
    await menuOf(await loaded(canvasElement), 501);
  },
};

// the-warehouse-signs-and-accepts-the-team-does-the-rest — the row menu follows the status: ongoing Edit · Ubah Tag ·
// Catatan · Mark Lost · Cancel (risky, last); arrived Edit Lines · Ubah Tag · Catatan; accepted, lost and cancelled
// Ubah Tag and Catatan (the-list-opens-the-notes-in-a-dialog; Ubah Tag in every status — #234,
// ubah-tag-is-in-every-tagged-lists-row-menu, its own stories in TagEdit.stories.tsx).
export const TheRowMenuFollowsTheStatus: Story = {
  name: "Menu by status",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(await menuOf(canvas, 501)).toEqual([
      "restock-action-edit-501",
      "restock-action-tags-501",
      "restock-action-notes-501",
      "restock-action-mark-lost-501",
      "restock-action-cancel-501",
    ]);
    await closeMenu();

    await expect(await menuOf(canvas, 502)).toEqual(["restock-action-edit-lines-502", "restock-action-tags-502", "restock-action-notes-502"]);
    await closeMenu();

    for (const id of [503, 504, 505, 507]) {
      await expect(await menuOf(canvas, id)).toEqual([`restock-action-tags-${id}`, `restock-action-notes-${id}`]);
      await closeMenu();
    }
  },
};

// Edit Lines opens the same edit form — the form applies the arrived rules.
export const EditLinesOpensTheEditForm: Story = {
  name: "Edit lines",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await menuOf(canvas, 502);
    await userEvent.click(screen.getByTestId("restock-action-edit-lines-502"));
    await expect(await canvas.findByTestId("at-restock-edit")).toBeInTheDocument();
  },
};

// a-restock-names-its-paying-account — cancelling from the row asks the money question too, and the row moves to
// cancelled. A cancel is just a cancel (owner, 2026-12-09 — the 🔄 on a-restock-cancel-warns-it-will-be-checked): the
// dialog warns it cannot be undone (a-restock-cancel-warns-it-cannot-be-undone) and asks about the money — no "will be
// checked" warning, no ⚠ mark.
export const CancelFromTheRowAsksAboutTheMoney: Story = {
  name: "Cancel",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await menuOf(canvas, 501);
    await userEvent.click(screen.getByTestId("restock-action-cancel-501"));

    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    const dialog = await screen.findByRole("alertdialog");
    await expect(screen.getByTestId("restock-cancel-warning")).toHaveTextContent("A cancelled restock cannot be brought back");
    await expect(dialog).toHaveTextContent("Did the money come back?");
    // No check is warned of, and nothing is marked as missing.
    await expect(dialog).not.toHaveTextContent(/will be checked/i);
    await expect(screen.queryByTestId("restock-cancel-review")).toBeNull();
    await expect(dialog.querySelector('[data-testid^="not-implemented-"]')).toBeNull();
    await expect(confirm).toBeDisabled();
    await userEvent.click(screen.getByTestId("restock-cancel-money-no"));
    await waitFor(() => expect(confirm).toBeEnabled());
    await userEvent.click(confirm);

    const row = canvas.getByTestId("restock-row-501");
    await waitFor(() => expect(within(row).getByTestId(`restock-status-${RestockRequestStatus.CANCELLED}`)).toBeVisible());
    // Cancelled, its menu is Ubah Tag and Catatan (the-list-opens-the-notes-in-a-dialog; tags in every status, #234).
    await expect(await menuOf(canvas, 501)).toEqual(["restock-action-tags-501", "restock-action-notes-501"]);
    await closeMenu();
    // The dialog did not navigate the row behind it.
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
  },
};

// lost-is-set-only-before-the-box-arrives — Mark Lost from the row.
export const MarkLostFromTheRow: Story = {
  name: "Mark lost",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await menuOf(canvas, 501);
    await userEvent.click(screen.getByTestId("restock-action-mark-lost-501"));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);

    const row = canvas.getByTestId("restock-row-501");
    await waitFor(() => expect(within(row).getByTestId(`restock-status-${RestockRequestStatus.LOST}`)).toBeVisible());
  },
};

// a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click (backlog #208, owner's 🔄 *"three dot in right is
// better than right click"*, then "B") — no row of this list has a button (the team's work ends once the restock is
// sent): the Aksi column holds the row's ⋯, which opens the menu under it — its first line naming the restock, Batalkan
// last in red after a rule — without opening the restock; a right-click on the row opens nothing of ours; the row's own
// click still opens it.
export const NoButtonTheDotsOpenTheMenu: Story = {
  name: "No button: the ⋯ opens the menu, a right-click nothing",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const table = canvas.getByTestId("restock-requests-table");
    await rightClickOpensNothing(canvas.getByTestId("restock-row-501"), "restock-menu-501");

    await expect(within(table).getByRole("columnheader", { name: /actions/i })).toBeVisible();
    await expect(within(canvas.getByTestId("restock-row-501")).queryAllByRole("button", { name: /^restock actions$/i })).toHaveLength(1);
    const menu = await openRowSheet(canvas.getByTestId("restock-actions-501"), "restock-menu-501");
    await expect(within(menu).getByTestId("restock-menu-501-title")).toHaveTextContent("Restock #501");
    await expect(rowMenuOrder(menu)).toEqual([
      "restock-menu-501-title",
      "restock-action-edit-501",
      "restock-action-tags-501",
      "restock-action-notes-501",
      "restock-action-mark-lost-501",
      "restock-menu-501-rule",
      "restock-action-cancel-501",
    ]);
    // The risky one is drawn red — not in the plain items' colour.
    const color = (testId: string) => getComputedStyle(within(menu).getByTestId(testId)).color;
    await expect(color("restock-action-cancel-501")).not.toBe(color("restock-action-edit-501"));
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
    await closeMenu();

    // The row's own click still opens the restock.
    await userEvent.click(within(canvas.getByTestId("restock-row-501")).getByTestId("restock-value-501"));
    await canvas.findByTestId("at-restock-detail");
  },
};

// …and on a phone the card draws no ⋯: a HOLD opens the same items as a bottom sheet, and never opens the restock
// (a-phone-selling-restock-card-mirrors-the-warehouses); a tap opens it.
export const OnAPhoneTheDotsOpenASheet: Story = {
  name: "Phone: a hold opens the same items as a sheet",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(await menuOf(canvas, 501)).toEqual([
      "restock-action-edit-501",
      "restock-action-tags-501",
      "restock-action-notes-501",
      "restock-action-mark-lost-501",
      "restock-action-cancel-501",
    ]);
    const sheet = screen.getByTestId("restock-menu-501");
    await expect(within(sheet).getByTestId("restock-menu-501-title")).toHaveTextContent("Restock #501");
    await expect(within(sheet).getByTestId("restock-menu-501-rule")).toBeInTheDocument();
    await expect(canvas.queryByTestId("restock-actions-501")).toBeNull();
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
    await closeMenu();

    await userEvent.click(canvas.getByTestId("restock-value-501"));
    await canvas.findByTestId("at-restock-detail");
  },
};

/**
 * THE NOTES DIALOG GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#240): 501's ⋯ → Catatan, then Esc, three times over
 * with the pointer left where the item was; the focus is back on the ⋯ each time, never on the page.
 */
export const NotesGivesTheFocusBack: Story = {
  name: "Desktop — the notes dialog gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId("restock-row-501"), "restock-menu-501", "restock-action-notes-501");
  },
};
