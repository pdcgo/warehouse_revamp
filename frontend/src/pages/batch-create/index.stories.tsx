import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { createdBatchOpenLossScenario } from "../../../.storybook/restockStub";
import i18n from "../../i18n/config";
import { BATCH_CREATE_META, fillTheMocksLines, loaded, threeBerasLost } from "./stories/kit";

// BUAT BATCH (the-selling-owner-creates-a-batch) — what the page leads with; its parts are in ./stories.
const meta = {
  title: "Pages/Selling/Products/Batches/Create",
  ...BATCH_CREATE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THE FORM AS IT OPENS — *Buat Batch* with its line on what it is; Supplier, Produk, Gudang; the summary of goods, the
 * note and *Buat Batch*. NO *Pembayaran dan Paket*: no paying account, no Order ID, no courier, no resi, no shipping.
 */
export const Default: Story = {
  name: "Default",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByRole("heading", { name: i18n.t("restock.createBatch.title") })).toBeVisible();
    await expect(canvas.getByTestId("create-batch-subtitle")).toHaveTextContent(i18n.t("restock.createBatch.subtitle"));
    for (const gone of ["restock-finance-account", "restock-invoice-ref", "restock-receipt", "restock-shipping-cost"]) {
      await expect(canvas.queryByTestId(gone)).toBeNull();
    }
    await expect(canvas.getByTestId("restock-warehouse")).toBeVisible();
    await expect(canvas.getByTestId("restock-note")).toHaveAttribute("placeholder", i18n.t("restock.createBatch.notePlaceholder"));
    await expect(canvas.queryByTestId("restock-summary-courier-note")).toBeNull();

    // Supplier at the left, Gudang at the right, on one line (buat-batch-puts-supplier-and-warehouse-side-by-side).
    const supplier = canvas.getByTestId("restock-supplier-card").getBoundingClientRect();
    const warehouse = canvas.getByTestId("restock-warehouse").getBoundingClientRect();
    await expect(warehouse.left).toBeGreaterThanOrEqual(supplier.right);
    await expect(warehouse.top).toBeLessThan(supplier.bottom);

    const submit = canvas.getByTestId("submit-create-batch");
    await expect(submit).toHaveTextContent(i18n.t("restock.createBatch.action"));
    await expect(submit).toBeDisabled();
    await expect(canvas.queryByTestId("submit-restock")).toBeNull();
    // Nothing on the form yet: the open losses are not asked.
    await expect(createdBatchOpenLossScenario.asks).toEqual([]);
  },
};

/**
 * ON A PHONE — one column, the subtitle a short line, *Buat Batch* at the screen's foot; still no payment card, the
 * notice under Beras's line.
 */
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  beforeEach: threeBerasLost,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("create-batch-subtitle")).toHaveTextContent(i18n.t("restock.createBatch.subtitleShort"));
    await fillTheMocksLines(canvas);

    await canvas.findByTestId("restock-line-0-open-loss", {}, { timeout: 4000 });
    await expect(canvas.queryByTestId("restock-finance-account")).toBeNull();
    await expect(within(canvas.getByTestId("restock-form-foot")).getByTestId("submit-create-batch")).toBeInTheDocument();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
