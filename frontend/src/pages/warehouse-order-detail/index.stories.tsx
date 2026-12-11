import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { WAREHOUSE_ORDER_DETAIL_META, loaded } from "./stories/kit";

// THE WAREHOUSE'S ORDER PAGE — one order as the building reads it (the-warehouse-order-has-its-own-page): Default and
// Mobile sit FIRST, straight under it. The same title also holds the folders below. Its rules are grouped by the part of
// the screen they are about, one file each in ./stories (stories-are-grouped-by-the-part-of-the-screen):
//
//   Actions   what can be done from it — the pick page, the print page, a return, a lost parcel; a monitor reads only
//   Entry     the two ways in — the list row's ⋯, the pick page's header
//   Header    the title that sticks, the shop and the seller as one card, back where it was opened, not found
//   Items     Barang — every rack each line came off, unplaced and unrecorded said in words, no money
//   Sections  one page of sections under a nav, Info last, the side column, how it arrives
//   Story     Catatan and Timeline — what was written, what happened, who, from which side, and why

const meta = {
  title: "Pages/Warehouse/Outbound/Orders/Detail",
  ...WAREHOUSE_ORDER_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * ORDER 101 AS THE CREW READS IT — the number and its step in the warehouse's words, whose parcel it is, what goes in it
 * and from which racks, what was written and what happened, where it is going; the pick page and the label one click
 * away. No money anywhere. The browser tab names the order the way its title does, *Order #101* — a sub-page of the
 * order, never the buyer (the-browser-tab-names-the-page-and-its-record).
 */
export const Default: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("warehouse-order-title")).toHaveTextContent("Order#101");
    await tabTitleIs("Order #101 · PDC Warehouse");
    // The step in the warehouse's words — the list's tab, not the order status's *Pending*.
    await expect(canvas.getByTestId("warehouse-order-page")).toHaveTextContent("To confirm");

    // Whose parcel it is, in Info — no card over the page (info-carries-the-subject-above-tag).
    await expect(canvas.queryByTestId("warehouse-order-subject")).toBeNull();
    const info = canvas.getByTestId("warehouse-order-info");
    await expect(within(info).getByTestId("warehouse-order-ref")).toHaveTextContent("SP-2409-8841");
    await waitFor(() => expect(within(info).getByTestId("warehouse-order-seller")).toHaveTextContent("Toko Melati"));

    await waitFor(() => expect(canvas.getByTestId("warehouse-order-rack-301-41")).toHaveTextContent("A-01-1"));
    await expect(canvas.getByTestId("warehouse-order-item-302")).toHaveTextContent("Processing");
    await expect(canvas.getByTestId("warehouse-order-norack-303")).toHaveTextContent("None");

    await expect(canvas.getByTestId("notes-list")).toHaveTextContent("Titip bubble wrap tambahan");
    await expect(canvas.getByTestId("warehouse-order-timeline")).toHaveTextContent("Order confirmed");
    await expect(canvas.getByTestId("warehouse-order-shipping")).toHaveTextContent("0812-3456-0001");

    await expect(canvas.getByTestId("warehouse-order-open-pick")).toHaveTextContent("Pick Order");
    await expect(canvas.getByTestId("warehouse-order-print")).toHaveTextContent("Print Label");

    // ⚠ NO MONEY (the-two-ends-are-two-screens): another team's cost and margin are none of the building's business.
    await expect(canvas.getByTestId("warehouse-order-page")).not.toHaveTextContent("Rp");
  },
};

/**
 * A PHONE (every-page-has-a-mobile-story) — the title's row is one row, its acts icons (a-phone-header-action-is-an-icon);
 * no section nav, only the title bar sticks, at the very top (a-phone-detail-page-has-no-section-chips); each line a block;
 * Info right under Barang; nothing runs past the screen's edge.
 */
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const pick = canvas.getByTestId("warehouse-order-open-pick");
    await expect(pick).toHaveAccessibleName("Pick Order");
    await expect(pick).toHaveTextContent("");
    await expect(canvas.getByTestId("warehouse-order-print")).toHaveTextContent("");

    await expect(canvas.queryByTestId("section-nav")).toBeNull();
    await expect(canvas.queryByTestId("section-nav-strip")).toBeNull();

    // Each line a block — the product, then its quantity and racks under it — not a table.
    const items = canvas.getByTestId("warehouse-order-items");
    await expect(items.tagName).not.toBe("TABLE");
    await waitFor(() => expect(canvas.getByTestId("warehouse-order-rack-301-41")).toBeVisible());
    const line = canvas.getByTestId("warehouse-order-item-301");
    await expect(within(line).getByTestId("warehouse-order-rack-301-41").getBoundingClientRect().top).toBeGreaterThan(
      within(line).getByText("Kaos Polos Hitam — M").getBoundingClientRect().bottom - 1,
    );

    // Info's facts down, one under another: the team under the Order ID, the person who typed it in under the team.
    const team = canvas.getByTestId("warehouse-order-seller");
    await expect(team.getBoundingClientRect().top).toBeGreaterThan(
      canvas.getByTestId("warehouse-order-ref").getBoundingClientRect().bottom - 1,
    );
    await waitFor(() => expect(canvas.getByTestId("warehouse-order-typist").getBoundingClientRect().top).toBeGreaterThan(
      team.getBoundingClientRect().bottom - 1,
    ));

    // Info — whose order it is — right under Barang and above Tag (info-carries-the-subject-above-tag).
    const itemsPanel = canvas.getByTestId("warehouse-order-items-panel");
    const info = canvas.getByTestId("warehouse-order-info-panel");
    const tags = canvas.getByTestId("warehouse-order-tags-panel");
    await expect(itemsPanel.compareDocumentPosition(info) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(info.compareDocumentPosition(tags) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // ON A PHONE A RACK PILL IS ITS CODE ALONE — the name stays its title (owner: *"di rack tidak pakai nama saat di mobile
    // baik di rack dan detail"*).
    const pill = canvas.getByTestId("warehouse-order-rack-301-41");
    await waitFor(() => expect(pill).toHaveAttribute("title", "Aisle A bawah"));
    await expect(pill).toHaveTextContent("A-01-1");
    await expect(pill).not.toHaveTextContent("Aisle A bawah");

    window.scrollTo(0, 900);
    const bar = canvas.getByTestId("warehouse-order-name-bar");
    await waitFor(() => expect(bar).toHaveAttribute("data-shown", "true"));
    await expect(Math.round(bar.getBoundingClientRect().top)).toBe(0);
    window.scrollTo(0, 0);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
