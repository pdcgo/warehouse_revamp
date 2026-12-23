import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { returnAcceptScenario } from "../../../../.storybook/sessionScenario";
import { userEvent } from "../../../lib/userEventStory";
import { A_01_1, A_01_2, accept, ACCEPT_META, B_02_1, KAOS, lineOf, pickRack, PUTIH, TOPI, typeInto } from "./kit";

// ACCEPT RETURN — a line's sound units onto this warehouse's racks: the first row follows, a split takes its share.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Accept/PutAway",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * SPLIT ACROSS TWO RACKS, as Accept Delivery splits: the first row keeps the remainder, a second row takes its share.
 * The same rack twice holds the line until one is changed.
 */
export const ASplitAcrossTwoRacks: Story = {
  name: "Split across racks",
  play: async ({ canvasElement }) => {
    const kaos = await lineOf(canvasElement, KAOS);
    await pickRack(canvasElement, KAOS, 0, A_01_1);

    await userEvent.click(kaos.getByTestId(`return-accept-add-rack-${KAOS}`));
    await typeInto(kaos.getByTestId(`return-accept-rack-qty-${KAOS}-1`), "1");
    await waitFor(() => expect(kaos.getByTestId(`return-accept-rack-qty-${KAOS}-0`)).toHaveValue("1"));

    await pickRack(canvasElement, KAOS, 1, A_01_1);
    await expect(kaos.getByTestId(`return-accept-unbalanced-${KAOS}`)).toHaveTextContent("A rack twice");

    await pickRack(canvasElement, KAOS, 1, B_02_1);
    await waitFor(() => expect(kaos.getByTestId(`return-accept-balanced-${KAOS}`)).toHaveTextContent("2 placed"));

    await pickRack(canvasElement, PUTIH, 0, A_01_2);
    await pickRack(canvasElement, TOPI, 0, B_02_1);
    await accept(canvasElement);

    await waitFor(() =>
      expect(returnAcceptScenario.last?.lines[0]).toEqual({
        orderItemId: KAOS,
        broken: 0,
        missing: 0,
        note: "",
        placements: [
          { rackId: A_01_1, quantity: 1 },
          { rackId: B_02_1, quantity: 1 },
        ],
      }),
    );
  },
};
