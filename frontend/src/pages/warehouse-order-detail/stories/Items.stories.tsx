import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { WAREHOUSE_ORDER_DETAIL_META, loaded } from "./kit";

// THE WAREHOUSE'S ORDER PAGE — Barang: what goes in the parcel, and every rack each line was taken from. The page's
// stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen); what they
// share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse Order/Detail/Items",
  ...WAREHOUSE_ORDER_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// EVERY RACK, EACH WITH ITS QUANTITY — never one chosen on the reader's behalf (#135/#151): Kaos Polos Hitam ×2 came off
// A-01-1 and A-01-2, one each. A rack is its code in bold with its NAME under it (a-rack-is-its-code-with-its-name-under).
export const EveryRackIsListed: Story = {
  name: "Every rack listed",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const line = canvas.getByTestId("warehouse-order-item-301");

    await expect(line).toHaveTextContent("Kaos Polos Hitam — M");
    await expect(line).toHaveTextContent("KPH-M");
    await expect(line).toHaveTextContent("2");
    const first = await within(line).findByTestId("warehouse-order-rack-301-41");
    await expect(first).toHaveTextContent("A-01-1");
    await expect(first).toHaveTextContent("×1");
    await expect(within(line).getByTestId("warehouse-order-rack-301-42")).toHaveTextContent("A-01-2");
    // The rack's name under its code, once the warehouse's racks have answered.
    await waitFor(() => expect(first).toHaveTextContent("Aisle A bawah"));
    await expect(getComputedStyle(within(first).getByText("A-01-1")).fontWeight).toBe("700");
  },
};

// A PLACE IS NOT AN ABSENCE — the unplaced pile is said by its name; and an order from before stock was integrated (#149)
// took nothing, so there is no rack to name, and the line says so rather than reading blank.
export const UnplacedAndUnrecordedAreSaid: Story = {
  name: "Unplaced and unrecorded",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("warehouse-order-rack-302-0")).toHaveTextContent("Unplaced"));
    await expect(canvas.getByTestId("warehouse-order-norack-303")).toHaveTextContent("No recorded shelf");
  },
};

// WHAT IT HOLDS, UNDER ITS TITLE — the units in the parcel, counted (a-long-section-title-is-one-word-and-a-line). And no
// price, no line total: the building does not read another team's cost.
export const TheSectionSaysWhatItHolds: Story = {
  name: "Units under the title",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const panel = canvas.getByTestId("warehouse-order-items-panel");

    await expect(panel).toHaveTextContent("4 units go in this parcel");
    await expect(panel).not.toHaveTextContent("Rp");
    await expect(within(panel).queryByText(/cost|price|total/i)).toBeNull();
  },
};

// THE PRODUCT CODE COPIES (sku-is-copyable) — it is what the crew types into a search or reads to a colleague.
export const TheProductCodeCopies: Story = {
  name: "Product code copies",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("product-list-item-sku-301")).toHaveTextContent("KPH-M");
    await expect(canvas.getByTestId("product-list-item-sku-301").tagName).toBe("BUTTON");
  },
};
