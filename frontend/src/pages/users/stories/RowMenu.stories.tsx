import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { dialogGivesTheFocusBack, openRowSheet, pickRowMenuItem, rightClickOpensNothing, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { UsersPage } from "../index";

// USERS — A ROW'S ACTS ARE ITS MENU (backlog #208, a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click).
// A member has no status step, so no row keeps a button: on a desktop the row's ⋯ (`row-actions-<username>`, its Actions
// column) opens its menu under itself (a right-click on the row opens nothing of ours, owner "B"); this table stays
// a table on a phone, where the same ⋯ opens the items as a bottom sheet. The corrections first, then the risky ones in red after a rule.
//
//   the warehouse Owner on its Admin   Edit · Change Role · ── · Remove from Team
//   Root on a suspended account        Edit · Details · Reset Password · Restore · ── · Erase Personal Data
//
// Who is offered which act (the rules themselves): ../index.stories.tsx. The page's file holds 14 stories, so the menu's
// are this part's file (stories-are-grouped-by-the-part-of-the-screen).

const Routed = routedPage([{ path: "/users", element: <UsersPage /> }, marker("/users/:id", "at-user-detail")], "/users");

const meta = {
  title: "Pages/Every Team/Users/List/RowMenu",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: asTeam(11n),
} satisfies Meta<typeof Routed>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("role-dewi")).toHaveTextContent("Warehouse Owner"), { timeout: 4000 });
  return canvas;
}

/** The colour reads as red — the error tone's foreground, whatever the exact shade. */
const isRed = (el: HTMLElement) => {
  const [r = 0, g = 0, b = 0] = (getComputedStyle(el).color.match(/\d+/g) ?? []).map(Number);
  return r > 150 && r > g * 1.5 && r > b * 1.5;
};

/**
 * THE OWNER ON BUDI (the Admin): the row's ⋯ opens *User @budi* under itself — Edit, Change Role, a rule,
 * Remove from Team in red; nothing opened.
 */
export const OwnersMenu: Story = {
  name: "Owner — the row's ⋯ opens the menu",
  beforeEach: asRole(Role.WAREHOUSE_OWNER),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByRole("columnheader", { name: "Actions" })).toBeInTheDocument();

    // A right-click on the row opens nothing of ours — the browser's own menu (owner "B", 2026-12-01).
    await rightClickOpensNothing(canvas.getByTestId("user-row-budi"), "user-row-menu-budi");
    const menu = await openRowSheet(within(canvas.getByTestId("user-row-budi")).getByTestId("row-actions-budi"), "user-row-menu-budi");
    await expect(within(menu).getByTestId("user-row-menu-budi-title")).toHaveTextContent("User @budi");
    await expect(rowMenuOrder(menu)).toEqual([
      "user-row-menu-budi-title",
      "edit-budi",
      "change-role-budi",
      "user-row-menu-budi-rule",
      "remove-budi",
    ]);
    await expect(isRed(within(menu).getByTestId("remove-budi"))).toBe(true);
    await expect(isRed(within(menu).getByTestId("change-role-budi"))).toBe(false);
    // The menu stands under the ⋯.
    await waitFor(() =>
      expect(menu.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        within(canvas.getByTestId("user-row-budi")).getByTestId("row-actions-budi").getBoundingClientRect().bottom - 2,
      ),
    );
    await expect(canvas.queryByTestId("at-user-detail")).toBeNull();

    await pickRowMenuItem(menu, "remove-budi");
    await waitFor(() => expect(screen.getByTestId("confirm-action")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(screen.getByTestId("confirm-dismiss"));
    await waitFor(() => expect(screen.queryByTestId("confirm-action")).toBeNull());
    await expect(canvas.queryByTestId("at-user-detail")).toBeNull();
  },
};

/**
 * ROOT ON A SUSPENDED ACCOUNT (Citra, All User): Restore is no risk — it sits with the corrections; Erase Personal Data is
 * last, red, after the rule. Details stays: a row here does not open the person (only the name does, for Root).
 */
export const RootsMenuOnASuspendedAccount: Story = {
  name: "Root — Restore plain, Erase last",
  beforeEach: asRole(Role.ROOT),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId("users-tab-all"));
    await waitFor(() => expect(canvas.getByTestId("role-fajar")).toHaveTextContent("Root"), { timeout: 4000 });
    // The team tab's list unmounts a frame after the switch; until then Citra, in both lists, has two rows (#378's
    // allUsers in ../index.stories.tsx, #383).
    await waitFor(() => expect(canvas.getAllByTestId("users-table")).toHaveLength(1));

    const menu = await openRowSheet(within(canvas.getByTestId("user-row-citra")).getByTestId("row-actions-citra"), "user-row-menu-citra");
    await expect(rowMenuOrder(menu)).toEqual([
      "user-row-menu-citra-title",
      "edit-citra",
      "details-citra",
      "reset-password-citra",
      "suspend-citra",
      "user-row-menu-citra-rule",
      "erase-citra",
    ]);
    await expect(within(menu).getByTestId("suspend-citra")).toHaveTextContent("Restore");
    await expect(isRed(within(menu).getByTestId("suspend-citra"))).toBe(false);
    await expect(isRed(within(menu).getByTestId("erase-citra"))).toBe(true);
    await expect(canvas.queryByTestId("at-user-detail")).toBeNull();
  },
};

/** ON A PHONE each row keeps its ⋯ (`row-actions-<username>`), opening the same items as a sheet; Change Role opens its dialog. */
export const PhoneSheet: Story = {
  name: "Phone — the row's ⋯",
  globals: { viewport: { value: "mobile2" } },
  beforeEach: asRole(Role.WAREHOUSE_OWNER),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const sheet = await openRowSheet(canvas.getByTestId("row-actions-budi"), "user-row-menu-budi");
    await expect(rowMenuOrder(sheet)).toEqual([
      "user-row-menu-budi-title",
      "edit-budi",
      "change-role-budi",
      "user-row-menu-budi-rule",
      "remove-budi",
    ]);

    await pickRowMenuItem(sheet, "change-role-budi");
    await waitFor(() => expect(screen.getByTestId("change-role-dialog")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("at-user-detail")).toBeNull();
  },
};

/**
 * REMOVE'S CONFIRM GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#240): the owner on Budi's ⋯ → Remove from Team,
 * then Esc, three times over with the pointer left where the item was; the focus is back on the ⋯ each time.
 */
export const RemoveGivesTheFocusBack: Story = {
  name: "Desktop — Remove's confirm gives the focus back to the ⋯",
  beforeEach: asRole(Role.WAREHOUSE_OWNER),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId("user-row-budi"), "user-row-menu-budi", "remove-budi");
  },
};
