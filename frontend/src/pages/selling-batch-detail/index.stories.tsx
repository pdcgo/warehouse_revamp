import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { withHistoryRecords } from "../../../.storybook/historyRecords";
import { userEvent } from "../../lib/userEventStory";
import { SELLING_BATCH_DETAIL_META, loaded } from "./stories/kit";

// A SELLING TEAM'S BATCH PAGE (the-selling-team-has-a-batch-list) — what the page leads with; its parts are in ./stories.
const meta = {
  title: "Pages/Selling/Products/Batches/Detail",
  ...SELLING_BATCH_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The ledger's own rows — not its cells, whose ids carry the row's as a prefix. */
const historyRows = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll("[data-testid^='selling-batch-detail-history-row-']")].filter((el) =>
    /^selling-batch-detail-history-row-\d+$/.test(el.getAttribute("data-testid") ?? ""),
  );

/**
 * THE WAREHOUSE'S BATCH PAGE, FOR THE TEAM THAT OWNS IT — the number, where it came from under it, the product in one card with the
 * WAREHOUSE beside it, the lifecycle strip, Riwayat and Info under a nav of two; no Penempatan and no Sesuaikan — the
 * warehouse's — and Koreksi Harga in the heading.
 */
export const Default: Story = {
  decorators: [withHistoryRecords({ restockId: 7001n })],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("selling-batch-detail-name")).toHaveTextContent("Batch #7001");
    await expect(canvas.getByTestId("selling-batch-detail-available-7001")).toHaveTextContent("Available");
    await expect(canvas.getByTestId("selling-batch-detail-source")).toHaveTextContent(/^Restock #7001$/);
    await waitFor(() =>
      expect(canvas.getByTestId("selling-batch-detail-product-name")).toHaveTextContent("Minyak Goreng Sawit 2L — Satuan"),
    );
    await waitFor(() => expect(canvas.getByTestId("selling-batch-detail-warehouse")).toHaveTextContent("Gudang Pusat"));

    // The lifecycle: what is left and what arrived, with what each is worth.
    await expect(canvas.getByTestId("selling-batch-detail-ready")).toHaveTextContent("30");
    await expect(canvas.getByTestId("selling-batch-detail-ready-amount")).toHaveTextContent("Rp 1.371.000");
    await expect(canvas.getByTestId("selling-batch-detail-arrived")).toHaveTextContent("60");
    await expect(canvas.getByTestId("selling-batch-detail-arrived-amount")).toHaveTextContent("Rp 2.742.000");
    await expect(canvas.getByTestId("selling-batch-detail-used")).toHaveTextContent("30");

    // Riwayat — this batch's two rows, not the product's third batch's (7003, in the same warehouse: three rows in the
    // lens). Acceptance: docs/acceptances/inventory/batch.md given 29.
    await waitFor(() => expect(historyRows(canvasElement)).toHaveLength(2));
    await expect(canvas.getByTestId("selling-batch-history-panel")).toHaveTextContent("After, in that warehouse");

    // Info — who took it in, its price.
    await waitFor(() => expect(canvas.getByTestId("selling-batch-detail-received-by")).toHaveTextContent("Dewi Lestari"));
    await expect(canvas.getByTestId("selling-batch-detail-unit-cost")).toHaveTextContent("Rp 45.700");

    // The warehouse's own parts are not here.
    await expect(canvas.queryByTestId("batch-placements-panel")).toBeNull();
    await expect(canvas.queryByTestId("batch-detail-adjust")).toBeNull();
    await expect(canvas.getByTestId("selling-batch-detail-correct-price")).toBeVisible();
  },
};

// A PHONE (every-page-has-a-mobile-story, the-phone-batch-page-is-in-tabs) — *Stok*, *Riwayat*, *Info*; the warehouse under
// the product, Koreksi Harga the bordered button at Stok's foot; nothing runs past the screen's edge.
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  decorators: [withHistoryRecords({ restockId: 7001n })],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const correct = within(canvas.getByTestId("selling-batch-detail-foot")).getByTestId("selling-batch-detail-correct-price");
    await expect(correct).toHaveTextContent("Correct Price");
    await waitFor(() => expect(canvas.getByTestId("selling-batch-detail-warehouse")).toHaveTextContent("Gudang Pusat"));
    await expect(historyRows(canvasElement)).toHaveLength(0);

    await userEvent.click(canvas.getByTestId("selling-batch-detail-tab-history"));
    await waitFor(() => expect(historyRows(canvasElement)).toHaveLength(2));
    await expect(canvas.queryByTestId("selling-batch-detail-foot")).toBeNull();
    await userEvent.click(canvas.getByTestId("selling-batch-detail-tab-info"));
    await waitFor(() => expect(canvas.getByTestId("selling-batch-detail-received-by")).toHaveTextContent("Dewi Lestari"));
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
