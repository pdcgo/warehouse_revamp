import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { At503, WAREHOUSE_DETAIL_META, loaded } from "./stories/kit";

// RESTOCK WAREHOUSE DETAIL — the screen as it opens: Default and Mobile sit FIRST, straight under RestockWarehouseDetail
// (owner). The same title also holds the folders below. Its rules are grouped
// by the part of the screen they are about, one file each in ./stories (stories-are-grouped-by-the-part-of-the-screen):
//
//   Actions     the title row's acts, by status
//   Payment     the total, the courier's charge owed back, its slip, the label photo it opens
//   Products    the count, where the units went, the broken units' photo and rack
//   SignForBox  Sign for Box — its dialog, and the move to arrived
//   States      the delivery in each other status, as it opens
//   PhoneTabs   a phone's tabs — Kiriman's list, Tag and Catatan with their button at the foot
//   Timeline    the selling team's edit in the warehouse's trail

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/Detail",
  ...WAREHOUSE_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * An ongoing delivery at Gudang Pusat — THE SCREEN RULES AND THE SELLING PAGE'S SHAPE
 * (the-warehouse-restock-detail-follows-the-screen-rules): the tracking number is the title, never the order id; the
 * sections are one page under a nav; the selling team's note is read, with no Ubah. And THE BOX, NOT THE PURCHASE
 * (the-warehouse-reads-the-box-not-the-purchase): no Pembayaran, no supplier, no price or line total. The browser tab
 * names the restock by that tracking number (the-browser-tab-names-the-page-and-its-record).
 */
export const Default: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("restock-detail-title")).toHaveTextContent("JNE0123456789");
    await tabTitleIs("JNE0123456789 · PDC Warehouse");
    await expect(canvas.queryByTestId("restock-detail-invoice")).toBeNull();
    await expect(canvas.getByTestId("restock-detail-from")).toHaveTextContent("Toko Melati");
    await expect(canvas.queryByTestId("restock-detail-paid-from")).toBeNull();

    // THE BOX FIRST (the-restock-page-leads-with-the-box): Produk leads the nav, then Kiriman.
    const nav = [...canvasElement.querySelectorAll<HTMLElement>("[data-testid^='section-nav-']")].map((el) => el.dataset.testid);
    await expect(nav.slice(0, 2)).toEqual(["section-nav-products", "section-nav-delivery"]);
    for (const key of ["note", "timeline"]) {
      await expect(nav).toContain(`section-nav-${key}`);
    }
    await expect(canvas.queryAllByTestId("section-nav-payment")).toHaveLength(0);
    await expect(canvas.queryByTestId("restock-detail-total")).toBeNull();
    await expect(canvas.queryAllByTestId(/^restock-detail-supplier-/)).toHaveLength(0);
    await expect(canvas.getByTestId("restock-detail-items")).not.toHaveTextContent("Rp");

    // The notes, one timeline (a-restocks-notes-are-a-timeline-added-to-never-edited): the selling team's read here, no Ubah.
    const notes = canvas.getByTestId("restock-detail-note-section");
    await waitFor(() => expect(within(notes).getByTestId("restock-note-list")).toHaveTextContent("Untuk promo 10.10"));
    await expect(within(notes).queryByRole("button", { name: /^edit$/i })).toBeNull();
  },
};

// A PHONE (every-page-has-a-mobile-story) — the title row's acts are their icons (a-phone-header-action-is-an-icon), its
// badges a line under the resi; the sections are tabs, Produk first (the-phones-warehouse-restock-is-in-tabs); each line is a
// block, no headings (a-phone-reads-each-line-as-a-block); nothing runs past the screen's edge (nothing-runs-past-a-phones-edge). 503 is counted in, so its blocks carry the problems and places.
export const Mobile: Story = {
  name: "Mobile",
  render: () => <At503 />,
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("restock-action-labels-503")).toHaveAccessibleName("Print");
    const items = canvas.getByTestId("restock-detail-items");
    await expect(within(items).queryAllByRole("columnheader")).toHaveLength(0);
    const rice = canvas.getByTestId("restock-detail-item-74");
    await expect(within(rice).getByTestId("restock-detail-broken-74-note")).toHaveTextContent("Karung sobek");
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

    // THE SECTIONS ARE TABS — every pill in sight, on as many rows as they need, Produk picked and the one panel shown.
    const tabs = canvas.getAllByRole("tab");
    await expect(tabs.map((tab) => tab.textContent)).toEqual(["Products", "Delivery", "Tags", "Note", "Timeline"]);
    await expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    for (const tab of tabs) {
      await expect(tab.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    }
    await expect(tabs[4]!.getBoundingClientRect().top).toBeGreaterThan(tabs[0]!.getBoundingClientRect().bottom);
    const panel = canvas.getByRole("tabpanel", { name: "Products" });
    await expect(panel).toBe(canvas.getByTestId("restock-detail-products"));
    await expect(canvas.queryByTestId("restock-detail-info")).toBeNull();

    // PRODUK IS NO CARD ON A PHONE (a-phone-detail-pages-sections-are-not-cards) — the panel lies on the page; each
    // product line keeps its own card. Tag, Catatan and Riwayat keep theirs — stories/PhoneTabs.
    await expect(getComputedStyle(panel).borderTopWidth).toBe("0px");
    for (const id of ["restock-detail-item-74", "restock-detail-item-72"]) {
      await expect(getComputedStyle(canvas.getByTestId(id)).borderTopWidth).toBe("1px");
    }

    // READ AT ARM'S LENGTH (a-phones-text-is-a-size-up) — the product's name 14px, everything under it 13.
    await expect(getComputedStyle(within(rice).getByText("Beras Pandan Wangi 5kg")).fontSize).toBe("14px");
    for (const id of [
      "product-list-item-sku-74",
      "restock-detail-ordered-74-pill",
      "restock-detail-broken-74-note",
      "restock-detail-broken-74-kind",
      "restock-detail-broken-74-value",
    ]) {
      await expect(getComputedStyle(within(rice).getByTestId(id)).fontSize).toBe("13px");
    }

    // THE TITLE BEGINS WHERE THE PAGE DOES — the sticky strip over it has no height and leaves no gap.
    await expect(
      canvas.getByTestId("restock-detail-title").getBoundingClientRect().top -
        canvas.getByTestId("restock-detail-page").getBoundingClientRect().top,
    ).toBeLessThan(8);

    // THE BADGES UNDER THE RESI (the-phones-restock-badges-sit-under-the-resi) — Accepted and 1 missing on a line of their own, under the title.
    const title = canvas.getByTestId("restock-detail-title");
    const badges = canvas.getByTestId("restock-detail-badges");
    await expect(within(badges).getByTestId("restock-detail-status")).toHaveTextContent("Accepted");
    await expect(within(badges).getByTestId("restock-detail-missing")).toHaveTextContent("1 missing");
    await expect(badges.getBoundingClientRect().top).toBeGreaterThanOrEqual(title.getBoundingClientRect().bottom - 0.5);
    // The sticky bar's copy too.
    const bar = canvas.getByTestId("restock-detail-name-bar");
    const barBadges = within(bar).getByTestId("restock-detail-sticky-badges");
    await expect(barBadges).toHaveTextContent(/Accepted.*1 missing/);
    await expect(barBadges.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      // The bar is aria-hidden until the title scrolls behind it, so its heading is read as hidden.
      within(bar).getByRole("heading", { hidden: true }).getBoundingClientRect().bottom - 0.5,
    );
  },
};
