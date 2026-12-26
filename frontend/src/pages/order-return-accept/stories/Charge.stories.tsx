import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor } from "storybook/test";

import { returnAcceptScenario } from "../../../../.storybook/sessionScenario";
import { ACCEPT_META, askCharge, confirmAccept, dismissConfirm, expectAccept, fillIn, loaded, openConfirm, placeAll, saveCharge } from "./kit";

// ACCEPT RETURN — the courier's charge at the door, Accept Delivery's info and one button
// (the-accept-cod-is-its-info-and-a-button): an amount, its note optional, and no slip to photograph.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Accept/Charge",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THE COURIER'S CHARGE (a-return-may-carry-the-couriers-ask), ITS NOTE OPTIONAL (the-couriers-charge-note-is-optional): a
 * charge alone leaves Accept free and goes with an empty note. A return keeps no photo of the slip, so none is asked for.
 */
export const TheCourierAskNeedsNoNote: Story = {
  name: "No note needed",
  play: async ({ canvasElement }) => {
    await placeAll(canvasElement);

    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("accept-courier-none")).toHaveTextContent("No COD charge");

    const charge = await askCharge(canvasElement);
    await fillIn(charge.getByTestId("accept-courier-charge"), "15000");
    await expect(charge.getByTestId("accept-courier-note")).not.toBeRequired();
    await expect(charge.queryByTestId("accept-courier-photo")).toBeNull();
    await saveCharge();

    // Said on the page, with who it is billed to.
    await expect(canvas.getByTestId("accept-courier-owed")).toHaveTextContent("15.000");
    await expect(canvas.getByTestId("accept-courier-billed")).toHaveTextContent("Toko Melati");
    await expectAccept(canvasElement, true);

    // The confirm says what the warehouse paid.
    const confirm = await openConfirm(canvasElement);
    await expect(confirm.getByTestId("accept-confirm-charge")).toHaveTextContent("COD charge paid by the warehouse");
    await expect(confirm.getByTestId("accept-confirm-charge")).toHaveTextContent("15.000");
    await dismissConfirm();

    await confirmAccept(canvasElement);
    await waitFor(() => expect(returnAcceptScenario.last).toMatchObject({ courierCharge: 15_000, courierChargeNote: "" }));
  },
};

/** …and a note given goes with it, trimmed. */
export const TheCourierAskKeepsItsNote: Story = {
  name: "Keeps its note",
  play: async ({ canvasElement }) => {
    await placeAll(canvasElement);

    const charge = await askCharge(canvasElement);
    await fillIn(charge.getByTestId("accept-courier-charge"), "15000");
    await fillIn(charge.getByTestId("accept-courier-note"), " ongkir retur J&T ");
    await saveCharge();

    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("accept-courier-paid-note")).toHaveTextContent("ongkir retur J&T");
    await expect(screen.queryByTestId("accept-courier-dialog")).toBeNull();

    await confirmAccept(canvasElement);
    await waitFor(() =>
      expect(returnAcceptScenario.last).toMatchObject({ courierCharge: 15_000, courierChargeNote: "ongkir retur J&T" }),
    );
  },
};
