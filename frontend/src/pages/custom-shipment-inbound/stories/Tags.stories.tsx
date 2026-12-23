import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { TAG, customShipmentTagScenario } from "../../../../.storybook/customShipmentTagScenario";
import { DESKTOP, SELLING_META, WAREHOUSE_META, sellingAt, warehouseAt } from "../../../features/restockResolution/storyKit";
import { userEvent } from "../../../lib/userEventStory";

// AN INBOUND PARCEL'S PAGE — ITS TAGS (backlog #193). A supplier's reshipping is a custom shipment too, and both sides tag
// it alike (custom-shipments-have-their-own-tag-list: *in every status, outbound and inbound alike*): the same Tags box
// (the-order-tags-prototype-is-accepted) in a Tag card after the parcel — the page has no Catatan. The seed's 901 carries
// *Retur Supplier*. The stub plays the ten tag RPCs (.storybook/customShipmentTagScenario.ts).

const Seller901 = sellingAt("/inventories/custom-shipments/in/901");
const Warehouse901 = warehouseAt("/inventories/custom-shipments/in/901");

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/Inbound/Tags",
  component: Seller901,
  ...SELLING_META,
  globals: DESKTOP,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function card(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const found = await canvas.findByTestId("custom-shipment-tags-card", {}, { timeout: 4000 });
  return { canvas, card: within(found), el: found };
}

/**
 * THE SELLING TEAM ON ITS INBOUND PARCEL — the Tag card right after the parcel card, 901's *Retur Supplier* with its ×;
 * a pick of *Fragile* puts it on, named as the owning team (12).
 */
export const TheSellerTagsAnInboundParcel: Story = {
  name: "Selling — the Tag card after the parcel, tag it",
  play: async ({ canvasElement }) => {
    const { canvas, card: box, el } = await card(canvasElement);
    await expect(el.previousElementSibling).toBe(canvas.getByTestId("inbound-parcel-card"));
    await expect(box.getByTestId(`custom-shipment-tag-${TAG.returSupplier}`)).toHaveTextContent("Retur Supplier");
    await expect(box.getByTestId(`custom-shipment-tag-${TAG.returSupplier}-remove`)).toBeVisible();

    const input = box.getByTestId("custom-shipment-tag-add-input");
    await userEvent.click(input);
    await userEvent.type(input, "frag", { delay: 40 });
    const option = await screen.findByTestId(`custom-shipment-tag-add-option-${TAG.fragile}`, {}, { timeout: 3000 });
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await expect(await box.findByTestId(`custom-shipment-tag-${TAG.fragile}`)).toHaveTextContent("Fragile");
    await expect(customShipmentTagScenario.calls).toEqual([
      { rpc: "CustomShipmentTagAdd", teamId: 12n, parcelId: 901n, tagId: TAG.fragile },
    ]);
  },
};

/** THE WAREHOUSE IT COMES TO tags it too — its × takes *Retur Supplier* off, named as the warehouse (11). */
export const TheWarehouseTagsAnInboundParcel: Story = {
  name: "Warehouse — takes a tag off the inbound parcel",
  ...WAREHOUSE_META,
  render: () => <Warehouse901 />,
  play: async ({ canvasElement }) => {
    const { card: box } = await card(canvasElement);
    await userEvent.click(box.getByTestId(`custom-shipment-tag-${TAG.returSupplier}-remove`));
    await waitFor(() => expect(box.queryByTestId(`custom-shipment-tag-${TAG.returSupplier}`)).toBeNull());
    await expect(box.getByText("No tags on this parcel yet.")).toBeVisible();
    await expect(customShipmentTagScenario.calls).toEqual([
      { rpc: "CustomShipmentTagRemove", teamId: 11n, parcelId: 901n, tagId: TAG.returSupplier },
    ]);
  },
};
