import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { noRacksAt } from "../../../../.storybook/rackStub";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { RACKS_META } from "./kit";
import { holdCard } from "../../../lib/holdStory";
import { openRowSheet, rowMenuOrder } from "../../../components/chrome/rowMenuStory";

// RACKS — who sets them up (placement.md given 9, *cannot create rack*; the-accept-page-points-to-the-racks-page: staff
// reach Racks and are refused the create there). The warehouse's Owner and Admin are offered New Rack and a row's Edit
// and Delete; staff read the same list — its figures, its rows, a row opening the rack, where they move goods
// (any-warehouse-member-may-move-goods) — and are offered none of the three, nor the empty list's "register the first".
// The server refuses staff all three (rack.proto; inventory_v1/placement_acceptance_test.go).
// Grouped by the part of the screen (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Racks/List/Roles",
  ...RACKS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every set-up control on the list — New Rack, each row's Edit and Delete, and a phone block's ⋯ that holds them. */
function setUpControls(canvasElement: HTMLElement) {
  return canvasElement.querySelectorAll(
    '[data-testid="open-create-rack"], [data-testid^="edit-rack-"], [data-testid^="delete-rack-"], [data-testid^="rack-actions-"]',
  );
}

/** A role that sets racks up gets Edit and Delete in a row's menu — its ⋯ in the Actions column — and New Rack opens the form. */
async function offersTheSetUp(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("rack-row-B-02-1", {}, { timeout: 4000 });

  await expect(canvas.getByRole("columnheader", { name: "Actions" })).toBeInTheDocument();
  await expect(canvas.getByTestId("rack-actions-B-02-1")).toBeVisible();
  const menu = await openRowSheet(within(canvas.getByTestId("rack-row-B-02-1")).getByTestId("rack-actions-B-02-1"), "rack-row-menu-B-02-1");
  await expect(rowMenuOrder(menu)).toEqual(["rack-row-menu-B-02-1-title", "edit-rack-B-02-1", "rack-row-menu-B-02-1-rule", "delete-rack-B-02-1"]);
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByTestId("rack-row-menu-B-02-1")).toBeNull());

  await userEvent.click(canvas.getByTestId("open-create-rack"));
  await waitFor(() => expect(screen.getByTestId("rack-code")).toBeVisible(), { timeout: 5000 });
}

/** The Owner sets the racks up — New Rack, Edit and Delete. */
export const OwnerSetsUpTheRacks: Story = {
  name: "Owner sets up",
  beforeEach: asRole(Role.WAREHOUSE_OWNER),
  play: async ({ canvasElement }) => offersTheSetUp(canvasElement),
};

/** So does the Admin. */
export const AdminSetsUpTheRacks: Story = {
  name: "Admin sets up",
  beforeEach: asRole(Role.WAREHOUSE_ADMIN),
  play: async ({ canvasElement }) => offersTheSetUp(canvasElement),
};

/**
 * STAFF READ, AND SET NOTHING UP — the same three racks and figures, no New Rack, no Edit, no Delete and no Actions
 * column; a row still opens the rack, where staff move goods.
 */
export const StaffSetsNoRackUp: Story = {
  name: "Staff, no set-up",
  beforeEach: asRole(Role.WAREHOUSE_STAFF),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("rack-row-B-02-1", {}, { timeout: 4000 });
    await waitFor(() => expect(canvas.getByTestId("racks-stat-racks")).toHaveTextContent("3"));
    await expect(canvas.getByTestId("rack-stock-A-01-1")).toHaveTextContent("25");

    await expect(setUpControls(canvasElement)).toHaveLength(0);
    await expect(canvas.queryByRole("columnheader", { name: "Actions" })).toBeNull();
    // A right-click on a row opens nothing of ours — the browser's own menu.
    await userEvent.pointer({ keys: "[MouseRight]", target: canvas.getByTestId("rack-row-A-01-1").querySelector("td")! });
    await new Promise((r) => setTimeout(r, 300));
    await expect(screen.queryByTestId("rack-row-menu-A-01-1")).toBeNull();

    await userEvent.click(canvas.getByTestId("rack-row-A-01-1"));
    await expect(await canvas.findByTestId("at-rack-detail")).toBeInTheDocument();
  },
};

/**
 * On a phone too — no New Rack icon in the header, and a block holds no Edit or Delete (a-phone-card-with-acts-is-held-
 * for-them): no hold hint, and a held block opens no menu. The block still reads its counts, as two badges.
 */
export const StaffPhoneSetsNoRackUp: Story = {
  name: "Phone · staff",
  globals: { viewport: { value: "mobile1" } },
  beforeEach: asRole(Role.WAREHOUSE_STAFF),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = await canvas.findByTestId("rack-row-A-01-1", {}, { timeout: 4000 });
    await waitFor(() => expect(within(row).getByTestId("rack-products-A-01-1")).toHaveTextContent(/^3 products$/));
    await expect(within(row).getByTestId("rack-stock-A-01-1")).toHaveTextContent(/^25 pcs$/);

    await expect(setUpControls(canvasElement)).toHaveLength(0);
    await expect(canvas.queryByTestId("racks-hold-hint")).toBeNull();
    await holdCard(row);
    await expect(screen.queryByTestId("rack-row-menu-A-01-1")).toBeNull();
  },
};

/** A warehouse with no rack yet, to staff: that there is none — no "register the first", no New Rack in the hint. */
export const StaffNoRacksYet: Story = {
  name: "No racks yet · staff",
  beforeEach: () => {
    asRole(Role.WAREHOUSE_STAFF)();
    noRacksAt(11n);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByTestId("racks-empty", {}, { timeout: 4000 });

    await expect(empty).toHaveTextContent("No racks yet");
    await expect(empty).not.toHaveTextContent("Register the racks this warehouse has");
    await expect(within(empty).queryByRole("button")).toBeNull();
    await expect(setUpControls(canvasElement)).toHaveLength(0);
  },
};
