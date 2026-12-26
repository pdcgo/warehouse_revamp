import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { productPlacesForStory } from "../../../../.storybook/batchStub";
import { returnAcceptScenario } from "../../../../.storybook/sessionScenario";
import { userEvent } from "../../../lib/userEventStory";
import {
  A_01_1,
  A_01_2,
  ACCEPT_META,
  B_02_1,
  confirmAccept,
  KAOS,
  KAOS_LINE,
  lineOf,
  place,
  PUTIH,
  TOPI,
  typeCount,
} from "./kit";

// ACCEPT RETURN — a line's good units onto this warehouse's racks: the racks they were taken from come first, the first
// row follows, a split takes its share.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Accept/PutAway",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** SPLIT ACROSS TWO RACKS, as Accept Delivery splits: the first row keeps the remainder, a second row takes its share. */
export const ASplitAcrossTwoRacks: Story = {
  name: "Split across racks",
  play: async ({ canvasElement }) => {
    const kaos = await lineOf(canvasElement, KAOS);
    await place(canvasElement, KAOS, 0, A_01_1);

    await userEvent.click(kaos.getByTestId(`accept-add-placement-${KAOS}`));
    await typeCount(kaos.getByTestId(`accept-placement-qty-${KAOS}-1`), "1");
    await waitFor(() => expect(kaos.getByTestId(`accept-placement-qty-${KAOS}-0`)).toHaveValue("1"));
    await place(canvasElement, KAOS, 1, B_02_1);
    await waitFor(() => expect(kaos.getByTestId(`accept-balanced-${KAOS}`)).toHaveTextContent("2 placed"));

    await place(canvasElement, PUTIH, 0, A_01_2);
    await place(canvasElement, TOPI, 0, B_02_1);
    await confirmAccept(canvasElement);

    await waitFor(() =>
      expect(returnAcceptScenario.last?.lines[0]).toEqual({
        orderItemId: KAOS_LINE,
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

/**
 * THE RACKS THE UNITS WERE TAKEN FROM COME FIRST (a-returned-line-offers-its-old-racks): the order's take picked the two
 * Kaos from A-01-1 and A-01-2, so both are offered over *Placed here before* — A-01-1 with the 6 it still holds, A-01-2,
 * which holds none now, by its code alone. A rack is said once: A-01-1 is not repeated below. A tap puts the units there.
 * The Topi was taken from no rack the order knows, so it only has where it sits.
 */
export const TheRacksTheyWereTakenFromComeFirst: Story = {
  name: "Taken-from racks first",
  beforeEach: () => productPlacesForStory({ [KAOS.toString()]: [[A_01_1, 6n], [B_02_1, 4n]] }),
  play: async ({ canvasElement }) => {
    const kaos = await lineOf(canvasElement, KAOS);
    const origins = await kaos.findByTestId(`accept-origins-${KAOS}`, {}, { timeout: 4000 });
    await expect(origins).toHaveTextContent("The rack it came from");
    await waitFor(() => expect(kaos.getByTestId(`accept-origin-${KAOS}-${A_01_1}-count`)).toHaveTextContent("6"));
    await expect(kaos.getByTestId(`accept-origin-${KAOS}-${A_01_2}`)).toHaveTextContent("A-01-2");
    await expect(kaos.queryByTestId(`accept-origin-${KAOS}-${A_01_2}-count`)).toBeNull();

    const before = kaos.getByTestId(`accept-recs-${KAOS}`);
    await expect(before).toHaveTextContent("Placed here before");
    await expect(within(before).getByTestId(`accept-rec-${KAOS}-${B_02_1}`)).toHaveTextContent("4");
    await expect(within(before).queryByTestId(`accept-rec-${KAOS}-${A_01_1}`)).toBeNull();
    await expect(origins.compareDocumentPosition(before) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const topi = await lineOf(canvasElement, TOPI);
    await expect(topi.queryByTestId(`accept-origins-${TOPI}`)).toBeNull();

    // A tap places the line there, and a rack already chosen is off.
    await userEvent.click(kaos.getByTestId(`accept-origin-${KAOS}-${A_01_2}`));
    await waitFor(() => expect(kaos.getByTestId(`accept-balanced-${KAOS}`)).toHaveTextContent("2 placed"));
    await expect(within(kaos.getByTestId(`accept-placement-${KAOS}-0`)).getByTestId("rack-select")).toHaveTextContent("A-01-2");
    await expect(kaos.getByTestId(`accept-origin-${KAOS}-${A_01_2}`)).toBeDisabled();
  },
};
