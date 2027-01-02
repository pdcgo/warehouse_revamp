import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { createdBatchOpenLossScenario } from "../../../../.storybook/restockStub";
import { typeNumber } from "../../../components/inputs/numberInputStory";
import i18n from "../../../i18n/config";
import { BERAS, KECAP, TEPUNG, pickProducts } from "../../restock-form/stories/kit";
import { BATCH_CREATE_META, GUDANG_PUSAT, MELATI, fillTheMocksLines, loaded, pickGudangPusat, threeBerasLost } from "./kit";

const meta = {
  title: "Pages/Selling/Products/Batches/Create/Open Loss",
  ...BATCH_CREATE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THE ACCEPTED MOCK'S FORM, FILLED — each line Jumlah + **Harga satuan** (a unit price, not a total); the summary the
 * goods only, Rp 2.488.000, no shipping row; under Beras the amber open-loss notice the SERVER named (CreatedBatchOpenLosses):
 * 3 lost in Gudang Pusat are claimed back first, 21 of the 24 become the new batch. Asked for the warehouse and the
 * three products, ids in order. Ready to create.
 */
export const Filled: Story = {
  name: "Under its line",
  beforeEach: threeBerasLost,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await fillTheMocksLines(canvas);

    // A unit price, not a total — the restock's total box is not drawn.
    await expect(canvas.queryByTestId("restock-total-price-0")).toBeNull();
    await expect(canvas.getByTestId("restock-unit-price-0")).toHaveValue("62.000");

    const notice = await canvas.findByTestId("restock-line-0-open-loss", {}, { timeout: 4000 });
    await expect(within(canvas.getByTestId("restock-line-0")).getByTestId("restock-line-0-open-loss")).toBe(notice);
    await waitFor(() =>
      expect(canvas.getByTestId("restock-line-0-open-loss-text")).toHaveTextContent(
        `${i18n.t("restock.createBatch.openLoss", { count: 3, warehouse: "Gudang Pusat" })} ${i18n.t("restock.createBatch.openLossRest", { count: 21 })}`,
      ),
    );
    // Only the line whose product has an open loss there.
    await expect(canvas.queryByTestId("restock-line-1-open-loss")).toBeNull();
    await expect(canvas.queryByTestId("restock-line-2-open-loss")).toBeNull();
    // Asked of the server for the picked warehouse and the form's products, the ids in order.
    await expect(createdBatchOpenLossScenario.asks.at(-1)).toEqual({
      teamId: MELATI,
      warehouseId: GUDANG_PUSAT,
      productIds: [BERAS, TEPUNG, KECAP],
    });

    // The goods only: no goods/shipping split, the total is the goods.
    await waitFor(() => expect(canvas.getByTestId("restock-summary-total")).toHaveTextContent(/2\.488\.000/));
    await expect(canvas.queryByTestId("restock-summary-shipping")).toBeNull();

    await waitFor(() => expect(canvas.getByTestId("submit-create-batch")).toBeEnabled(), { timeout: 4000 });
  },
};

/** The notice follows the count: 3 lost, 2 typed — both go back to their batch, and this line makes no new batch. */
export const OpenLossTakesTheWholeLine: Story = {
  name: "Takes the whole line",
  beforeEach: threeBerasLost,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await pickProducts(canvas, [BERAS]);
    // No warehouse picked yet: nothing asked, no loss to name.
    await expect(canvas.queryByTestId("restock-line-0-open-loss")).toBeNull();
    await expect(createdBatchOpenLossScenario.asks).toEqual([]);
    await pickGudangPusat(canvas);
    await typeNumber(canvas.getByTestId("restock-qty-0"), "2");

    await waitFor(() =>
      expect(canvas.getByTestId("restock-line-0-open-loss-text")).toHaveTextContent(i18n.t("restock.createBatch.openLossNone")),
    );
  },
};
