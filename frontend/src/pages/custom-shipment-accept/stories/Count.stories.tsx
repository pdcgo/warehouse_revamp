import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { A_01_1, confirmAccept, count, place } from "../../../features/receiving/storyReceiving";
import { resolutionCalls } from "../../../features/restockResolution/storyKit";
import { ACCEPT_META, loaded } from "./kit";

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/Accept/Count",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** 14 in the box, 1 of them broken: 13 good go to the rack, the line says 1 short, and that is what is sent. */
export const BrokenAndShort: Story = {
  name: "Broken and short",
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);

    await count(canvasElement, 73n, "14", "1");
    await place(canvasElement, 73n, 0, A_01_1);
    await confirmAccept(canvasElement);

    await waitFor(() => expect(resolutionCalls()).toHaveLength(1), { timeout: 5000 });
    await expect(resolutionCalls()[0]!.req).toMatchObject({ id: 902n, lines: [{ itemId: 90201n, received: 14n, broken: 1n, rackId: A_01_1 }] });
  },
};
