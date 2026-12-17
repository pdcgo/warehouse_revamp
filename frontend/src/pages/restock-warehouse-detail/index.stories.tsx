import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { At503, WAREHOUSE_DETAIL_META, loaded } from "./stories/kit";

// RESTOCK WAREHOUSE DETAIL — the screen as it opens: Default and Mobile sit FIRST, straight under RestockWarehouseDetail
// (owner: *"default dan mobile taruh di depan saja"*). The same title also holds the folders below. Its rules are grouped
// by the part of the screen they are about, one file each in ./stories (stories-are-grouped-by-the-part-of-the-screen):
//
//   Actions     the title row's acts, by status
//   Payment     the total, the courier's charge owed back, its slip, the label photo it opens
//   Products    the count, where the units went, the broken units' photo and rack
//   SignForBox  Sign for Box — its dialog, and the move to arrived
//   States      the delivery in each other status, as it opens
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
// badges a line under the resi; each line is a block, no headings (a-phone-reads-each-line-as-a-block); no section nav;
// nothing runs past the screen's edge (nothing-runs-past-a-phones-edge). 503 is counted in, so its blocks carry the problems and places.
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

    // A LINE IS NOT A CARD (owner, 2026-12-17: *"di mobile cardnya sepertinya tidak perlu"*, a-phones-lines-are-not-cards) —
    // no border of its own inside the Produk card; one rule between the rice and the tea, none after the last.
    for (const id of ["restock-detail-item-74", "restock-detail-item-72"]) {
      await expect(getComputedStyle(canvas.getByTestId(id)).borderTopWidth).toBe("0px");
    }
    await expect(items.children).toHaveLength(3);
    await expect(items.lastElementChild).toBe(canvas.getByTestId("restock-detail-item-72"));

    // NO SECTION NAV ON A PHONE (owner, 2026-12-17: *"di mobile navigasi tidak perlu, kedepannya juga begitu"*,
    // a-phone-detail-page-has-no-section-chips) — neither the chips over the page nor the side list.
    await expect(canvas.queryByRole("navigation", { name: "Restock sections" })).toBeNull();
    await expect(canvasElement.querySelectorAll("[data-testid^='section-nav-']")).toHaveLength(0);

    // THE BADGES UNDER THE RESI (*"bagde diterima kurang dsb taruh di bawah resinya"*,
    // the-phones-restock-badges-sit-under-the-resi) — Accepted and 1 missing on a line of their own, under the title.
    const title = canvas.getByTestId("restock-detail-title");
    const badges = canvas.getByTestId("restock-detail-badges");
    await expect(within(badges).getByTestId("restock-detail-status")).toHaveTextContent("Accepted");
    await expect(within(badges).getByTestId("restock-detail-missing")).toHaveTextContent("1 missing");
    await expect(badges.getBoundingClientRect().top).toBeGreaterThanOrEqual(title.getBoundingClientRect().bottom - 0.5);
    // The sticky bar's copy too (*"badge di bawah juga untuk yang sticky"*).
    const bar = canvas.getByTestId("restock-detail-name-bar");
    const barBadges = within(bar).getByTestId("restock-detail-sticky-badges");
    await expect(barBadges).toHaveTextContent(/Accepted.*1 missing/);
    await expect(barBadges.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      // The bar is aria-hidden until the title scrolls behind it, so its heading is read as hidden.
      within(bar).getByRole("heading", { hidden: true }).getBoundingClientRect().bottom - 0.5,
    );
  },
};
