import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import { DETAIL_META, opened, parcelAt, writes } from "./kit";

const At802 = parcelAt("802");
const At803 = parcelAt("803");

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/Detail/Lines",
  ...DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE RACKS ARE THE TAKE'S — a two-product sample lists every rack each line's take drew from, each with its count.
export const EachLineNamesTheRacksItsTakeDrew: Story = {
  name: "Each line names its racks",
  render: () => <At802 />,
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await expect(canvas.getByTestId("custom-shipment-rack-74-41")).toHaveTextContent(/^A-01-1\s*2$/);
    await expect(canvas.getByTestId("custom-shipment-rack-75-42")).toHaveTextContent(/^A-01-2\s*4$/);
    // The summary over them: two products, six units, two racks to walk to.
    await expect(canvas.getByTestId("custom-shipment-stat-products")).toHaveTextContent("2");
    await expect(canvas.getByTestId("custom-shipment-stat-units")).toHaveTextContent("6");
    await expect(canvas.getByTestId("custom-shipment-stat-racks")).toHaveTextContent("2");
  },
};

// A RESHIP'S UNITS WERE NEVER ON A RACK (a-restocks-broken-units-are-just-broken-for-now): no rack column — the page names
// the restock and the broken note written at Terima.
export const AReshipListsTheBrokenUnits: Story = {
  name: "A reship lists the broken units",
  render: () => <At803 />,
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await expect(canvas.getByTestId("custom-shipment-detail-kind")).toHaveTextContent("Supplier Return");
    await expect(canvas.getByTestId("custom-shipment-lines-broken-hint")).toHaveTextContent("Broken units of restock #512 — never on a rack.");
    await expect(canvas.getByTestId("custom-shipment-broken-76")).toHaveTextContent("Botol pecah");
    await expect(canvas.queryByTestId("custom-shipment-rack-76-42")).toBeNull();
    await expect(canvas.queryByTestId("custom-shipment-stat-racks")).toBeNull();
    await expect(canvas.getByTestId("custom-shipment-qty-76")).toHaveTextContent("4");
    await expect(canvas.getByTestId("custom-shipment-detail-recipient")).toHaveTextContent("CV Cahaya Abadi");
    await expect(canvas.getByTestId("custom-shipment-pick-open")).toBeVisible();
  },
};

// AMBIL OPENS THE PICK LIST for this one parcel — the walk, the scans and setting it picked are the pick list's own
// (pages/custom-shipment-pick); this page writes nothing.
export const PickOpensThePickList: Story = {
  name: "Ambil opens the pick list",
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-pick-open"));
    await canvas.findByTestId("pick-order-page", {}, { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("?ids=801"));
    await expect(canvas.getByTestId("pick-order-row-801")).toBeInTheDocument();
    await expect(writes()).toEqual([]);
  },
};
