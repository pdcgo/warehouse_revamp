import type { Meta, StoryObj } from "@storybook/react-vite";
import { useParams } from "react-router-dom";
import { Text } from "@chakra-ui/react";
import { expect, screen, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, routedPage } from "../../../.storybook/pageStory";
import { dialogGivesTheFocusBack, openRowSheet, pickRowMenuItem, rightClickOpensNothing, rowMenuOrder } from "../../components/chrome/rowMenuStory";
import { aWordIsOneRead } from "../../components/chrome/settledSearchStory";
import { inventoryClient } from "../../api/clients";
import { asAdminTeam, asRole } from "../../../.storybook/sessionScenario";
import { warehouseStockScenario } from "../../../.storybook/warehouseStockListStub";
import { WarehouseStockListDataType } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { formatRupiah } from "../../lib/money";
import { userEvent } from "../../lib/userEventStory";
import { WarehouseStockList, description } from "./WarehouseStockList";

// WHAT A WAREHOUSE HOLDS, on its own (the-stock-screen-lists-what-the-warehouse-has-held) — the list a warehouse's Products
// and root/admin's Inventory both draw (a-warehouses-products-is-what-it-holds). Gudang Pusat (11), served by
// warehouseStockListStub.ts; the pages' stories pin their headers, this one the list's own rules:
//
//   | story                          | the rule it pins                                                         |
//   | ------------------------------ | ------------------------------------------------------------------------ |
//   | Default                        | a row opens the warehouse product page of THAT product (`opensProduct`)   |
//   | Mobile                         | a block per product, led by its picture line, its value + count line;     |
//   |                                | the block opens, its ⋯ (a sheet) does not                                  |
//   | TheRowsDotsOpenItsMenu         | the row's ⋯ opens the menu under it: Adjust · Move; a right-click, nothing |
//   | ActionsDoNotOpenTheRow         | Move, picked from the row's ⋯ menu, opens its dialog and not the row       |
//   | WithoutOpensProductRowsStay    | without `opensProduct` a row opens nothing — root/admin's Inventory        |
//   | AMonitorIsOfferedNoActions     | the admin team reads: no menu, no ⋯, the rows still listed                 |
//   | TheRowShowsItsProductAndFigures| one product cell (picture · name · code), Stock value, Last counted badge |
//   | ThePictureOpensBigNotTheRow    | a click on the picture opens it big; the row stays; no picture, no button  |
//   | TheCodeCopiesNotTheRow         | a click on the code copies it; the row stays                               |
//   | TheReadAsksTheFigures          | ONE read asks the product, stock, figures and totals — no owner = 0        |
//
// THE SELLING SHAPE (#446, the-warehouse-product-pages-take-the-selling-shape, accepted with the picture in the list): the
// summary cards, the owner filter and Reset are the pages' stories (pages/products/stories/WarehouseSummary.stories.tsx,
// pages/inventory/index.stories.tsx); this file pins the rows.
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

    // The block leads with the product as the table's cell — its picture, its name, its code (#446 🔄) — and ends on
    // one line of what it is worth and when it was last counted here.
    await expect(gula.getByTestId("product-list-item-image-73")).toBeVisible();
    await expect(gula.getByTestId("product-list-item-sku-73")).toHaveTextContent("SKU-GULA-1K");
    await expect(gula.getByTestId("stock-figures-SKU-GULA-1K")).toHaveTextContent(formatRupiah(156_000));
    await expect(gula.getByTestId("stock-counted-SKU-GULA-1K")).toHaveAttribute("data-state", "overdue");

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
    await expect(headers).toEqual(["Product", "Tags", "Owner", "On hand", "Stock value", "Last counted", "Actions"]);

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

/**
 * THE ROW IN THE SELLING SHAPE (#446, the-warehouse-product-pages-take-the-selling-shape + its 🔄): ONE product cell — the
 * picture, the name, the code under it — then Tags · Owner · On hand · Stock value · Last counted. The value is its units
 * × their cost (Rp 0 at 0 units); the count a badge: green within two weeks, amber past them, grey never. An archived
 * product's label sits at the cell's end; a product with no picture draws the placeholder, which is no button.
 */
