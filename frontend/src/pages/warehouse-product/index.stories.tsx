import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { asTeam, inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { formatRupiah } from "../../lib/money";
import { WAREHOUSE_PRODUCT_SECTION_KEYS } from "./sections";
import { AtBeras, berasAsDrawn, besideTheSidebarOnADesktop, settled, tr } from "./stories/kit";
import { testsAt } from "../../../.storybook/testViewport";

// ONE PRODUCT AS A WAREHOUSE HOLDS IT (#198; #446 — the-warehouse-product-pages-take-the-selling-shape, live: ONE page of
// sections in place of the six tabs) — Gudang Pusat's (11) Beras Pandan Wangi 5kg (74, Toko Melati's), read by its crew:
// the title row with Pindahkan and Sesuaikan, the subject card (picture and tags | owner), the four figures, then Rak ·
// Batch · Harga Modal · Riwayat Stok · Riwayat Penempatan · Info with the nav on the left. Each part of the screen has its
// own story file (stories/<Part>.stories.tsx, stories-are-grouped-by-the-part-of-the-screen); these two are the page
// whole, on a desktop and on a phone.

const meta = {
  title: "Pages/Warehouse/Products/Detail",
  component: AtBeras,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true },
  decorators: [besideTheSidebarOnADesktop],
  globals: testsAt("desktop1440"),
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
    berasAsDrawn();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * 1440 BESIDE THE OPEN SIDEBAR — no tabs: one section per tab's content, the nav listing them in order, Info last; the
 * header names the product, its code, its owner and its tags, with Move and Adjust; the four figures. The browser tab
 * names the product by its name (the-browser-tab-names-the-page-and-its-record).
 */
export const Default: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = await settled(canvasElement);

    await tabTitleIs("Beras Pandan Wangi 5kg · PDC Warehouse");

    // No tabs; one section per tab's content, the nav listing them in order — Info last.
    await expect(canvas.queryByTestId("wp-tabs")).toBeNull();
    await expect(canvas.queryByTestId("wp-tab-info")).toBeNull();
    for (const key of WAREHOUSE_PRODUCT_SECTION_KEYS) {
      await expect(canvas.getByTestId(`wp-section-${key}`)).toBeInTheDocument();
    }
    const nav = [...canvas.getByTestId("section-nav").querySelectorAll("[data-testid^='section-nav-']")].map((el) =>
      el.getAttribute("data-testid"),
    );
    await expect(nav).toEqual(["racks", "batches", "cost", "history", "placementHistory", "info"].map((k) => `section-nav-${k}`));
    // The tabs' Penempatan and Harga are the sections Rak and Harga Modal (README ⚠10).
    await expect(canvas.getByTestId("section-nav-racks")).toHaveTextContent(tr("warehouseProduct.section.racks"));
    await expect(canvas.getByTestId("section-nav-cost")).toHaveTextContent(tr("warehouseProduct.section.cost"));

    // The header: the name, its code, the owner, the tags, the two actions.
    await expect(canvas.getByTestId("warehouse-product-name")).toHaveTextContent("Beras Pandan Wangi 5kg");
    await expect(canvas.getByTestId("warehouse-product-sku")).toHaveTextContent("SKU-BERAS-5K");
    await expect(canvas.getByTestId("warehouse-product-owner")).toHaveTextContent("Toko Melati");
    await expect(canvas.getByTestId("warehouse-product-card")).toBeVisible();
    await expect(canvas.getByTestId("wp-action-move")).toBeVisible();
    await expect(canvas.getByTestId("wp-action-adjust")).toBeVisible();

    // The four figures: on hand (the lit one — the number alone), the stock value, the racks, the last count.
    await expect(canvas.getByTestId("wp-figure-onhand")).toHaveAttribute("data-emphasis", "true");
    await expect(canvas.getByTestId("warehouse-product-onhand")).toHaveTextContent(/^8$/);
    await expect(canvas.getByTestId("warehouse-product-ready-value")).toHaveTextContent(formatRupiah(83_000));
    await expect(canvas.getByTestId("warehouse-product-racks")).toHaveTextContent(/^2$/);
    await expect(canvas.getByTestId("warehouse-product-last-opname")).toHaveAttribute("data-state", "fresh");

    // Each tab's content is a section: the racks, the batches, the cost total, the two ledgers, Info's facts.
    await expect(canvas.getByTestId("wp-placement-table")).toBeVisible();
    await expect(canvas.getByTestId("wp-batch-1009")).toBeInTheDocument();
    await expect(canvas.getByTestId("warehouse-product-valuation")).toHaveTextContent(formatRupiah(83_000));
    await expect(canvas.getByTestId("wp-history-table")).toBeInTheDocument();
    await expect(canvas.getByTestId("wp-placement-history-table")).toBeInTheDocument();
    await expect(canvas.getByTestId("warehouse-product-incoming")).toBeInTheDocument();
    await expect(canvas.getByTestId("warehouse-product-last-order")).toBeInTheDocument();
    await expect(canvas.getByTestId("warehouse-product-last-restock")).toBeInTheDocument();
  },
};

/**
 * A PHONE (every-page-has-a-mobile-story) — the selling product page's phone with NO section chips
 * (a-phone-detail-page-has-no-section-chips): the title bar alone sticks, the actions are its icons, the figures two to a
 * row, every section's rows are blocks — no table anywhere.
 */
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await settled(canvasElement);

    await expect(canvas.queryByTestId("section-nav")).toBeNull();
    await expect(canvas.queryByTestId("section-nav-strip")).toBeNull();
    await expect(canvas.getByTestId("wp-action-adjust")).toBeInTheDocument();
    await expect(canvas.getByTestId("wp-action-move")).toBeInTheDocument();
    await expect(canvas.queryByRole("table")).toBeNull();
    await expect(within(canvas.getByTestId("wp-placement-table")).getByTestId("wp-placement-41")).toBeVisible();
    await expect(canvas.getByTestId("wp-placement-0")).toHaveTextContent(tr("racks.select.unplaced"));
    await expect(canvas.getByTestId("wp-batch-1007")).toBeInTheDocument();
    // Nothing runs past the phone's edge (nothing-runs-past-a-phones-edge).
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
