import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { customShipmentWrites } from "../../../../.storybook/customShipmentScenario";
import { userEvent } from "../../../lib/userEventStory";
import { LIST_META, loaded } from "./kit";

// A ROW'S STEP — the one thing to do next, at the row's right end in the main tone, then its ⋯:
// Diminta → Ambil (its own pick list) · Diambil → Serahkan (the handover dialog). A finished parcel has none.

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/List/Steps",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Each status its own step, filled in the main tone; a handed-over parcel keeps only its ⋯. */
export const EachStatusItsStep: Story = {
  name: "Each status its step",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const pick = canvas.getByTestId("custom-shipment-step-pick-801");
    const hand = canvas.getByTestId("custom-shipment-step-handover-808");
    await expect(pick).toHaveTextContent("Pick");
    await expect(hand).toHaveTextContent(/^Hand Over$/);
    for (const step of [pick, hand]) await expect(getComputedStyle(step).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    await expect(canvas.queryByTestId("custom-shipment-step-pick-804")).toBeNull();
    await expect(canvas.queryByTestId("custom-shipment-step-handover-804")).toBeNull();
    await expect(canvas.getByTestId("custom-shipment-actions-804")).toBeVisible();
  },
};

/** Ambil opens the pick list for that one parcel — never the parcel's page. */
export const PickOpensItsPickList: Story = {
  name: "Ambil opens its pick list",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-step-pick-807"));
    await canvas.findByTestId("pick-order-page", {}, { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("?ids=807"));
  },
};

/** Serahkan opens the handover dialog on the list — the parcel's identity card in it — and hands it over from there. */
export const HandOverFromTheRow: Story = {
  name: "Serahkan from the row",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-step-handover-802"));
    const dialog = within(await screen.findByTestId("custom-shipment-handover"));
    await expect(screen.getByRole("alertdialog", { name: "Hand Over #802" })).toBeVisible();
    await expect(dialog.getByTestId("custom-shipment-handover-identity")).toHaveTextContent("#802");
    await expect(canvas.queryByTestId("custom-shipment-warehouse-page")).toBeNull();
    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(within(canvas.getByTestId("custom-shipment-row-802")).getByTestId("custom-shipment-status-handed_over")).toBeVisible(), {
      timeout: 5000,
    });
    await expect(customShipmentWrites().map((c) => c.rpc)).toEqual(["CustomShipmentHandover"]);
    await expect(canvas.queryByTestId("custom-shipment-step-handover-802")).toBeNull();
  },
};
