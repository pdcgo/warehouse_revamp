import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { customShipmentWrites } from "../../../../.storybook/customShipmentScenario";
import { fillIn } from "../../../components/inputs/fillInStory";
import { CustomShipmentPayer } from "../../../gen/warehouse/inventory/v1/custom_shipment_pb";
import { pickAccount, pickCourier, pickTeamIn } from "../../../features/customShipment/storyKit";
import { userEvent } from "../../../lib/userEventStory";
import { BCA_OPS, FORM_META, created, fillSample, opened, pickBeras, recipient, reship } from "./kit";

// WHO PAYS THE COURIER — three pills: *Tanpa ongkir*, the default, asking nothing; *Dibayar gudang*, whose cost the
// warehouse types at the handover; *Dibayar tim*, with the team's account and cost. Its fields are hidden until it is
// picked (the-charge-is-asked-for-before-it-is-filled).

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/Form/Payment",
  ...FORM_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// TANPA ONGKIR IS A CHOICE THE SERVER HAS NO WORD FOR (pending.ts): it carries its mark, and the parcel is saved as the
// warehouse's to pay, with no account and no cost.
export const NoFreight: Story = {
  name: "Tanpa ongkir · saved as the warehouse's",
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await fillSample(canvasElement);
    await expect(canvas.getByTestId("custom-shipment-form-payer-hint")).toHaveTextContent(/Neither the team nor the warehouse pays/);
    await expect(canvas.getByTestId("not-implemented-noFreight")).toBeVisible();
    await userEvent.click(canvas.getByTestId("custom-shipment-form-submit"));

    await waitFor(() => expect(canvas.getByTestId("custom-shipment-detail-page")).toBeVisible(), { timeout: 4000 });
    await expect(created()).toMatchObject({ payer: CustomShipmentPayer.WAREHOUSE, financeAccountId: 0n, shippingCost: 0 });
  },
};

export const WarehousePays: Story = {
  name: "Dibayar gudang · nothing more to fill",
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await fillSample(canvasElement);
    await userEvent.click(canvas.getByTestId("custom-shipment-form-payer-warehouse"));
    await waitFor(() =>
      expect(canvas.getByTestId("custom-shipment-form-payer-hint")).toHaveTextContent(/types the real cost.*Team Balance/),
    );
    await expect(canvas.queryByTestId("custom-shipment-form-team-pays")).toBeNull();
    await expect(canvas.getByTestId("custom-shipment-form-submit")).toBeEnabled();
  },
};

// DIBAYAR TIM — its account (required) and its cost (may follow, until the handover).
export const TeamPays: Story = {
  name: "Dibayar tim · asks for the account",
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await pickTeamIn(canvas.getByTestId("custom-shipment-form-warehouse"), "WH-01");
    await pickBeras();
    await recipient(canvas);
    await pickCourier(canvasElement, "jne");
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-form-ready")).toBeVisible());

    await userEvent.click(canvas.getByTestId("custom-shipment-form-payer-team"));
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-form-team-pays")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("custom-shipment-form-payer-hint")).toHaveTextContent(/an expense.*until the handover/);
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-form-missing-account")).toBeVisible());
    await expect(canvas.getByTestId("custom-shipment-form-submit")).toBeDisabled();

    await pickAccount("custom-shipment-form-account", BCA_OPS);
    await fillIn(canvas.getByTestId("custom-shipment-form-cost"), "15000");
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-form-ready")).toBeVisible());
    await userEvent.click(canvas.getByTestId("custom-shipment-form-submit"));

    await waitFor(() => expect(canvas.getByTestId("custom-shipment-detail-page")).toBeVisible(), { timeout: 4000 });
    await expect(created()).toMatchObject({ payer: CustomShipmentPayer.TEAM, financeAccountId: BCA_OPS, shippingCost: 15000 });
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-detail-account")).toHaveTextContent("BCA Operasional"));
    await expect(canvas.getByTestId("custom-shipment-detail-ongkir")).toHaveTextContent("Rp 15.000");
  },
};

// A RESHIP THE TEAM PAYS — restock 503's 2 broken Beras back to PT Sumber Makmur, from BCA Operasional.
export const TeamPaysAReship: Story = {
  name: "Dibayar tim · a reship, ready",
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await reship(canvas, "503");
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-form-name")).toHaveValue("PT Sumber Makmur"));
    await pickCourier(canvasElement, "jnt");
    await userEvent.click(canvas.getByTestId("custom-shipment-form-payer-team"));
    await pickAccount("custom-shipment-form-account", BCA_OPS);
    await fillIn(canvas.getByTestId("custom-shipment-form-cost"), "25000");
    await fillIn(canvas.getByTestId("custom-shipment-form-note"), "Retur 2 karung sobek — sesuai chat dengan Pak Darto");

    await waitFor(() => expect(canvas.getByTestId("custom-shipment-form-ready")).toBeVisible());
    await expect(canvas.getByTestId("custom-shipment-form-pieces")).toHaveTextContent("2 pcs");
    await expect(customShipmentWrites()).toEqual([]);
  },
};
