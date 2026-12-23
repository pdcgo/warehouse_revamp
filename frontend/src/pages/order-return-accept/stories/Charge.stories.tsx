import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { returnAcceptScenario } from "../../../../.storybook/sessionScenario";
import { userEvent } from "../../../lib/userEventStory";
import {
  A_01_1,
  A_01_2,
  accept,
  ACCEPT_META,
  B_02_1,
  confirmSummary,
  dismissConfirm,
  KAOS,
  loaded,
  pickRack,
  PUTIH,
  submitButton,
  TOPI,
} from "./kit";

// ACCEPT RETURN — the courier's ask at the door, in the info column: an amount, its note optional.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Accept/Charge",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THE COURIER'S ASK (a-return-may-carry-the-couriers-ask), ITS NOTE OPTIONAL (the-couriers-charge-note-is-optional —
 * inverted from "a charge with no note holds Accept"): a charge alone leaves Accept free and goes with an empty note.
 */
export const TheCourierAskNeedsNoNote: Story = {
  name: "No note needed",
  play: async ({ canvasElement }) => {
    await pickRack(canvasElement, KAOS, 0, A_01_1);
    await pickRack(canvasElement, PUTIH, 0, A_01_2);
    await pickRack(canvasElement, TOPI, 0, B_02_1);

    const canvas = await loaded(canvasElement);
    await userEvent.type(canvas.getByTestId("return-accept-charge"), "15000", { delay: 40 });
    await waitFor(() => expect(canvas.getByTestId("return-accept-ready")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("return-accept-charge-note-error")).toBeNull();
    await expect(canvas.getByTestId("return-accept-charge-note")).not.toBeRequired();
    await expect(await submitButton(canvasElement)).toBeEnabled();

    // The confirm says what the warehouse paid.
    const summary = await confirmSummary(canvasElement);
    await expect(summary.getByTestId("return-accept-confirm-charge")).toHaveTextContent("Courier's charge paid by the warehouse");
    await expect(summary.getByTestId("return-accept-confirm-charge")).toHaveTextContent("15.000");
    await dismissConfirm();

    await accept(canvasElement);
    await waitFor(() => expect(returnAcceptScenario.last).toMatchObject({ courierCharge: 15_000, courierChargeNote: "" }));
  },
};

/** …and a note given still goes, trimmed, as before. */
export const TheCourierAskKeepsItsNote: Story = {
  name: "Keeps its note",
  play: async ({ canvasElement }) => {
    await pickRack(canvasElement, KAOS, 0, A_01_1);
    await pickRack(canvasElement, PUTIH, 0, A_01_2);
    await pickRack(canvasElement, TOPI, 0, B_02_1);

    const canvas = await loaded(canvasElement);
    await userEvent.type(canvas.getByTestId("return-accept-charge"), "15000", { delay: 40 });
    await userEvent.type(canvas.getByTestId("return-accept-charge-note"), " ongkir retur J&T ", { delay: 20 });

    await accept(canvasElement);
    await waitFor(() =>
      expect(returnAcceptScenario.last).toMatchObject({ courierCharge: 15_000, courierChargeNote: "ongkir retur J&T" }),
    );
  },
};
