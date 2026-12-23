import { useState } from "react";
import { Stack } from "@chakra-ui/react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { fillIn } from "../../components/inputs/fillInStory";
import { CourierChargeFields } from "./CourierCharge";
import type { DoorPhoto } from "./doorPhoto";

// THE COURIER'S CHARGE AT THE DOOR — its fields, drawn by the Tandai Tiba dialog and the Terima page's dialog alike
// (the-cod-can-be-noted-when-the-box-arrives). The harness holds the real state, so typing is tested, not a constant.
function Harness() {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<DoorPhoto | null>(null);

  return (
    <Stack gap="field" maxW="md">
      <CourierChargeFields
        amount={amount}
        note={note}
        onAmount={setAmount}
        onNote={setNote}
        photo={photo}
        onPhoto={setPhoto}
        testId="sign-courier"
      />
    </Stack>
  );
}

const meta = {
  title: "Features/Restock/CourierCharge",
  component: Harness,
} satisfies Meta<typeof Harness>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The amount, required; what it was for and the slip's photo, both optional. */
export const AtArrival: Story = {};

// THE NOTE IS OPTIONAL (the-couriers-charge-note-is-optional): the amount carries the red mark, the note says so as the
// slip's photo does, and an amount with no note raises no error — the count stays under it.
export const TheNoteIsOptional: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const note = await canvas.findByTestId("sign-courier-note");
    await expect(note.tagName).toBe("TEXTAREA");
    await expect(note).not.toBeRequired();
    await expect(canvas.getByTestId("sign-courier-note-optional")).toHaveTextContent("(optional)");

    await fillIn(canvas.getByTestId("sign-courier-charge"), "5000");
    await waitFor(() => expect(canvas.getByTestId("sign-courier-charge")).toHaveValue("5.000"));
    await expect(note).not.toHaveAttribute("aria-invalid", "true");
    await expect(canvas.getByTestId("sign-courier-note-count")).toHaveTextContent("0/200");

    await fillIn(note, "Biaya COD");
    await waitFor(() => expect(canvas.getByTestId("sign-courier-note-count")).toHaveTextContent("9/200"));
  },
};
