import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { EXPENSE_TEAM } from "../../../../.storybook/expenseFixtures";
import { dialogGivesTheFocusBack, openRowSheet, pickRowMenuItem, rightClickOpensNothing, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { ExpensesPage } from "../index";

// BIAYA'S ROW MENU (backlog #208, a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click) — an expense has no
// status steps, so no row has a button: the Aksi column holds the row's ⋯ (`expense-actions-<id>`), opening the menu under
// it (a right-click on the row opens nothing of ours — owner "B") — its first line the kind and the day, *Sesuaikan*, then *Batalkan* last in red after a rule (only
// while the expense still counts); a phone's block keeps its ⋯, now opening the same items as a bottom sheet. Both acts'
// dialogs are the page's own, beside the rows. 503 is Operational, 3rd of the month, corrected to 850.000; 504 its
// adjustment (no menu).

const Routed = routedPage([{ path: "/expenses", element: <ExpensesPage /> }], "/expenses");

const meta = {
  title: "Pages/Every Team/Accounts/Expenses/RowMenu",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(EXPENSE_TEAM)();
    asRole(Role.SELLING_OWNER)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("expense-row-503", {}, { timeout: 4000 });
  return canvas;
}

export const TheDotsOpenTheMenu: Story = {
  name: "No button: the ⋯ opens Sesuaikan · Batalkan, a right-click nothing",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(within(canvas.getByTestId("expenses-table")).getByRole("columnheader", { name: /actions/i })).toBeVisible();
    // The adjustment row offers nothing: no ⋯ there.
    await expect(canvas.queryByTestId("expense-actions-504")).toBeNull();
    const row = canvas.getByTestId("expense-row-503");
    await rightClickOpensNothing(row, "expense-menu-503");

    const menu = await openRowSheet(canvas.getByTestId("expense-actions-503"), "expense-menu-503");
    await expect(within(menu).getByTestId("expense-menu-503-title")).toHaveTextContent(/Operational · \d/);
    await expect(rowMenuOrder(menu)).toEqual(["expense-menu-503-title", "expense-adjust-503", "expense-menu-503-rule", "expense-cancel-503"]);
    const color = (testId: string) => getComputedStyle(within(menu).getByTestId(testId)).color;
    await expect(color("expense-cancel-503")).not.toBe(color("expense-adjust-503"));
    await expect(within(menu).getByTestId("expense-adjust-503").querySelector("svg")).not.toBeNull();

    // Sesuaikan opens the page's adjust dialog.
    await pickRowMenuItem(menu, "expense-adjust-503");
    await waitFor(() => expect(screen.getByRole("dialog")).toBeVisible(), { timeout: 5000 });
    await userEvent.keyboard("{Escape}");

    // An adjustment row has nothing to offer: no ⋯.
    await expect(canvas.queryByTestId("expense-actions-504")).toBeNull();
  },
};

export const OnAPhoneTheDotsOpenASheet: Story = {
  name: "Phone: the block's ⋯ opens the same items as a sheet",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const sheet = await openRowSheet(canvas.getByTestId("expense-actions-503"), "expense-menu-503");
    await expect(rowMenuOrder(sheet)).toEqual(["expense-menu-503-title", "expense-adjust-503", "expense-menu-503-rule", "expense-cancel-503"]);
    await expect(within(sheet).getByTestId("expense-menu-503-title")).toHaveTextContent(/Operational · \d/);
    // The adjustment's block carries no ⋯.
    await expect(canvas.queryByTestId("expense-actions-504")).toBeNull();
  },
};

/**
 * SESUAIKAN'S DIALOG GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#240): 503's ⋯ → Sesuaikan, then Esc, three times
 * over with the pointer left where the item was; the focus is back on the ⋯ each time, never on the page.
 */
export const AdjustGivesTheFocusBack: Story = {
  name: "Desktop — Sesuaikan's dialog gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId("expense-row-503"), "expense-menu-503", "expense-adjust-503");
  },
};
