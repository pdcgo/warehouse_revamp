import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { customShipmentWrites } from "../../../../.storybook/customShipmentScenario";
import { productCodeScenario, scanCodesForStory } from "../../../../.storybook/productCodeScenario";
import { userEvent } from "../../../lib/userEventStory";
import { scan } from "../../warehouse-order-pick/stories/kit";
import { PICK_META, loaded } from "./kit";

// THE PARCELS' PICK LIST — A PRODUCT'S FORMER CODES STILL FIND IT (backlog #152, #141 P4 —
// a-team-code-change-recomposes-its-product-codes). The pick list's own scan, fed the parcels' lines and their products'
// codes now and former — read once for the page, beside the racks (ProductCodesByIds, .storybook/productCodeStub.ts).
//
//   801  sample, Diminta, Gudang Pusat (11) — 3 Beras Pandan Wangi 5kg, its line written as SKU-BERAS-5K (product 74)

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/Pick/FormerCodes",
  ...PICK_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THE PARCEL ASKED BEFORE THE CHANGE, THE NEW STICKER AND THE OLD: Beras is SL-01-BERAS-5K now and was SKU-BERAS-5K (the
 * code its line keeps) — a unit with either sticker counts, another product's code does not, and setting it picked is
 * the one write. One read of the codes for the page, none per scan.
 */
export const BothStickersCount: Story = {
  name: "Old and new stickers count",
  beforeEach: scanCodesForStory(74n, "SL-01-BERAS-5K", "SKU-BERAS-5K"),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await scan("SL-01-BERAS-5K");
    await scan("sl-01-beras-5k");
    await waitFor(() => expect(canvas.getByTestId("pick-order-count-801")).toHaveTextContent(/^2 \/ 3$/));
    await scan("SKU-TEH-100");
    await waitFor(() => expect(canvas.getByTestId("pick-scan-problem")).toHaveTextContent("SKU-TEH-100"));
    await expect(canvas.getByTestId("pick-order-count-801")).toHaveTextContent(/^2 \/ 3$/);

    await scan("SKU-BERAS-5K");
    await waitFor(() => expect(canvas.getByTestId("pick-order-count-801")).toHaveTextContent(/^3 \/ 3$/));

    await userEvent.click(canvas.getByTestId("pick-order-check-801"));
    await userEvent.click(canvas.getByTestId("pick-order-set-packed"));
    await waitFor(() =>
      expect(customShipmentWrites().map((c) => ({ rpc: c.rpc, ...c.req }))).toEqual([
        expect.objectContaining({ rpc: "CustomShipmentPicked", teamId: 11n, id: 801n }),
      ]),
    );

    // Asked once, with the parcel's one product.
    await expect(productCodeScenario.calls[0]).toEqual({ teamId: 11n, productIds: [74n] });
  },
};
