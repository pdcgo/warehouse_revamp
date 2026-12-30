import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { escapeFrom, layerHears } from "../../components/chrome/layerStory";
import { userEvent } from "../../lib/userEventStory";
import { WAREHOUSE_ORDER_DETAIL_META, loaded } from "./stories/kit";

// THE WAREHOUSE'S ORDER PAGE — one order as the building reads it (the-warehouse-order-has-its-own-page): Default and
// Mobile sit FIRST, straight under it. The same title also holds the folders below. Its rules are grouped by the part of
// the screen they are about, one file each in ./stories (stories-are-grouped-by-the-part-of-the-screen):
//
//   Actions   the list's acts for this order, the print page, a return, a lost parcel; a monitor reads only
//   Entry     the two ways in — the list row's ⋯, the pick page's header
//   Header    the title that sticks, its two references, whose parcel it is, back where it was opened, not found
//   Items     Produk — the three cards, every rack each line came off, unplaced and unrecorded said in words, no money
//   Return    Retur, on a return alone — what came back
//   Sections  one page of sections under a nav, the side column, how it arrives
//   Story     Catatan and Riwayat — what was written, what happened, who, from which side, and why

const meta = {
  title: "Pages/Warehouse/Orders/Detail",
  ...WAREHOUSE_ORDER_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * ORDER 101 AS THE CREW READS IT — the number and its step in the warehouse's words, whose parcel it is, what goes in it
 * and from which racks, what was written and what happened, where it is going; its next step and its label one click
 * away (the-order-pages-acts-are-the-lists). No money anywhere. The browser tab names the order the way its title does, *Order #101* — a sub-page of the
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

    // Its two references under the title, whose parcel it is in Info.
    await expect(canvas.getByTestId("warehouse-order-ref")).toHaveTextContent("SP-2409-8841");
    await expect(canvas.getByTestId("warehouse-order-resi")).toBeVisible();
    const info = canvas.getByTestId("warehouse-order-info");
    await waitFor(() => expect(within(info).getByTestId("warehouse-order-seller")).toHaveTextContent("Toko Melati"));

    await waitFor(() => expect(canvas.getByTestId("warehouse-order-rack-301-41")).toHaveTextContent("A-01-1"));
    await expect(canvas.getByTestId("warehouse-order-item-302")).toHaveTextContent("Processing");
    await expect(canvas.getByTestId("warehouse-order-norack-303")).toHaveTextContent("None");

    await expect(canvas.getByTestId("notes-list")).toHaveTextContent("Titip bubble wrap tambahan");
    await expect(canvas.getByTestId("warehouse-order-timeline")).toHaveTextContent("Order confirmed");
    await expect(canvas.getByTestId("warehouse-order-shipping")).toHaveTextContent("0812-3456-0001");

    // The next step of an order at To confirm leads; its other ways forward are behind the ⋯.
    await expect(canvas.getByTestId("warehouse-order-move-confirm")).toHaveTextContent("Move forward to Picking");
    await expect(canvas.getByTestId("warehouse-order-print")).toHaveTextContent("Print Label");
    await expect(canvas.queryByTestId("warehouse-order-open-pick")).toBeNull();

    // ⚠ NO MONEY (the-two-ends-are-two-screens): another team's cost and margin are none of the building's business.
    await expect(canvas.getByTestId("warehouse-order-page")).not.toHaveTextContent("Rp");
  },
};

/**
 * A PHONE (every-page-has-a-mobile-story, a-phones-order-page-is-tabs-with-its-acts-at-the-foot) — five tabs, one shown at
 * a time, Info part of Delivery and nothing folded there; each line a block; the acts at the foot of Products alone, the
 * next step the big button named by its status, the others behind the ⋯; nothing runs past the screen's edge.
 */
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const tabs = [...canvasElement.querySelectorAll("[data-testid^='warehouse-order-tab-']")];
    await expect(tabs.map((el) => el.textContent)).toEqual(["Products", "Delivery", "Notes", "Tags", "Timeline"]);

    // Each line a block — the product, then its quantity and racks under it — not a table.
    const items = canvas.getByTestId("warehouse-order-items");
    await expect(items.tagName).not.toBe("TABLE");
    await waitFor(() => expect(canvas.getByTestId("warehouse-order-rack-301-41")).toBeVisible());
    const line = canvas.getByTestId("warehouse-order-item-301");
    await expect(within(line).getByTestId("warehouse-order-rack-301-41").getBoundingClientRect().top).toBeGreaterThan(
      within(line).getByText("Kaos Polos Hitam — M").getBoundingClientRect().bottom - 1,
    );

    // On a phone a rack pill is its code alone — the name stays its title.
    const pill = canvas.getByTestId("warehouse-order-rack-301-41");
    await waitFor(() => expect(pill).toHaveAttribute("title", "Aisle A bawah"));
    await expect(pill).toHaveTextContent("A-01-1");
    await expect(pill).not.toHaveTextContent("Aisle A bawah");

    // The acts: the status it goes to on the big button, the rest in the ⋯'s drawer, the way back none — it is at the first.
    const foot = canvas.getByTestId("warehouse-order-foot");
    await expect(Math.abs(foot.getBoundingClientRect().bottom - window.innerHeight)).toBeLessThan(2);
    await expect(within(foot).getByTestId("warehouse-order-move-confirm")).toHaveTextContent(/^Picking$/);
    await userEvent.click(within(foot).getByTestId("warehouse-order-actions"));
    const drawer = await screen.findByTestId("warehouse-order-actions-sheet");
    await layerHears(drawer);
    await expect([...drawer.querySelectorAll("button[data-testid^='warehouse-order-']")].map((el) => el.textContent)).toEqual([
      "Print Label",
      "Pick List",
      "Force Packed",
    ]);
    await escapeFrom(drawer);
    await waitFor(() => expect(screen.queryByTestId("warehouse-order-actions-sheet")).toBeNull());

    // The title sticks at the very top.
    window.scrollTo(0, 900);
    const bar = canvas.getByTestId("warehouse-order-name-bar");
    await waitFor(() => expect(bar).toHaveAttribute("data-shown", "true"));
    await expect(Math.round(bar.getBoundingClientRect().top)).toBe(0);
    window.scrollTo(0, 0);

    // Delivery holds the info too, nothing folded, and no act at the foot.
    await userEvent.click(canvas.getByTestId("warehouse-order-tab-shipping"));
    const facts = await canvas.findByTestId("warehouse-order-shipping");
    await waitFor(() => expect(within(facts).getByTestId("warehouse-order-seller")).toHaveTextContent("Toko Melati"));
    await expect(within(facts).getByTestId("warehouse-order-username")).toHaveTextContent("ani.melati88");
    await expect(canvas.queryByTestId("warehouse-order-info-toggle")).toBeNull();
    await expect(canvas.queryByTestId("warehouse-order-foot")).toBeNull();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
