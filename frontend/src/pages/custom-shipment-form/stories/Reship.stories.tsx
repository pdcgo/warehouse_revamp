import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { customShipmentClient } from "../../../api/clients";
import { CustomShipmentKind, CustomShipmentPayer } from "../../../gen/warehouse/inventory/v1/custom_shipment_pb";
import { seedGoodsMissing } from "../../../features/customShipment/goodsMissingStoryKit";
import { pickCourier, typeInto } from "../../../features/customShipment/storyKit";
import { userEvent } from "../../../lib/userEventStory";
import { FORM_META, created, opened, pickSupplier, reship } from "./kit";

// PAKET BARU, KIRIM BALIK KE SUPPLIER — a problem restock and, beside it, its supplier; the restock's broken units, each
// with what is left of them as badges. A reship takes no rack stock.

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/Form/Reship",
  ...FORM_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE BROKEN UNITS GO BACK — every one left, by default; the supplier is filled in beside the restock when it is the only
// one, and becomes the recipient (name, contact, address — supplier_service's SupplierByIds), each still editable. It
// ships from the restock's warehouse; the request names the restock line and its product, never the supplier (the server
// takes it from the line).
export const SendsTheBrokenUnits: Story = {
  name: "Sends the broken units",
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await reship(canvas, "503");
    await expect(canvas.getByTestId("custom-shipment-form-kind-hint")).toHaveTextContent(/no rack stock is taken/i);
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-form-restock-facts")).toHaveTextContent("Gudang Pusat"));
    await expect(canvas.getByTestId("custom-shipment-form-supplier")).toHaveTextContent("PT Sumber Makmur");

    await expect(canvas.getByTestId("custom-shipment-form-broken-count-74")).toHaveValue("2");
    await expect(canvas.getByTestId("custom-shipment-form-broken-left-74")).toHaveTextContent(/^2 left2 broken$/);

    await expect(canvas.getByTestId("custom-shipment-form-name")).toHaveValue("PT Sumber Makmur");
    await expect(canvas.getByTestId("custom-shipment-form-phone")).toHaveValue("0812-1111-2222");
    await expect(canvas.getByTestId("custom-shipment-form-address")).toHaveValue("Jl. Soekarno-Hatta 112, Bandung");
    await expect(canvas.getByTestId("custom-shipment-form-prefilled")).toHaveTextContent("PT Sumber Makmur's supplier record");

    // No more than the broken count.
    await typeInto(canvas.getByTestId("custom-shipment-form-broken-count-74"), "3");
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-form-missing-overBroken")).toBeVisible());
    await typeInto(canvas.getByTestId("custom-shipment-form-broken-count-74"), "2");

    await pickCourier(canvasElement, "jnt");
    await userEvent.click(canvas.getByTestId("custom-shipment-form-payer-warehouse"));
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-form-ready")).toBeVisible());
    await userEvent.click(canvas.getByTestId("custom-shipment-form-submit"));

    await waitFor(() => expect(canvas.getByTestId("custom-shipment-detail-page")).toBeVisible(), { timeout: 4000 });
    await expect(canvas.getByTestId("custom-shipment-restock")).toHaveTextContent("Restock #503");
    await expect(canvas.queryByTestId("custom-shipment-total")).toBeNull();
    await expect(created()).toMatchObject({
      kind: CustomShipmentKind.RESTOCK_RESHIP,
      warehouseId: 11n,
      restockId: 503n,
      lines: [{ productId: 74n, quantity: 2n, restockItemId: 5031n }],
      recipient: { name: "PT Sumber Makmur" },
      payer: CustomShipmentPayer.WAREHOUSE,
    });
    await expect(created()).not.toHaveProperty("supplierId");
  },
};

// ONE PARCEL, ONE SUPPLIER: restock 512's broken lines name two, so the field beside the restock asks which. Toko Grosir
// Sinar keeps no contact and no address — only its name is filled in, and the form says what to type. CV Cahaya Abadi's
// Kecap has 2 left of 6: 4 already ride on parcel 803 (the server's count of the live reships).
export const OneSupplier: Story = {
  name: "One parcel, one supplier",
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-form-kind-reship"));
    // The restock first: nothing to choose a supplier from yet.
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-form-supplier")).toBeDisabled());
    await reship(canvas, "512");
    await expect(canvas.getByTestId("custom-shipment-form-missing-supplier")).toBeVisible();
    await expect(canvas.queryByTestId("custom-shipment-form-broken-lines")).toBeNull();

    await pickSupplier(canvas, "33");
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-form-broken-75")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("custom-shipment-form-broken-76")).toBeNull();
    await expect(canvas.getByTestId("custom-shipment-form-name")).toHaveValue("Toko Grosir Sinar");
    await expect(canvas.getByTestId("custom-shipment-form-phone")).toHaveValue("");
    await expect(canvas.getByTestId("custom-shipment-form-address")).toHaveValue("");
    await expect(canvas.getByTestId("custom-shipment-form-prefilled")).toHaveTextContent(/lacks a contact or an address/);

    await pickSupplier(canvas, "32");
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-form-broken-76")).toBeVisible(), { timeout: 5000 });
    // Those already on another parcel are not named: what is left has them taken off.
    await expect(canvas.getByTestId("custom-shipment-form-broken-left-76")).toHaveTextContent(/^2 left6 broken$/);
    await expect(canvas.getByTestId("custom-shipment-form-name")).toHaveValue("CV Cahaya Abadi");
    await expect(canvas.getByTestId("custom-shipment-form-phone")).toHaveValue("0812-2222-3333");
  },
};

// UNITS NOTED GONE HAVE A BADGE OF THEIR OWN — the warehouse's note on reship 803 — its 4 broken Kecap already thrown away
// (goodsMissingStoryKit) — then the team's cancel of 803, then 1 more Kecap on a new reship, all through the stub's real
// RPCs. Those 4 are gone for good (missing-reship-units-are-not-offered-again): 1 left of 6, 4 not found, and the count
// stops at what is left.
export const UnitsNotFound: Story = {
  name: "Units not found",
  beforeEach: async () => {
    seedGoodsMissing("803");
    await customShipmentClient.customShipmentCancel({ teamId: 12n, id: 803n });
    await customShipmentClient.customShipmentCreate({
      teamId: 12n,
      kind: CustomShipmentKind.RESTOCK_RESHIP,
      restockId: 512n,
      lines: [{ restockItemId: 5121n, productId: 76n, quantity: 1n }],
      recipient: { name: "CV Cahaya Abadi", phone: "0812-2222-3333", address: "Jl. Raya Darmo 45, Surabaya" },
      shipmentChannelId: 91n,
      payer: CustomShipmentPayer.WAREHOUSE,
      idempotencyKey: "story-reship-after-not-found",
      note: "",
    });
  },
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await reship(canvas, "512");
    await pickSupplier(canvas, "32");
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-form-broken-76")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("custom-shipment-form-broken-left-76")).toHaveTextContent(/^1 left6 broken4 not found$/);
    await expect(canvas.getByTestId("custom-shipment-form-broken-count-76")).toHaveValue("1");

    await typeInto(canvas.getByTestId("custom-shipment-form-broken-count-76"), "2");
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-form-missing-overBroken")).toBeVisible());
  },
};
