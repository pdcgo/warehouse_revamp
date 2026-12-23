import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { inTabTitleFrame, tabTitleIs } from "../../../../.storybook/pageStory";
import { WAREHOUSE_META } from "../../../features/restockResolution/storyKit";
import { At504, FORM_META, opened } from "./kit";

// RESHIPPING FORM — the form as each restock and each team opens it.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Inventories/Restock/Reshipping Form/States",
  ...FORM_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * OPENED ON THE PROBLEM — 503's Beras: 2 broken + 1 missing = 3, at the line's Rp 65.000; the warehouse opens on Gudang
 * Pusat; the ready line waits for the courier; the resi may follow. The browser tab reads the page's heading, then the
 * restock's order id (the-browser-tab-names-the-page-and-its-record).
 */
export const OpenedOnTheProblem: Story = {
  name: "Opens on the restock's problem",
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const { form } = await opened(canvasElement);
    await tabTitleIs("Reship INV/2026/09/0412 · PDC Warehouse");
    // The main supplier opens on the restock's.
    await expect(form.getByTestId("reshipping-main-supplier-shown")).toBeVisible();
    await expect(form.getByTestId("reshipping-product-74")).toHaveTextContent("Beras Pandan Wangi 5kgSKU-BERAS-5K");
    await expect(form.getByTestId("reshipping-count-74")).toHaveValue("3");
    await expect(form.getByTestId("reshipping-price-74")).toHaveValue("65.000");
    await waitFor(() => expect(within(form.getByTestId("reshipping-warehouse")).getByRole("combobox")).toHaveValue("Gudang Pusat"), { timeout: 4000 });
    await expect(form.getByTestId("reshipping-ready-missing")).toHaveTextContent("courier");
    await expect(form.getByTestId("reshipping-save")).toBeDisabled();
  },
};

/** A LOST RESTOCK — the whole line is owed: 504's 40 Gula at Rp 16.000. */
export const ALostRestock: Story = {
  name: "Lost restock — opens on every unit",
  render: () => <At504 />,
  play: async ({ canvasElement }) => {
    const { form } = await opened(canvasElement);
    await expect(form.getByTestId("reshipping-count-73")).toHaveValue("40");
    await expect(form.getByTestId("reshipping-price-73")).toHaveValue("16.000");
  },
};

/** NOT THE WAREHOUSE'S — a warehouse reaching the address reads the one line, and reads nothing. */
export const AWarehouseReadsNothing: Story = {
  name: "Warehouse — not its form",
  ...WAREHOUSE_META,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(within(canvasElement).getByTestId("reshipping-unavailable")).toBeVisible(), { timeout: 4000 });
  },
};
