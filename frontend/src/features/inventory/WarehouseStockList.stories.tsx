import type { Meta, StoryObj } from "@storybook/react-vite";
import { useParams } from "react-router-dom";
import { Text } from "@chakra-ui/react";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, routedPage } from "../../../.storybook/pageStory";
import { dialogGivesTheFocusBack, openRowSheet, pickRowMenuItem, rightClickOpensNothing, rowMenuOrder } from "../../components/chrome/rowMenuStory";
import { asAdminTeam, asRole } from "../../../.storybook/sessionScenario";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { WarehouseStockList, description } from "./WarehouseStockList";

// WHAT A WAREHOUSE HOLDS, on its own (the-stock-screen-lists-what-the-warehouse-has-held) — the list a warehouse's Products
// and root/admin's Inventory both draw (a-warehouses-products-is-what-it-holds). Gudang Pusat (11), served by
// warehouseStockListStub.ts; the pages' stories pin their headers, this one the list's own rules:
//
//   | story                          | the rule it pins                                                         |
//   | ------------------------------ | ------------------------------------------------------------------------ |
//   | Default                        | a row opens the warehouse product page of THAT product (`opensProduct`)   |
//   | Mobile                         | a block per product; the block opens, its ⋯ (a sheet) does not             |
//   | TheRowsDotsOpenItsMenu         | the row's ⋯ opens the menu under it: Adjust · Move; a right-click, nothing |
//   | ActionsDoNotOpenTheRow         | Move, picked from the row's ⋯ menu, opens its dialog and not the row       |
//   | WithoutOpensProductRowsStay    | without `opensProduct` a row opens nothing — root/admin's Inventory        |
//   | AMonitorIsOfferedNoActions     | the admin team reads: no menu, no ⋯, the rows still listed                 |
//
// THE ROW'S MENU (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click, #208): no act on a held product is
// a row's next step, so Adjust and Move open from the row's ⋯ on a desktop (a right-click on the row opens nothing of ours),
// from the block's ⋯ on a phone.

function AtWarehouseProduct() {
  const { productId } = useParams();
  return <Text data-testid="at-warehouse-product">{productId}</Text>;
}

const routed = (opensProduct: boolean) =>
  routedPage(
    [
      {
        path: "/list",
        element: (
          <>
            <WarehouseStockList warehouseId={11n} opensProduct={opensProduct} />
            <LocationProbe />
          </>
        ),
      },
      { path: "/inventories/products/:productId", element: <AtWarehouseProduct /> },
    ],
    "/list",
  );

const Opening = routed(true);
const Staying = routed(false);

const meta = {
  title: "Features/Inventory/WarehouseStockList",
  component: Opening,
  parameters: { signedIn: true, dataRouter: true, docs: { description: { component: description } } },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_ADMIN)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("stock-row-SKU-GULA-1K", {}, { timeout: 4000 });
  return canvas;
}

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("stock-owner-SKU-GULA-1K")).toHaveTextContent("Toko Kenanga");
    await expect(canvas.getByTestId("stock-onhand-SKU-GULA-1K")).toHaveTextContent("12");

    await userEvent.click(canvas.getByText("Gula Pasir 1kg"));
    await expect(await canvas.findByTestId("at-warehouse-product")).toHaveTextContent("73");
  },
};

export const Mobile: Story = {
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByRole("table")).toBeNull();
    const gula = within(canvas.getByTestId("stock-row-SKU-GULA-1K"));

    // The block's ⋯ opens the row's menu as a bottom sheet — named for the product, Adjust then Move.
    const sheet = await openRowSheet(gula.getByTestId("row-actions-SKU-GULA-1K"), "stock-row-menu-SKU-GULA-1K");
    await expect(within(sheet).getByTestId("stock-row-menu-SKU-GULA-1K-title")).toHaveTextContent("Product SKU-GULA-1K");
    await expect(rowMenuOrder(sheet)).toEqual(["stock-row-menu-SKU-GULA-1K-title", "adjust-SKU-GULA-1K", "move-SKU-GULA-1K"]);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("stock-row-menu-SKU-GULA-1K")).toBeNull());
    await expect(canvas.queryByTestId("at-warehouse-product")).toBeNull();

    await userEvent.click(gula.getByText("Gula Pasir 1kg"));
    await expect(await canvas.findByTestId("at-warehouse-product")).toHaveTextContent("73");
  },
};

