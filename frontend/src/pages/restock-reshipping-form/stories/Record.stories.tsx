import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { drawn } from "../../../lib/drawnStory";
import { fillIn } from "../../../components/inputs/fillInStory";
import { inboundById } from "../../../../.storybook/restockResolutionScenario";
import { RestockResolutionType } from "../../../gen/warehouse/inventory/v1/restock_resolution_pb";
import { pickCourier } from "../../../features/customShipment/storyKit";
import { pickRecord, recordMenu, resolutionCalls, resolutionTypes, typeInto } from "../../../features/restockResolution/storyKit";
import { userEvent } from "../../../lib/userEventStory";
import { FORM_META, FromThe503, opened } from "./kit";

// RESHIPPING FORM — recording it: the one write, and where the person lands.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Inventories/Restock/Reshipping Form/Record",
  ...FORM_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THE WHOLE STEP, FROM THE RESTOCK — Catat Resolusi → Kirim Ulang, the count changed to 2, a courier and a resi, a note;
 * saved, back on 503 the Resolusi holds the reshipping row with its new inbound parcel on its way; ONE write.
 */
export const RecordFromTheRestock: Story = {
  name: "From the restock and back",
  parameters: { resolutionSeed: "empty" },
  render: () => <FromThe503 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await drawn(canvasElement, "restock-detail-resolutions-section");
    await recordMenu(canvas);
    await pickRecord("reshipping");

    const { form } = await opened(canvasElement);
    await typeInto(form.getByTestId("reshipping-count-74"), "2");
    await pickCourier(canvasElement, "jne");
    await fillIn(form.getByTestId("reshipping-resi"), "JNE7788990011");
    await fillIn(form.getByTestId("reshipping-note"), "Supplier ganti 2 karung yang sobek");
    await waitFor(() => expect(form.getByTestId("reshipping-save")).toBeEnabled());
    await userEvent.click(form.getByTestId("reshipping-save"));

    const box = within(await drawn(canvasElement, "restock-detail-resolutions-section"));
    await waitFor(() => expect(resolutionTypes(canvasElement)).toEqual(["RESHIPPING"]));
    const calls = resolutionCalls();
    await expect(calls.map((c) => c.rpc)).toEqual(["RestockResolutionCreate"]);
    await expect(calls[0]!.req).toMatchObject({
      teamId: 12n,
      restockId: 503n,
      type: RestockResolutionType.RESHIPPING,
      note: "Supplier ganti 2 karung yang sobek",
      reshipping: {
        warehouseId: 11n,
        shipmentChannelId: 91n,
        resi: "JNE7788990011",
        // The main supplier — the restock's own, the field opening on it.
        supplierId: 31n,
        lines: [{ productId: 74n, count: 2n, priceUnit: 65000 }],
      },
    });
    const parcel = inboundById(951n);
    await expect(parcel).toMatchObject({ restockId: 503n, supplierId: 31n, warehouseId: 11n });
    await waitFor(() => expect(box.getByTestId("resolution-row-101-parcel")).toHaveTextContent("Reshipping #951"));
    await expect(within(box.getByTestId("resolution-row-101-parcel")).getByTestId("inbound-status-on_the_way")).toBeVisible();
    await expect(box.getByTestId("resolution-row-101-parcel")).toHaveTextContent("JNE7788990011");
  },
};
