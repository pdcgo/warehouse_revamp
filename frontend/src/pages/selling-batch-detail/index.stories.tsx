import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { withHistoryRecords } from "../../../.storybook/historyRecords";
import { batchAsCreatedForStory } from "../../../.storybook/batchStub";
import { asTeam, marker, routedPage } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../lib/userEventStory";
import { SellingBatchDetailPage } from "./index";

// A SELLING TEAM'S BATCH PAGE (the-selling-team-has-a-batch-list) — Toko Anggrek's (team 15) batch 7001, read by its
// Owner (productStub.ts): Minyak Goreng Sawit 2L — Satuan (700), in Gudang Pusat, accepted by Dewi Lestari — 60 arrived,
// 30 picked, 30 ready @ Rp 45.700 (Rp 1.371.000; arrived Rp 2.742.000). Its Riwayat: the receive and the pick — the
// product's third batch in Gudang Pusat, 7003, is not this batch's.

const routes = [
  { path: "/products/batches/:batchId", element: <SellingBatchDetailPage /> },
  marker("/products/batches", "at-selling-batches"),
  marker("/inventories/restock/:requestId", "at-restock-detail"),
  marker("/orders/:orderId", "at-order"),
];
const Routed = routedPage(routes, "/products/batches/7001?product=700");
const WithoutItsProduct = routedPage(routes, "/products/batches/7001");

const meta = {
  title: "Pages/Selling/Products/Batches/Detail",
  component: Routed,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(15n)();
    asRole(Role.SELLING_OWNER)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("selling-batch-detail-page", {}, { timeout: 5000 });
  return canvas;
}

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

// A BATCH THE OWNER CREATED (the-selling-owner-creates-a-batch, point 5 part 3) — its pill under the title reads *Buat Batch
// #N ›* over the teal, from the batch's origin (BATCH_ORIGIN_CREATE_BATCH — the stub's batchAsCreatedForStory, its record
// 7001), and opens that record as a restock's does.
export const ACreatedBatch: Story = {
  name: "A created batch",
  beforeEach: () => {
    batchAsCreatedForStory(7001n, 7001n);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const pill = canvas.getByTestId("selling-batch-detail-source");
    await expect(pill).toHaveTextContent(/^Create Batch #7001$/);
    await expect(pill).toHaveAttribute("data-kind", "create");
    await userEvent.click(pill);
    await canvas.findByTestId("at-restock-detail", {}, { timeout: 4000 });
  },
};

/** WHAT IT CANNOT DO YET — how the batch and its Riwayat are read, and the worth of Rusak, Hilang and Terpakai. */
export const TheMarks: Story = {
  name: "Marks · the reads and the figures' worth",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("not-implemented-summary")).toBeVisible();
    await expect(canvas.getByTestId("not-implemented-batchRead")).toHaveTextContent("1");
    // One part, on each of the three cards that show units only.
    await expect(canvas.getAllByTestId("not-implemented-figureValues")).toHaveLength(3);
    await expect(within(canvas.getByTestId("selling-batch-detail-used-card")).getByTestId("not-implemented-figureValues")).toHaveTextContent("2");
    await expect(canvas.queryByTestId("selling-batch-detail-used-amount")).toBeNull();
    await expect(within(canvas.getByTestId("selling-batch-history-panel")).getByTestId("not-implemented-historyRead")).toHaveTextContent("3");
  },
};

/** KOREKSI HARGA — the dialog on THIS batch and its warehouse. */
export const CorrectPrice: Story = {
  name: "Header · Correct Price",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("selling-batch-detail-warehouse")).toHaveTextContent("Gudang Pusat"));
    await userEvent.click(canvas.getByTestId("selling-batch-detail-correct-price"));
    const form = within(await screen.findByTestId("correct-price-dialog"));
    await waitFor(() => expect(form.getByTestId("correct-price-batch")).toHaveTextContent("Batch #7001 · Gudang Pusat"));
  },
};

/**
 * A CS reads the batch only — no Koreksi Harga (the-owning-team-revalues-with-a-reason). Acceptance:
 * docs/acceptances/inventory/batch.md given 23.
 */
export const ACsReadsOnly: Story = {
  name: "Header · a CS reads only",
  beforeEach: asRole(Role.SELLING_CS),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("selling-batch-detail-correct-price")).toBeNull();
  },
};

/** BACK — opened by a link, the page returns to the Batch list. */
export const BackGoesToTheList: Story = {
  name: "Header · back to the list",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("selling-batch-detail-back"));
    await canvas.findByTestId("at-selling-batches");
  },
};

/** AN ADDRESS WITHOUT ITS PRODUCT names no batch the page can read — it says so, with the way back. */
export const WithoutItsProductItIsNotFound: Story = {
  name: "States · no product in the address",
  render: () => <WithoutItsProduct />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("selling-batch-detail-missing", {}, { timeout: 5000 })).toHaveTextContent(
      "This batch was not found.",
    );
    await expect(canvas.getByTestId("selling-batch-detail-back")).toBeVisible();
  },
};

/** A MOVEMENT NAMES ITS RECORD — what Riwayat looks like the day its rows carry one (historyRecords.tsx; pending `record`). */
export const NamesItsRecord: Story = {
  name: "History: restock, order, transfer",
  decorators: [withHistoryRecords({ restockId: 7001n })],
};

export const NamesItsRecordOnAPhone: Story = {
  ...NamesItsRecord,
  name: "History: restock, order, transfer on a phone",
  globals: { viewport: { value: "mobile1" } },
};
