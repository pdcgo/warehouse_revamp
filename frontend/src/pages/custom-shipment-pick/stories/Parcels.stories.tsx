import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { customShipmentWrites } from "../../../../.storybook/customShipmentScenario";
import { userEvent } from "../../../lib/userEventStory";
import { PICK_META, loaded, pickAt } from "./kit";

const Several = pickAt("801,807,803");
const Reship = pickAt("803");
const OneLeftOut = pickAt("801,808");
const PerParcel = pickAt("801,807,803&view=awb");

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/Pick/Parcels",
  ...PICK_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three parcels, one walk — every parcel on the list, none set picked until one is whole and ticked. */
export const SeveralParcels: Story = {
  name: "Several parcels",
  render: () => <Several />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    for (const id of ["801", "807", "803"]) await expect(canvas.getByTestId(`pick-order-row-${id}`)).toBeInTheDocument();
    await expect(canvas.getByTestId("pick-order-count-801")).toHaveTextContent(/^0 \/ 3$/);
    await expect(canvas.getByTestId("pick-order-count-803")).toHaveTextContent(/^0 \/ 4$/);
    await expect(canvas.getByTestId("pick-order-set-packed")).toBeDisabled();
    await expect(customShipmentWrites()).toEqual([]);
  },
};

/** The same, grouped per parcel — each parcel heads its own lines. */
export const GroupedPerParcel: Story = {
  name: "Per parcel",
  render: () => <PerParcel />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("pick-awb-801")).toBeInTheDocument());
    await expect(canvas.getByTestId("pick-awb-803")).toBeInTheDocument();
    await expect(canvas.getByTestId("pick-awb-807")).toBeInTheDocument();
  },
};

/** A reship's broken units were never on a rack: its line is in the walk with no shelf, and counts all the same. */
export const AReship: Story = {
  name: "A reship",
  render: () => <Reship />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("pick-order-count-803")).toHaveTextContent(/^0 \/ 4$/);
    await expect(canvas.getByTestId("pick-line-76")).toBeInTheDocument();
    await userEvent.click(canvas.getByTestId("pick-line-fill-76"));
    await waitFor(() => expect(canvas.getByTestId("pick-order-count-803")).toHaveTextContent(/^4 \/ 4$/));
  },
};

/** One already picked is listed and left out of the walk: no box to tick, its units not asked for again. */
export const OneIsLeftOut: Story = {
  name: "One left out",
  render: () => <OneLeftOut />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("pick-order-left-out-808")).toBeInTheDocument();
    await expect(within(canvas.getByTestId("pick-order-row-808")).queryByTestId("pick-order-check-808")).toBeNull();
    await expect(canvas.getByTestId("pick-order-check-801")).toBeInTheDocument();
  },
};
