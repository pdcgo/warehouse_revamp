import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import { SUPPLIER_DETAIL_META, SHOPEE_STORE, loaded, openProducts } from "./kit";

// SUPPLIER DETAIL — the three tabs and their one underline, what is not real yet, and each tab's Export
// (each-supplier-tab-exports-its-own-table). The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Suppliers/My Supplier/Detail/Tabs",
  ...SUPPLIER_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const ProductsTab: Story = {
  name: "Products tab",
  play: async ({ canvasElement }) => {
    await openProducts(await loaded(canvasElement));
  },
};

// the-figures-are-a-statistics-tab-and-a-supplier-report — the figures supplier_service folds (SupplierStatistics).
export const StatisticsTab: Story = {
  name: "Statistics tab",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("supplier-tab-statistics"));
    await expect(await canvas.findByTestId("supplier-statistics")).toBeInTheDocument();
  },
};

// supplier-detail-has-channels-and-products-tabs: HORIZONTAL tabs, Channels open on arrival — and Statistics beside
// them (the-figures-are-a-statistics-tab-and-a-supplier-report).
export const ChannelsAndProductsTabs: Story = {
  name: "Three tabs, Stores open",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const tablist = canvas.getByRole("tablist");
    await expect(tablist).toHaveAttribute("aria-orientation", "horizontal");
    await expect(within(tablist).getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Stores",
      // All three real — Products since 2026-11-14 (SupplierProductList), Statistics before it.
      "Products",
      "Statistics",
    ]);
    await expect(canvas.getByTestId("supplier-tab-channels")).toHaveAttribute("aria-selected", "true");
  },
};

// ONE UNDERLINE, AND IT TRAVELS (motion-is-small-quick-and-shared) — the tab row carries the sliding indicator, and the
// picked tab draws no underline of its own under it; two would read as a double line wherever they overlap. Its slide
// is reviewed by eye: the test browser asks for reduced motion.
export const OneUnderlineThatSlides: Story = {
  name: "One sliding underline",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const tablist = canvas.getByRole("tablist");
    const indicator = tablist.querySelector("[data-part=indicator]");
    await expect(indicator).not.toBeNull();
    await expect(getComputedStyle(indicator!, "::after").height).toBe("2px");

    const picked = canvas.getByTestId("supplier-tab-channels");
    await expect(getComputedStyle(picked, "::before").height).toBe("0px");

    // It follows the pick — over the tab, not merely somewhere in the row.
    await openProducts(canvas);
    const products = canvas.getByTestId("supplier-tab-products").getBoundingClientRect();
    await waitFor(() => expect(Math.round(indicator!.getBoundingClientRect().left)).toBe(Math.round(products.left)));
  },
};

// NOTHING IS LEFT UNBUILT on the page: Gudang terkait's pick narrows every tab since the supplier reports carry the
// warehouse (the-supplier-reports-carry-the-warehouse) — no summary strip, no ⚠ by the chips. The Products tab is real
// rows, so its tab carries no mark; a channel's description is real, so it carries none either — table or form.
export const NothingIsMarkedAnyMore: Story = {
  name: "Nothing unbuilt",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await canvas.findByTestId("supplier-warehouses");
    await expect(canvas.queryByTestId("not-implemented-summary")).toBeNull();
    await expect(canvas.queryByTestId("not-implemented-warehouseFilter")).toBeNull();
    await canvas.findByTestId(`channel-row-${SHOPEE_STORE.id}`);
    await expect(
      within(canvas.getByTestId("supplier-tab-products")).queryByTestId("not-implemented-products"),
    ).toBeNull();
    await expect(canvas.queryAllByTestId("not-implemented-channelDescription")).toHaveLength(0);

    await userEvent.click(canvas.getByTestId("add-channel"));
    const description = await screen.findByTestId("channel-description");
    await waitFor(() => expect(description).toBeVisible());
    await expect(
      within(screen.getByRole("dialog")).queryByTestId("not-implemented-channelDescription"),
    ).toBeNull();
  },
};

// EACH TAB EXPORTS ITS OWN TABLE — a grey Export at the right end of the tab's filter strip, left of the tab's primary
// action (Tambah Toko). All three export real rows — none carries a mark.
export const EachTabExportsItsOwnTable: Story = {
  name: "Export per tab",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await canvas.findByTestId(`channel-row-${SHOPEE_STORE.id}`);

    const channels = canvas.getByTestId("channels-export");
    await expect(channels).toHaveTextContent(/^Export$/);
    await expect(within(channels).queryByTestId("not-implemented-export")).toBeNull();
    await expect(channels.getBoundingClientRect().right).toBeLessThanOrEqual(
      canvas.getByTestId("add-channel").getBoundingClientRect().left,
    );
    await expect(channels.getBoundingClientRect().left).toBeGreaterThan(
      canvas.getByTestId("channels-search").getBoundingClientRect().right,
    );

    await openProducts(canvas);
    const products = await canvas.findByTestId("products-export");
    await expect(products).toHaveTextContent(/^Export$/);
    await expect(within(products).queryByTestId("not-implemented-export")).toBeNull();

    await userEvent.click(canvas.getByTestId("supplier-tab-statistics"));
    const statistics = await canvas.findByTestId("statistics-export", {}, { timeout: 3000 });
    await expect(statistics).toHaveTextContent(/^Export$/);
    await expect(within(statistics).queryByTestId("not-implemented-export")).toBeNull();
  },
};

// …and on a phone it is in the Filter sheet, full width and labelled — beside the search, Filter and Tambah Toko it
// squeezed the search to a few letters.
export const APhoneExportIsInTheSheet: Story = {
  name: "Phone · Export in the sheet",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await canvas.findByTestId(`channel-row-${SHOPEE_STORE.id}`);

    await expect(canvas.queryByTestId("channels-export")).toBeNull();
    await userEvent.click(canvas.getByTestId("channels-filter-open"));
    const sheet = await screen.findByTestId("channels-filter-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    const button = within(sheet).getByTestId("channels-export");
    await expect(button).toHaveTextContent(/^Export$/);
    await expect(button.getBoundingClientRect().width).toBeGreaterThan(200);
  },
};
