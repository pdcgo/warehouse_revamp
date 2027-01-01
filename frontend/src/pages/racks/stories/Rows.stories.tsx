import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { rackRow } from "../../../../.storybook/rackStub";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { RACKS_META } from "./kit";
import { dialogGivesTheFocusBack, openRowSheet, pickRowMenuItem, rightClickOpensNothing, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { layerHasTheFocus } from "../../../components/chrome/layerStory";
import { fillIn } from "../../../components/inputs/fillInStory";
import { holdForActs } from "../../../lib/holdStory";

// RACKS — a row — it opens the rack; its Edit and Delete, in the row's menu (a-rows-crucial-actions-sit-at-its-right-the-
// rest-open-on-right-click, #208): the row's ⋯ — a dropdown on a desktop — or, on a phone, the card held: Ubah, a rule, Hapus in red.
// Grouped by the part of the screen (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Racks/List/Rows",
  ...RACKS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * placement.md 12 — `warehouse:owner` opens Inventories ▸ Racks: A-01-1 and A-01-2 hold stock, B-02-1 holds nothing →
 * only the empty rack is marked "empty".
 */
export const OnlyTheEmptyRackSaysEmpty: Story = {
  name: "Only the empty rack says Empty",
  beforeEach: () => asRole(Role.WAREHOUSE_OWNER)(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("rack-row-B-02-1", {}, { timeout: 4000 });

    await expect(canvas.getByTestId("rack-empty-B-02-1")).toHaveTextContent("Empty");
    await expect(canvas.queryByTestId("rack-empty-A-01-1")).toBeNull();
    await expect(canvas.queryByTestId("rack-empty-A-01-2")).toBeNull();
    await expect(canvas.getAllByTestId(/^rack-empty-/)).toHaveLength(1);
  },
};

// A row opens the rack's detail page.
export const OpensRackDetail: Story = {
  name: "Opens its detail",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("rack-row-A-01-1"));

    await expect(await canvas.findByTestId("at-rack-detail")).toBeInTheDocument();
  },
};

// Edit is the same form, re-opened on the rack.
export const EditRack: Story = {
  name: "Edit",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("rack-row-B-02-1");

    const menu = await openRowSheet(within(canvas.getByTestId("rack-row-B-02-1")).getByTestId("rack-actions-B-02-1"), "rack-row-menu-B-02-1");
    await pickRowMenuItem(menu, "edit-rack-B-02-1");
    // The form's focus trap moves the focus to the code (its initialFocusEl) a frame after it opens, wherever the focus
    // is: the name, typed before that frame, lost its keys to the code ("Aisle" kept — #588, the late-frame probe). So
    // the focus is in first, then the name is given in one go and read back.
    const name = await screen.findByTestId("rack-name");
    await layerHasTheFocus(name);
    await fillIn(name, "Aisle B cadangan");
    await waitFor(() => expect(name).toHaveValue("Aisle B cadangan"));
    await userEvent.click(screen.getByTestId("submit-rack"));

    await waitFor(() => expect(canvas.getByTestId("rack-row-B-02-1")).toHaveTextContent("Aisle B cadangan"));
  },
};

// An empty rack deletes, after a confirm, and leaves the list.
export const DeleteAnEmptyRack: Story = {
  name: "Delete an empty rack",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("rack-row-B-02-1");

    const menu = await openRowSheet(within(canvas.getByTestId("rack-row-B-02-1")).getByTestId("rack-actions-B-02-1"), "rack-row-menu-B-02-1");
    await pickRowMenuItem(menu, "delete-rack-B-02-1");
    await userEvent.click(await screen.findByTestId("confirm-action"));

    await waitFor(() => expect(canvas.queryByTestId("rack-row-B-02-1")).toBeNull());
    await expect(rackRow(11n, "B-02-1")).toBeUndefined();
  },
};

// A rack holding stock offers no delete — the item is off and says why; move the goods off it first, which is what Move
// Goods on Rack detail is for.
export const NoDeleteWhileItHoldsStock: Story = {
  name: "Delete off, holds stock",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("rack-row-A-01-1");

    const menu = await openRowSheet(within(canvas.getByTestId("rack-row-A-01-1")).getByTestId("rack-actions-A-01-1"), "rack-row-menu-A-01-1");
    const item = within(menu).getByTestId("delete-rack-A-01-1");
    await expect(item).toHaveAttribute("data-disabled");
    await expect(within(menu).getByTestId("delete-rack-A-01-1-hint")).toHaveTextContent("Holding stock");

    await userEvent.click(item);
    await new Promise((resolve) => setTimeout(resolve, 400));
    await expect(screen.queryByTestId("confirm-action")).toBeNull();
    await expect(canvas.getByTestId("rack-row-A-01-1")).toBeInTheDocument();
  },
};

