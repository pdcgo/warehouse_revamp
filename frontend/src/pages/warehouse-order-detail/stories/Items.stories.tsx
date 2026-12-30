import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { escapeFrom } from "../../../components/chrome/layerStory";
import { userEvent } from "../../../lib/userEventStory";
import { At106, WAREHOUSE_ORDER_DETAIL_META, loaded } from "./kit";

// THE WAREHOUSE'S ORDER PAGE — Produk: what goes in the parcel, and every rack each line was taken from. The page's
// stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen); what they
// share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/Detail/Items",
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
    await expect(within(first).getByTestId("warehouse-order-rack-301-41-count")).toHaveTextContent(/^1$/);
    await expect(within(line).getByTestId("warehouse-order-rack-301-42")).toHaveTextContent("A-01-2");
    // The rack's name under its code, once the warehouse's racks have answered.
    await waitFor(() => expect(first).toHaveTextContent("Aisle A bawah"));
    await expect(getComputedStyle(within(first).getByText("A-01-1")).fontWeight).toBe("700");
  },
};

// A RACK IS A PILL WITH THE RACK ICON, AS ON THE PICK PAGE (a-rack-is-a-pill-with-the-rack-icon) — the racks menu's icon
// first, the code, the name beside it, its units in a circle; rounded at both ends; the unplaced pile and a line with no
// recorded rack are pills in the warning tone.
export const ARackIsAPill: Story = {
  name: "A rack is a pill",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const pill = await canvas.findByTestId("warehouse-order-rack-301-41");

    await expect(pill.firstElementChild?.tagName.toLowerCase()).toBe("svg");
    await expect(parseFloat(getComputedStyle(pill).borderTopLeftRadius)).toBeGreaterThanOrEqual(pill.offsetHeight / 2);
    await waitFor(() => expect(pill).toHaveTextContent(/^A-01-1Aisle A bawah 1$/));
    const unplaced = canvas.getByTestId("warehouse-order-rack-302-0");
    await expect(getComputedStyle(unplaced).color).not.toBe(getComputedStyle(pill).color);
    await expect(canvas.getByTestId("warehouse-order-norack-303").firstElementChild?.tagName.toLowerCase()).toBe("svg");
  },
};

// A PLACE IS NOT AN ABSENCE — the unplaced pile is said by its name; and an order from before stock was integrated (#149)
// took nothing, so there is no rack to name, and the line says so rather than reading blank.
export const UnplacedAndUnrecordedAreSaid: Story = {
  name: "Unplaced and unrecorded",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("warehouse-order-rack-302-0")).toHaveTextContent("Processing"));
    await expect(canvas.getByTestId("warehouse-order-norack-303")).toHaveTextContent("None");
  },
};

// WHAT IT HOLDS, IN THREE CARDS OVER THE LINES (the-order-page-has-the-parcel-pages-shape) — how many products, their units,
// and the racks walked to: 101's lines came off A-01-1 and A-01-2, and the unplaced pile is no rack. And no price, no line
// total: the building does not read another team's cost.
export const TheSectionSaysWhatItHolds: Story = {
  name: "Three cards over the lines",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const panel = canvas.getByTestId("warehouse-order-items-panel");

    for (const [card, value] of [
      ["products", "3"],
      ["units", "4pcs"],
      ["racks", "2"],
    ] as const) {
      await waitFor(() => expect(canvas.getByTestId(`warehouse-order-stat-${card}`)).toHaveTextContent(new RegExp(`${value}$`)));
    }
    await expect(panel).not.toHaveTextContent("Rp");
    await expect(within(panel).queryByText(/cost|price|total/i)).toBeNull();
  },
};

// NO LINE UNDER THE LAST LINE (a-table-with-no-pager-ends-bare) —
// every line is listed, no pager under them, so the rows between keep their rule and the last one ends bare.
export const TheLastLineEndsBare: Story = {
  name: "Last line ends bare",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const cells = (productId: number) =>
      [...canvas.getByTestId(`warehouse-order-item-${productId}`).querySelectorAll("td")].map(
        (td) => getComputedStyle(td).borderBottomWidth,
      );

    await expect(cells(301).every((width) => width !== "0px")).toBe(true);
    await expect(cells(303).every((width) => width === "0px")).toBe(true);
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

// A LINE SHOWS ITS PRODUCT'S PICTURE (a-product-line-shows-its-picture) — 106's Beras, the fixture product with one, read in one ProductByIds; a click opens
// it big (a-small-picture-opens-its-preview). A product with no picture keeps the placeholder.
export const ALineShowsItsPicture: Story = {
  name: "Picture",
  render: () => <At106 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(await canvas.findByTestId("product-list-item-image-74", {}, { timeout: 4000 }));
    const preview = await screen.findByTestId("image-preview");
    await waitFor(() => expect(preview).toBeVisible());
    await expect(preview).toHaveTextContent("Beras Pandan Wangi 5kg");
    // Esc once the preview hears it (escapeFrom): pressed before its layer armed, the Esc went to the page and the preview
    // stayed open — red under the batched late-frame probe (#409).
    await escapeFrom(preview);
    await waitFor(() => expect(screen.queryByTestId("image-preview")).toBeNull());
  },
};
