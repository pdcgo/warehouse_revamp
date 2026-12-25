import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { userEvent } from "../../lib/userEventStory";
import { RETURN_DETAIL_META, loaded } from "./stories/kit";

// A RETURN'S OWN PAGE — `/inventories/returns/:orderId`, what every Retur row opens (a-return-has-its-own-address), in the
// shape of the warehouse's restock and transfer pages. Default and Mobile here, then a file per part
// (stories-are-grouped-by-the-part-of-the-screen):
//
//   Facts     Kiriman and Info — what leads, and what is folded
//   States    accepted — when and by whom, its count not read yet
//   Accept    who is offered Terima Retur
//   Address   Back to Retur's list; an order that is no return
//   Counted   an accepted return's lines with their count — sample figures

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Detail",
  ...RETURN_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * RETURN 101, WAITING — titled as a return with its state beside it, its order id and resi as pills under the title; the
 * goods lead, their cards and columns "—" until Terima Retur counts them; Terima Retur the header's. The browser tab names it
 * by its number alone — the menu's Retur leads it in the app (the-browser-tab-names-the-page-and-its-record).
 */
export const Default: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    const canvas = within(canvasElement);

    await expect(canvas.getByRole("heading", { name: "Return #101" })).toBeVisible();
    await expect(canvas.getByTestId("warehouse-order-return-state")).toHaveTextContent(/^Waiting$/);
    await expect(canvas.queryByTestId("warehouse-order-return-goes-to")).toBeNull();
    await tabTitleIs("#101 · PDC Warehouse");

    const nav = canvas.getByTestId("section-nav");
    await expect([...nav.querySelectorAll<HTMLElement>("[data-section]")].map((el) => el.dataset.section)).toEqual([
      "products",
      "delivery",
      "info",
      "tags",
      "note",
      "timeline",
    ]);

    const goods = within(canvas.getByTestId("return-detail-products"));
    await expect(goods.getByTestId("warehouse-order-return")).toHaveAttribute("data-state", "waiting");
    await expect(goods.getByTestId("warehouse-order-return-stat-products-value")).toHaveTextContent("3");
    await expect(goods.getByTestId("warehouse-order-return-stat-received")).toHaveTextContent("Not counted yet");
    await expect(goods.getAllByRole("columnheader").map((head) => head.textContent)).toEqual([
      "Product",
      "Ordered",
      "Received",
      "Good",
      "Broken",
      "Missing",
    ]);

    await expect(canvas.getByTestId("warehouse-order-accept-return")).toHaveTextContent("Accept Return");
    await expect(canvas.queryByTestId("not-implemented-summary")).toBeNull();
    // The building reads no seller's money (a-warehouse-sees-no-seller-money).
    await expect(canvasElement).not.toHaveTextContent("Rp");
  },
};

/**
 * A PHONE (every-page-has-a-mobile-story) — the sections are tabs, one at a time, Info part of Kiriman; Terima Retur the big
 * button at the foot of Produk (a-phone-pages-main-act-is-the-big-button-at-the-foot); nothing runs past the screen's edge.
 */
export const Mobile: Story = {
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    const canvas = within(canvasElement);

    await expect(canvas.getByRole("heading", { name: "Return #101" })).toBeVisible();
    await expect([...canvasElement.querySelectorAll("[data-testid^='return-detail-tab-']")].map((el) => el.textContent)).toEqual([
      "Products",
      "Delivery",
      "Tags",
      "Notes",
      "Timeline",
    ]);
    const accept = canvas.getByTestId("warehouse-order-accept-return");
    await expect(accept).toHaveTextContent("Accept Return");
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

    // Kiriman holds the info too, nothing folded; the foot button is Produk's alone.
    await userEvent.click(canvas.getByTestId("return-detail-tab-delivery"));
    const delivery = await canvas.findByTestId("return-detail-delivery");
    await waitFor(() => expect(within(delivery).getByTestId("warehouse-order-return-created")).toBeVisible());
    await expect(within(delivery).getByTestId("warehouse-order-return-buyer")).toBeVisible();
    await expect(within(delivery).queryByTestId("warehouse-order-shipping-toggle")).toBeNull();
    await expect(canvas.queryByTestId("warehouse-order-accept-return")).toBeNull();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
