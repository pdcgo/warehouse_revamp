import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { marker, routedPage } from "../../../../.storybook/pageStory";
import { restockAsCreatedBatchForStory } from "../../../../.storybook/restockStub";
import i18n from "../../../i18n/config";
import { RestockWarehousePage } from "../index";
import { WAREHOUSE_META } from "./kit";

// THE WAREHOUSE'S RESTOK LIST — A BATCH THE SELLING OWNER CREATED (the-selling-owner-creates-a-batch, point 5 part 3, A): a
// row at *Tiba* from its creation, *Terima* its one step; where the parcel would be, the teal *Buat Batch* badge over
// *tanpa pengiriman* — no courier, no resi, no Order ID. Its filters, tabs, labels and counts take it as a restock row.
//
// The row says it from the server's kind (`RestockRequest.kind`): arrived 502 is read as a created batch through the stub
// (restockAsCreatedBatchForStory — kind CREATE_BATCH, no Order ID, courier, resi or shipping), undone by the stub's reset
// before the next story.

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
const Routed = routedPage(
  [
    { path: "/inventories/restock", element: <RestockWarehousePage /> },
    marker("/inventories/restock/:requestId", "at-restock-detail"),
    marker("/inventories/restock/:requestId/accept", "at-restock-accept"),
  ],
  "/inventories/restock",
);

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/List/Create Batch",
  ...WAREHOUSE_META,
  component: Routed,
  beforeEach: () => {
    WAREHOUSE_META.beforeEach();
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

/** 502's Pengiriman is the badge over *tanpa pengiriman*; no Order ID; *Terima* its step, as any arrived restock. */
export const Default: Story = {
  name: "Default · a created batch at Tiba",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const cell = canvas.getByTestId("restock-shipment-cell-502");
    await expect(within(cell).getByTestId("restock-created-batch-502-badge")).toHaveTextContent(i18n.t("batches.sourceCreateBatch"));
    await expect(within(cell).getByTestId("restock-created-batch-502-badge")).toHaveAttribute("data-kind", "create");
    await expect(within(cell).getByTestId("restock-created-batch-502-none")).toHaveTextContent(i18n.t("restock.createBatch.noParcel"));
    await expect(canvas.getByTestId("restock-order-cell-502")).toHaveTextContent("—");
    await expect(canvas.getByTestId("restock-action-accept-502")).toBeVisible();
    // Every other row keeps its courier.
    await expect(canvas.queryByTestId("restock-created-batch-501")).toBeNull();
  },
};

/** ON A PHONE — the badge where the courier's tile and name are; the counts stay. */
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const row = canvas.getByTestId("restock-row-502");
    await waitFor(() => expect(within(row).getByTestId("restock-created-batch-502-badge")).toBeVisible());
    await expect(within(row).getByTestId("restock-created-batch-502-none")).toHaveTextContent(i18n.t("restock.createBatch.noParcel"));
    await expect(within(row).getByTestId("restock-products-502")).toHaveTextContent(/^\d+ /);
    await expect(within(row).queryByTestId("restock-receipt-502")).toBeNull();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
