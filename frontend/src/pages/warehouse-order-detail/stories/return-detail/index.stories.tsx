import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { inTabTitleFrame, tabTitleIs } from "../../../../../.storybook/pageStory";
import { AtReturn101, WAREHOUSE_ORDER_DETAIL_META, aWaitingReturn, loaded, navSections } from "../kit";

// A RETURN'S OWN PAGE — `/inventories/returns/:orderId`, what every Retur row opens (owner: *"buat routenya sendiri di
// /inventories/returns/:id"*, a-return-has-its-own-address). It is the warehouse's order page mounted as the return's, so the
// two cannot drift: titled *Return #101*, the Retur section LEADING (the nav too), Terima Retur the header's button only,
// Back to Retur's list. Its own entry beside Pages/Warehouse/ReturnsPage, because the person reaches it from there; the
// Retur section on the ORDER's page keeps its stories under Pages/Warehouse Order/Detail/Return.
//
// A folder, as every page's (stories-are-grouped-by-the-part-of-the-screen): Default and Mobile here, then
//
//   States    Accepted — not read yet, marked ⚠, nothing left to accept
//   Address   Back to Retur's list; 103, not a return, sent to its order page

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Detail",
  ...WAREHOUSE_ORDER_DETAIL_META,
  component: AtReturn101,
  beforeEach: aWaitingReturn,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * RETURN 101, WAITING — titled as a return, not an order; Retur first, above Barang, and first in the nav; its five cards
 * "—" until Terima Retur counts them, and since when it has waited; Terima Retur the header's. The browser tab names it by
 * its number alone — the menu's Retur leads it in the app (the-browser-tab-names-the-page-and-its-record).
 */
export const Default: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const retur = await canvas.findByTestId("warehouse-order-return-panel");

    const title = canvas.getByTestId("warehouse-order-title");
    await expect(title).toHaveTextContent("Return");
    await expect(title).toHaveTextContent("#101");
    await expect(title).not.toHaveTextContent("Order");
    await tabTitleIs("#101 · PDC Warehouse");

    await expect(navSections(canvasElement)).toEqual(["return", "items", "info", "notes", "tags", "shipping", "timeline"]);
    await expect(
      retur.compareDocumentPosition(canvas.getByTestId("warehouse-order-items-panel")) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const panel = within(retur);
    await expect(panel.getByTestId("warehouse-order-return")).toHaveAttribute("data-state", "waiting");
    await expect(panel.getByTestId("warehouse-order-return-stat-products-value")).toHaveTextContent("3");
    await expect(panel.getByTestId("warehouse-order-return-stat-received")).toHaveTextContent("Not counted yet");
    await expect(panel.getByTestId("warehouse-order-return-waiting")).toHaveTextContent("Dec 2, 2026");

    // Terima Retur is the header's button — never the section's.
    await expect(panel.queryAllByRole("button")).toHaveLength(0);
    await expect(canvas.getByTestId("warehouse-order-accept-return")).toHaveTextContent("Accept Return");
    await expect(canvas.queryByTestId("not-implemented-summary")).toBeNull();
  },
};

/**
 * A PHONE (every-page-has-a-mobile-story) — no section nav (a-phone-detail-page-has-no-section-chips); Retur still the
 * first section, above Barang; Terima Retur an icon in the title's row (a-phone-header-action-is-an-icon); nothing runs
 * past the screen's edge.
 */
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const retur = await canvas.findByTestId("warehouse-order-return-panel");

    await expect(canvas.getByTestId("warehouse-order-title")).toHaveTextContent("#101");
    await expect(canvas.queryByTestId("section-nav")).toBeNull();
    await expect(
      retur.compareDocumentPosition(canvas.getByTestId("warehouse-order-items-panel")) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const accept = canvas.getByTestId("warehouse-order-accept-return");
    await expect(accept).toHaveAccessibleName("Accept Return");
    await expect(accept).toHaveTextContent("");
    await expect(accept).toBeVisible();

    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
