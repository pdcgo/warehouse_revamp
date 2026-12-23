import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { bundleFixture } from "../../../../.storybook/bundleFixtures";
import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { dialogGivesTheFocusBack, openRowSheet, pickRowMenuItem, rightClickOpensNothing, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { BundlesPage } from "../index";

// BUNDLES — A ROW'S ACTS ARE ITS MENU (backlog #208, a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click).
// A bundle has no status step, so no row keeps a button: on a desktop the row's ⋯ (its Actions column) opens its menu
// under itself (a right-click on the row opens nothing of ours, owner "B"); on a phone the block's ⋯ opens the same
// items as a bottom sheet.
//
//   ┌ Bundle Paket Dapur ┐
//   │ ✎ Edit             │   the bundle's edit page
//   │ ────────────────── │
//   │ 🗑 Delete           │   risky: red, last — its confirm
//   └────────────────────┘
//
// Who gets which (a CS only her own bundles): ../index.stories.tsx (ACsChangesOnlyHerOwn, AnAdminChangesEvery). The page's
// own stories hold 16 already, so the menu's are this part's file (stories-are-grouped-by-the-part-of-the-screen).

const DAPUR = bundleFixture("Paket Dapur");

const Routed = routedPage(
  [
    { path: "/products/bundles", element: <BundlesPage /> },
    marker("/products/bundles/:bundleId", "at-bundle"),
    marker("/products/bundles/:bundleId/edit", "at-bundle-edit"),
  ],
  "/products/bundles",
);

const meta = {
  title: "Pages/Selling/Products/Bundles/List/RowMenu",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
  render: () => <Routed />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId(`bundle-row-${DAPUR.id}`, {}, { timeout: 4000 });
  return canvas;
}

/** The colour reads as red — the error tone's foreground, whatever the exact shade. */
const isRed = (el: HTMLElement) => {
  const [r = 0, g = 0, b = 0] = (getComputedStyle(el).color.match(/\d+/g) ?? []).map(Number);
  return r > 150 && r > g * 1.5 && r > b * 1.5;
};

/**
 * THE ROW'S ⋯ on Paket Dapur opens *Bundle Paket Dapur* under itself: Edit, a rule, Delete last in red — no Edit /
 * Delete button on a row any more; a right-click opens nothing of ours; nothing opens the bundle. Edit then opens the bundle's edit page.
 */
export const TheRowsDotsOpenTheMenu: Story = {
  name: "The row's ⋯ opens the menu",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const headers = [...canvasElement.querySelectorAll("thead th")].map((th) => th.textContent?.trim());
    await expect(headers.at(-1)).toBe("Actions");
    await expect(canvasElement.querySelectorAll("[data-testid^='edit-bundle-'], [data-testid^='delete-bundle-']")).toHaveLength(0);

    // A right-click on the row opens nothing of ours — the browser's own menu (owner "B", 2026-12-01).
    await rightClickOpensNothing(canvas.getByTestId(`bundle-row-${DAPUR.id}`), `bundle-row-menu-${DAPUR.id}`);
    const menu = await openRowSheet(within(canvas.getByTestId(`bundle-row-${DAPUR.id}`)).getByTestId(`bundle-actions-${DAPUR.id}`), `bundle-row-menu-${DAPUR.id}`);
    await expect(within(menu).getByTestId(`bundle-row-menu-${DAPUR.id}-title`)).toHaveTextContent("Bundle Paket Dapur");
    await expect(rowMenuOrder(menu)).toEqual([
      `bundle-row-menu-${DAPUR.id}-title`,
      `edit-bundle-${DAPUR.id}`,
      `bundle-row-menu-${DAPUR.id}-rule`,
      `delete-bundle-${DAPUR.id}`,
    ]);
    await expect(isRed(within(menu).getByTestId(`delete-bundle-${DAPUR.id}`))).toBe(true);
    await expect(isRed(within(menu).getByTestId(`edit-bundle-${DAPUR.id}`))).toBe(false);
    // The menu stands under the ⋯.
    await waitFor(() =>
      expect(menu.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        within(canvas.getByTestId(`bundle-row-${DAPUR.id}`)).getByTestId(`bundle-actions-${DAPUR.id}`).getBoundingClientRect().bottom - 2,
      ),
    );
    await expect(canvas.queryByTestId("at-bundle")).toBeNull();

    await pickRowMenuItem(menu, `edit-bundle-${DAPUR.id}`);
    await waitFor(() => expect(canvas.getByTestId("at-bundle-edit")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("at-bundle")).toBeNull();
  },
};

/** ON A PHONE the block's ⋯ (beside the name) opens the same items as a sheet; Delete confirms and the bundle never opened. */
export const PhoneSheet: Story = {
  name: "Phone — the block's ⋯",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const block = canvas.getByTestId(`bundle-row-${DAPUR.id}`);
    const sheet = await openRowSheet(within(block).getByTestId(`bundle-actions-${DAPUR.id}`), `bundle-row-menu-${DAPUR.id}`);
    await expect(rowMenuOrder(sheet)).toEqual([
      `bundle-row-menu-${DAPUR.id}-title`,
      `edit-bundle-${DAPUR.id}`,
      `bundle-row-menu-${DAPUR.id}-rule`,
      `delete-bundle-${DAPUR.id}`,
    ]);

    await pickRowMenuItem(sheet, `delete-bundle-${DAPUR.id}`);
    await waitFor(() => expect(screen.getByTestId("confirm-action")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(screen.getByTestId("confirm-dismiss"));
    await waitFor(() => expect(screen.queryByTestId("confirm-action")).toBeNull());
    await new Promise((r) => setTimeout(r, 300));
    await expect(canvas.queryByTestId("at-bundle")).toBeNull();
    await expect(canvas.getByTestId(`bundle-row-${DAPUR.id}`)).toBeInTheDocument();
  },
};

/**
 * DELETE'S CONFIRM GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#240): Paket Dapur's ⋯ → Delete, then Esc, three
 * times over with the pointer left where the item was; the focus is back on the ⋯ each time, never on the page.
 */
export const DeleteGivesTheFocusBack: Story = {
  name: "Desktop — Delete's confirm gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId(`bundle-row-${DAPUR.id}`), `bundle-row-menu-${DAPUR.id}`, `delete-bundle-${DAPUR.id}`);
  },
};
