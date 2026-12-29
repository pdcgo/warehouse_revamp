import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { marker, routedPage } from "../../../../.storybook/pageStory";
import { restockAsCreatedBatchForStory } from "../../../../.storybook/restockStub";
import i18n from "../../../i18n/config";
import { RestockSellingPage } from "../index";
import { SELLING_META } from "./kit";

// THE SELLING RESTOK LIST — THE OWNER'S CREATED BATCH, TILL TERIMA (the-selling-owner-creates-a-batch, point 5 part 3, A):
// a row at *Tiba*; where the parcel would be, the teal *Buat Batch* badge over *tanpa pengiriman* — no courier, no resi, no
// Order ID. The list has no *Buat Batch* button of its own: it sits on Produk ▸ Batch (point 5 part 1).
//
// The row says it from the server's kind (`RestockRequest.kind`): arrived 502 is read as a created batch through the stub
// (restockAsCreatedBatchForStory — kind CREATE_BATCH, no Order ID, courier, resi or shipping), undone by the stub's reset
// before the next story.

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
const Routed = routedPage(
  [
    { path: "/inventories/restock", element: <RestockSellingPage /> },
    marker("/inventories/restock/new", "at-restock-new"),
    marker("/inventories/restock/:requestId", "at-restock-detail"),
    marker("/inventories/restock/:requestId/edit", "at-restock-edit"),
  ],
  "/inventories/restock",
);

const meta = {
  title: "Pages/Selling/Inventories/Restock/List/Create Batch",
  ...SELLING_META,
  component: Routed,
  beforeEach: () => {
    SELLING_META.beforeEach();
    restockAsCreatedBatchForStory(502n);
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("restock-row-502", {}, { timeout: 4000 });
  return canvas;
}

/** 502's Pengiriman is the badge over *tanpa pengiriman*, its Order ID empty; the list keeps only *Restok Baru*. */
export const Default: Story = {
  name: "Default · the Owner's created batch",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const cell = canvas.getByTestId("restock-shipment-502");
    await expect(within(cell).getByTestId("restock-created-batch-502-badge")).toHaveTextContent(i18n.t("batches.sourceCreateBatch"));
    await expect(within(cell).getByTestId("restock-created-batch-502-badge")).toHaveAttribute("data-kind", "create");
    await expect(within(cell).getByTestId("restock-created-batch-502-none")).toHaveTextContent(i18n.t("restock.createBatch.noParcel"));
    await expect(canvas.getByTestId("restock-reference-502")).toHaveTextContent("—");
    await expect(canvas.queryByTestId("restock-created-batch-501")).toBeNull();
    // No button of its own here — Buat Batch sits on Produk ▸ Batch.
    await expect(canvas.queryByTestId("open-create-batch")).toBeNull();
    await expect(canvas.getByTestId("open-create-restock")).toBeVisible();
  },
};

/** ON A PHONE — the badge where the courier's tile and its resi are. */
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const row = canvas.getByTestId("restock-row-502");
    await waitFor(() => expect(within(row).getByTestId("restock-created-batch-502-badge")).toBeVisible());
    await expect(within(row).getByTestId("restock-created-batch-502-none")).toHaveTextContent(i18n.t("restock.createBatch.noParcel"));
    await expect(within(row).queryByTestId("restock-receipt-502")).toBeNull();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
