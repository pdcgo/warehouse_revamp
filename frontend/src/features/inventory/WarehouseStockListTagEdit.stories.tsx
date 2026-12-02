import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam, routedPage } from "../../../.storybook/pageStory";
import { DESKTOP, PHONE, TAG_VIEWPORTS } from "../../../.storybook/restockTagKit";
import { asPlatformOnly, asRole } from "../../../.storybook/sessionScenario";
import { openRowSheet, rowMenuOrder } from "../../components/chrome/rowMenuStory";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { WarehouseStockList } from "./WarehouseStockList";

// THE STOCK LIST — WHO GETS *EDIT TAGS* (backlog #235, ubah-tag-is-in-every-tagged-lists-row-menu: the warehouse's stock
// list gets the product tags' popup "only where that box lets the warehouse write"). Nobody who reads this list may tag the
// product on its row — the product page's gate (`mayTagProduct`) asks for one of its writers IN THE TEAM THAT OWNS IT:
//
//   | reader                                          | reaches the list as                   | Edit Tags |
//   | ----------------------------------------------- | ------------------------------------- | --------- |
//   | a warehouse's Owner, Admin, Staff                | its own Products (a-warehouses-…)     | no — a warehouse never owns a product, nor writes one |
//   | Root, the Administrator                          | the root team's Inventory (/inventory) | no — the root team does not own it; they tag from Produk, picking the owning team |
//   | the admin team's monitor                         | Inventory, reading                     | no — a monitor writes nothing (no ⋯ at all) |
//
// So the row's ⋯ keeps Adjust · Move and the chips stay (the list's other stories pin the menu for a warehouse Admin).
// Gudang Pusat (11) holds Toko Melati's SKU-BERAS-5K, which carries Laris (productTagScenario.ts).

const Listed = routedPage([{ path: "/list", element: <WarehouseStockList warehouseId={11n} /> }], "/list");

const meta = {
  title: "Features/Inventory/WarehouseStockList/TagEdit",
  component: Listed,
  parameters: { signedIn: true, dataRouter: true, viewport: { options: TAG_VIEWPORTS } },
  globals: DESKTOP,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The tagged row's ⋯ (a sheet on a phone, a dropdown on a desktop) holds Adjust · Move and no Edit Tags; the chips stay. */
async function noEditTags(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const row = await canvas.findByTestId("stock-row-SKU-BERAS-5K", {}, { timeout: 5000 });
  await waitFor(() => expect([...canvas.getByTestId("stock-tags-SKU-BERAS-5K").querySelectorAll("[data-tag-type]")].map((c) => c.textContent)).toEqual(["Laris"]));

  const menu = await openRowSheet(within(row).getByTestId("row-actions-SKU-BERAS-5K"), "stock-row-menu-SKU-BERAS-5K");
  await expect(rowMenuOrder(menu)).toEqual(["stock-row-menu-SKU-BERAS-5K-title", "adjust-SKU-BERAS-5K", "move-SKU-BERAS-5K"]);
  await expect(screen.queryAllByTestId(/^edit-tags-/)).toHaveLength(0);
  await expect(screen.queryAllByTestId(/^product-list-tag-popup-/)).toHaveLength(0);
}

/** A warehouse's Owner, on its own Products: the chips, Adjust · Move — never Edit Tags (a warehouse owns no product). */
export const AWarehouseOwnerHasNoEditTags: Story = {
  name: "Warehouse Owner — the chips, no Edit Tags",
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_OWNER)();
  },
  play: async ({ canvasElement }) => noEditTags(canvasElement),
};

/** Root, on the root team's Inventory (the building picked above it): the root team owns no product — no Edit Tags. */
export const RootOnTheInventoryHasNoEditTags: Story = {
  name: "Root on Inventory — no Edit Tags",
  beforeEach: () => {
    asPlatformOnly(Role.ROOT, [])();
    asTeam(1n)();
  },
  play: async ({ canvasElement }) => noEditTags(canvasElement),
};

/** The Administrator, on the root team's Inventory — as Root: no Edit Tags. */
export const TheAdministratorOnTheInventoryHasNoEditTags: Story = {
  name: "Administrator on Inventory — no Edit Tags",
  beforeEach: () => {
    asPlatformOnly(Role.ADMINISTRATOR, [])();
    asTeam(1n)();
  },
  play: async ({ canvasElement }) => noEditTags(canvasElement),
};

/** On a phone — Root's block ⋯ opens the sheet with Adjust · Move, no Edit Tags. */
export const PhoneRootHasNoEditTags: Story = {
  name: "Phone — Root's sheet, no Edit Tags",
  globals: PHONE,
  beforeEach: () => {
    asPlatformOnly(Role.ROOT, [])();
    asTeam(1n)();
  },
  play: async ({ canvasElement }) => {
    await expect(window.innerWidth).toBe(390);
    await noEditTags(canvasElement);
  },
};