export const TheRowShowsItsProductAndFigures: Story = {
  name: "Desktop — the product cell, its value and its last count",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // The code rides the product's cell, under its name — no column of its own.
    const gula = within(canvas.getByTestId("stock-product-SKU-GULA-1K"));
    await expect(gula.getByText("Gula Pasir 1kg")).toBeVisible();
    await expect(gula.getByTestId("product-list-item-sku-73")).toHaveTextContent("SKU-GULA-1K");
    await expect(gula.getByTestId("product-list-item-image-73")).toBeVisible();

    await expect(canvas.getByTestId("stock-value-SKU-BERAS-5K")).toHaveTextContent(formatRupiah(496_000));
    await expect(canvas.getByTestId("stock-value-SKU-GULA-1K")).toHaveTextContent(formatRupiah(156_000));
    await expect(canvas.getByTestId("stock-counted-SKU-BERAS-5K")).toHaveAttribute("data-state", "fresh");
    await expect(canvas.getByTestId("stock-counted-SKU-GULA-1K")).toHaveAttribute("data-state", "overdue");
    await expect(canvas.getByTestId("stock-counted-SL-03-ANG-003")).toHaveAttribute("data-state", "never");
    await expect(canvas.getByTestId("stock-counted-SL-03-ANG-003")).toHaveTextContent("Never");

    // A row at 0 stays, worth Rp 0 — never "unknown": every batch carries its price.
    await expect(canvas.getByTestId("stock-onhand-SL-03-ANG-002")).toHaveTextContent("0");
    await expect(canvas.getByTestId("stock-value-SL-03-ANG-002")).toHaveTextContent(formatRupiah(0));

    // The archived label at the product cell's end.
    await expect(within(canvas.getByTestId("stock-product-SL-03-ANG-001-L")).getByTestId("stock-archived-SL-03-ANG-001-L")).toBeVisible();

    // Tepung carries no picture: the placeholder, no button.
    await expect(canvas.queryByTestId("product-list-item-image-702")).toBeNull();
    await expect(within(canvas.getByTestId("stock-product-SL-03-ANG-003")).getByText("Tepung Terigu Serbaguna 1kg — Satuan")).toBeVisible();
  },
};

/**
 * THE PICTURE OPENS BIG (#446 🔄, a-small-picture-opens-its-preview): a click on a row's picture opens it, titled with the
 * product's name and its code under it — and does NOT also open the product.
 */
export const ThePictureOpensBigNotTheRow: Story = {
  name: "Desktop — the picture opens big, not the row",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(canvas.getByTestId("product-list-item-image-74"));
    const dialog = await body.findByTestId("image-preview", {}, { timeout: 5000 });
    await waitFor(() => expect(dialog).toBeVisible(), { timeout: 5000 });
    await expect(dialog).toHaveTextContent("Beras Pandan Wangi 5kg");
    await expect(dialog).toHaveTextContent("SKU-BERAS-5K");
    // Still on the list — the click stayed in the cell.
    await expect(canvas.queryByTestId("at-warehouse-product")).toBeNull();
  },
};

/** THE CODE COPIES, the row stays (ProductListItem `productCodeCopyable`): a click on the code never opens the product. */
export const TheCodeCopiesNotTheRow: Story = {
  name: "Desktop — the code copies, not the row",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("product-list-item-sku-73"));
    await new Promise((r) => setTimeout(r, 300));
    await expect(canvas.queryByTestId("at-warehouse-product")).toBeNull();
    await expect(canvas.getByTestId("stock-row-SKU-GULA-1K")).toBeVisible();
  },
};

/**
 * ONE READ carries the shape (#446 phase B): WarehouseStockList asks the product (its picture on it), the stock, each
 * row's FIGURES and the list's TOTALS — no read of its own for any of them — with no owner picked sent as 0, and no
 * reprint count without a heading to put it in.
 */
export const TheReadAsksTheFigures: Story = {
  name: "One read asks the figures and the totals",
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);

    const asks = warehouseStockScenario.requests;
    await expect(asks.length).toBeGreaterThan(0);
    const last = asks[asks.length - 1]!;
    await expect([...last.dataRequest].sort()).toEqual(
      [
        WarehouseStockListDataType.PRODUCT,
        WarehouseStockListDataType.STOCK,
        WarehouseStockListDataType.FIGURES,
        WarehouseStockListDataType.TOTALS,
      ].sort(),
    );
    await expect(last.filter?.ownerTeamId).toBe(0n);
    await expect(last.warehouseId).toBe(11n);
  },
};

// A TYPED WORD IS ONE READ, AND ITS KEYS DRAW THE SEARCH BOX ALONE (#500,
// the-list-searches-settle-in-their-box-warehouse-first): the box holds the word while it is typed (SettledSearch) and
// hands the list the word once typing pauses — no key draws the strip, so none draws the page or a row, and no prefix
// of the word is ever asked.
export const ATypedWordIsOneRead: Story = {
  name: "A typed word is one read",
  play: async ({ canvasElement }) => {
    await aWordIsOneRead(canvasElement, {
      search: "inventory-search",
      strip: "inventory-filter",
      word: "bera",
      reads: [[inventoryClient, "warehouseStockList"]],
    });
  },
};
