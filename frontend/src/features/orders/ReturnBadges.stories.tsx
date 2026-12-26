import type { Meta, StoryObj } from "@storybook/react-vite";
import { create } from "@bufbuild/protobuf";
import { HStack } from "@chakra-ui/react";
import { expect, screen, waitFor, within } from "storybook/test";

import { OrderSchema, OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../lib/userEventStory";
import { ReturnGoesTo, ReturnStateBadge } from "./ReturnBadges";

// WHERE A RETURN HAS GOT TO, AND WHERE IT GOES — the two badges Retur's list, a return's own page and Terima Retur share.

let rowClicks = 0;

const WAITING = create(OrderSchema, { id: 106n, status: OrderStatus.RETURN });
const ACCEPTED = create(OrderSchema, { id: 107n, status: OrderStatus.RETURN_COMPLETED });

function InARow() {
  return (
    <HStack p="2" gap="3" onClick={() => (rowClicks += 1)}>
      <ReturnStateBadge order={WAITING} />
      <ReturnStateBadge order={ACCEPTED} />
      <ReturnGoesTo order={WAITING} testId="here" />
      <ReturnGoesTo order={WAITING} goesTo={{ warehouse: "Gudang Cabang", seller: "Toko Melati" }} testId="elsewhere" />
      <ReturnGoesTo order={WAITING} goesTo={{ seller: "Toko Melati" }} testId="none-set" />
    </HStack>
  );
}

const meta = {
  title: "Features/Orders/ReturnBadges",
  component: InARow,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** THE STATE IN THE LIST'S TWO WORDS — a return waits, or it was accepted; none of the order's own status names. */
export const TheStateReadsAsTheTabs: Story = {
  name: "State · Waiting, Accepted",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("return-list-state-106")).toHaveTextContent(/^Waiting$/);
    await expect(canvas.getByTestId("return-list-state-107")).toHaveTextContent(/^Accepted$/);
  },
};

/**
 * WHERE IT GOES (another-warehouses-return-is-a-badge) — nothing for a return this warehouse accepts; another warehouse's
 * name in amber; none set, said so. A click says why in a popover (another-warehouses-return-explains-in-a-popover) and
 * never reaches the row.
 */
export const WhereItGoes: Story = {
  name: "Goes to · a badge that says why",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    rowClicks = 0;

    await expect(canvas.queryByTestId("here")).toBeNull();
    await expect(canvas.getByTestId("elsewhere")).toHaveTextContent(/^Gudang Cabang$/);
    await expect(canvas.getByTestId("none-set")).toHaveTextContent(/^No return warehouse/);

    await userEvent.click(canvas.getByTestId("elsewhere"));
    const why = await screen.findByTestId("elsewhere-why");
    await waitFor(() => expect(why).toBeVisible());
    await expect(why).toHaveTextContent("Gudang Cabang");
    await expect(why).toHaveTextContent("Toko Melati");
    await expect(rowClicks).toBe(0);
  },
};