/**
 * THE ROW'S ⋯ opens its menu under itself, its first line naming the product: Adjust, Move. A right-click on the row
 * opens nothing of ours (owner "B"). Neither opens the product.
 */
export const TheRowsDotsOpenItsMenu: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const headers = [...canvasElement.querySelectorAll("thead th")].map((th) => th.textContent?.trim());
    await expect(headers).toEqual(["Product code", "Product", "Tags", "Owner", "On hand", "Actions"]);

    // A right-click on the row opens nothing of ours — the browser's own menu (owner "B", 2026-12-01).
    await rightClickOpensNothing(canvas.getByTestId("stock-row-SKU-GULA-1K"), "stock-row-menu-SKU-GULA-1K");
    const menu = await openRowSheet(within(canvas.getByTestId("stock-row-SKU-GULA-1K")).getByTestId("row-actions-SKU-GULA-1K"), "stock-row-menu-SKU-GULA-1K");
    await expect(within(menu).getByTestId("stock-row-menu-SKU-GULA-1K-title")).toHaveTextContent("Product SKU-GULA-1K");
    await expect(rowMenuOrder(menu)).toEqual(["stock-row-menu-SKU-GULA-1K-title", "adjust-SKU-GULA-1K", "move-SKU-GULA-1K"]);
    // The menu stands under the ⋯.
    await waitFor(() =>
      expect(menu.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        within(canvas.getByTestId("stock-row-SKU-GULA-1K")).getByTestId("row-actions-SKU-GULA-1K").getBoundingClientRect().bottom - 2,
      ),
    );
    await expect(canvas.queryByTestId("at-warehouse-product")).toBeNull();
  },
};

export const ActionsDoNotOpenTheRow: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const menu = await openRowSheet(within(canvas.getByTestId("stock-row-SKU-GULA-1K")).getByTestId("row-actions-SKU-GULA-1K"), "stock-row-menu-SKU-GULA-1K");
    await pickRowMenuItem(menu, "move-SKU-GULA-1K");

    await waitFor(() => expect(screen.getByTestId("move-quantity")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("at-warehouse-product")).toBeNull();
  },
};

export const WithoutOpensProductRowsStay: Story = {
  render: () => <Staying />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByText("Gula Pasir 1kg"));
    await expect(canvas.queryByTestId("at-warehouse-product")).toBeNull();
    await expect(canvas.getByTestId("stock-row-SKU-GULA-1K")).toBeVisible();
  },
};

export const AMonitorIsOfferedNoActions: Story = {
  beforeEach: asAdminTeam(),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("stock-row-SKU-BERAS-5K")).toBeVisible();
    await expect(canvas.queryByTestId("row-actions-SKU-GULA-1K")).toBeNull();
    // A right-click on its row opens nothing of ours — the browser's own menu.
    const cell = canvas.getByTestId("stock-row-SKU-GULA-1K").querySelector("td")!;
    await userEvent.pointer({ keys: "[MouseRight]", target: cell });
    await new Promise((r) => setTimeout(r, 300));
    await expect(screen.queryByTestId("stock-row-menu-SKU-GULA-1K")).toBeNull();
  },
};

/**
 * ADJUST'S DIALOG GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#240): Gula's ⋯ → Adjust, then Esc, three times over
 * with the pointer left where the item was; the focus is back on the ⋯ each time, never on the page.
 */
export const AdjustGivesTheFocusBack: Story = {
  name: "Desktop — Adjust's dialog gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId("stock-row-SKU-GULA-1K"), "stock-row-menu-SKU-GULA-1K", "adjust-SKU-GULA-1K");
  },
};