/** The colour reads as red — the error tone's foreground, whatever the exact shade. */
const isRed = (el: HTMLElement) => {
  const [r = 0, g = 0, b = 0] = (getComputedStyle(el).color.match(/\d+/g) ?? []).map(Number);
  return r > 150 && r > g * 1.5 && r > b * 1.5;
};

/**
 * THE ROW'S ⋯ (the last column, unnamed on screen) opens its menu under itself, named for the
 * rack: Ubah, a rule, Hapus last in red. A right-click on the row opens nothing of ours (owner "B"); nothing opens the rack.
 */
export const TheRowsDotsOpenTheMenu: Story = {
  name: "The row's ⋯ opens the menu",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("rack-row-A-01-2");
    const headers = [...canvasElement.querySelectorAll("thead th")].map((th) => th.textContent?.trim());
    await expect(headers).toEqual(["Code", "Name", "Description", "Products", "Stock", ""]);
    await expect(canvasElement.querySelectorAll("[data-testid^='edit-rack-'], [data-testid^='delete-rack-']")).toHaveLength(0);

    // A right-click on the row opens nothing of ours — the browser's own menu (owner "B", 2026-12-01).
    await rightClickOpensNothing(canvas.getByTestId("rack-row-A-01-2"), "rack-row-menu-A-01-2");
    const menu = await openRowSheet(within(canvas.getByTestId("rack-row-A-01-2")).getByTestId("rack-actions-A-01-2"), "rack-row-menu-A-01-2");
    await expect(within(menu).getByTestId("rack-row-menu-A-01-2-title")).toHaveTextContent("Rack A-01-2");
    await expect(rowMenuOrder(menu)).toEqual(["rack-row-menu-A-01-2-title", "edit-rack-A-01-2", "rack-row-menu-A-01-2-rule", "delete-rack-A-01-2", "delete-rack-A-01-2-hint"]);
    await expect(isRed(within(menu).getByTestId("delete-rack-A-01-2"))).toBe(true);
    await expect(isRed(within(menu).getByTestId("edit-rack-A-01-2"))).toBe(false);
    // The menu stands under the ⋯.
    await waitFor(() =>
      expect(menu.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        within(canvas.getByTestId("rack-row-A-01-2")).getByTestId("rack-actions-A-01-2").getBoundingClientRect().bottom - 2,
      ),
    );
    await expect(canvas.queryByTestId("at-rack-detail")).toBeNull();
  },
};

/** ON A PHONE a held card opens the same items as a bottom sheet; Hapus opens its confirm, the rack never opened. */
export const PhoneSheet: Story = {
  name: "Phone — a held card opens its acts",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const block = await canvas.findByTestId("rack-row-B-02-1", {}, { timeout: 4000 });
    await expect(canvas.getByTestId("racks-hold-hint")).toBeVisible();
    await expect(within(block).queryByRole("button")).toBeNull();
    const sheet = await holdForActs(block, "rack-row-menu-B-02-1");
    await expect(within(sheet).getByTestId("rack-row-menu-B-02-1-title")).toHaveTextContent("Rack B-02-1");
    await expect(rowMenuOrder(sheet)).toEqual(["rack-row-menu-B-02-1-title", "edit-rack-B-02-1", "rack-row-menu-B-02-1-rule", "delete-rack-B-02-1"]);

    await pickRowMenuItem(sheet, "delete-rack-B-02-1");
    await waitFor(() => expect(screen.getByTestId("confirm-action")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(screen.getByTestId("confirm-dismiss"));
    await waitFor(() => expect(screen.queryByTestId("confirm-action")).toBeNull());
    await new Promise((r) => setTimeout(r, 300));
    await expect(canvas.queryByTestId("at-rack-detail")).toBeNull();
    await expect(rackRow(11n, "B-02-1")).toBeDefined();
  },
};

/**
 * EDIT'S DIALOG GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#240): B-02-1's ⋯ → Edit, then Esc, three times over
 * with the pointer left where the item was; the focus is back on the ⋯ each time, never on the page.
 */
export const EditGivesTheFocusBack: Story = {
  name: "Desktop — Edit's dialog gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const row = await within(canvasElement).findByTestId("rack-row-B-02-1", {}, { timeout: 4000 });
    await dialogGivesTheFocusBack(row, "rack-row-menu-B-02-1", "edit-rack-B-02-1");
  },
};
