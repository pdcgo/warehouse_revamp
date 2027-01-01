import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { escapeFrom } from "../../../components/chrome/layerStory";
import { nextFrame } from "../../../components/chrome/rowMenuStory";
import { userEvent } from "../../../lib/userEventStory";
import { LIST_META, loaded } from "./kit";

// THE COLUMNS (the-warehouses-parcel-columns) — the parcel's number with no heading, the team it comes from, its courier, who
// it goes to, what is in it, its freight, kind and status each a column of its own, its tags, when and by whom it was asked
// for.

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/List/Columns",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const headers = (canvasElement: HTMLElement) =>
  Array.from(canvasElement.querySelectorAll("thead th")).map((th) => (th.textContent ?? "").trim());

/** The number's column has no visible heading — it is named for the ear — and the rest read in the walk's order. */
export const TheirOrder: Story = {
  name: "Their order",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(headers(canvasElement)).toEqual(["", "", "From", "Courier", "Recipient", "Products", "Freight", "Kind", "Status", "Tags", "Created", "Actions"]);
    await expect(canvasElement.querySelectorAll("thead th")[1]).toHaveAttribute("aria-label", "Parcel");
    // Kind and status are cells of their own, no longer under the number.
    const row = within(canvas.getByTestId("custom-shipment-row-803"));
    const cells = Array.from(canvas.getByTestId("custom-shipment-row-803").querySelectorAll("td"));
    await expect(cells[1]).toHaveTextContent(/^#803$/);
    await expect(cells[7]).toContainElement(row.getByTestId("custom-shipment-kind-reship"));
    await expect(cells[8]).toContainElement(row.getByTestId("custom-shipment-status-requested"));
  },
};

/**
 * DARI — the team's name over its code, plain: nothing of its own to open (a-lists-team-is-its-name-over-its-code). Who asked
 * is under the date they asked.
 */
export const FromIsTheTeamOverItsCode: Story = {
  name: "Dari is the team over its code",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const from = canvas.getByTestId("custom-shipment-other-807");

    await waitFor(() => expect(from).toHaveTextContent("Toko Kenanga"));
    await expect(within(from).getByTestId("custom-shipment-other-code-807")).toBeVisible();
    await expect(from.querySelector("button, svg")).toBeNull();
    await expect(from).not.toHaveTextContent(/by /);
    await expect(canvas.getByTestId("custom-shipment-created-by-807")).toHaveTextContent(/^by /);
  },
};

/** PENERIMA — the person, and what the parcel is about under them. */
export const TheRecipientIsAColumn: Story = {
  name: "Penerima is a column",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("custom-shipment-recipient-801")).toBeVisible();
    await expect(canvas.getByTestId("custom-shipment-recipient-801")).not.toHaveTextContent(/^$/);
  },
};

/**
 * PRODUK, as the restock lists' — how many and how many pieces, then the SKU; more than one opens them all in a dialog
 * that names the parcel by its identity card and prices nothing.
 */
export const ProductsOpenTheirDialog: Story = {
  name: "Produk opens its dialog",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("custom-shipment-items-801")).toHaveTextContent("1 product · 3 pcsSKU-BERAS-5K");
    const cell = canvas.getByTestId("custom-shipment-items-802");
    await expect(cell).toHaveTextContent("2 products · 6 pcs");
    await userEvent.click(within(cell).getByTestId("custom-shipment-items-802-lines-more"));

    const dialog = await screen.findByTestId("custom-shipment-items-802-lines-dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    // Titled by its parcel (a-product-dialog-is-titled-by-its-record), no card over the lines.
    await expect(within(dialog).getByTestId("custom-shipment-items-802-lines-title")).toHaveTextContent(/^Products of Parcel #802$/);
    await expect(within(dialog).queryByTestId("custom-shipment-items-identity-802")).toBeNull();
    await expect(within(dialog).getByTestId("custom-shipment-items-802-lines").querySelectorAll("tbody tr")).toHaveLength(2);
    await expect(within(dialog).queryByTestId("custom-shipment-items-802-lines-total")).toBeNull();
    // The dialog is not the parcel's page.
    await expect(canvas.queryByTestId("custom-shipment-warehouse-page")).toBeNull();
  },
};

/**
 * THE TAG CELL OPENS UBAH TAG, NOT THE PARCEL — a round + while the parcel has none, the cell alone a step darker under
 * the pointer (a-tag-cell-offers-a-plus-and-opens-its-editor).
 */
export const TheTagCellOpensUbahTag: Story = {
  name: "The tag cell opens Ubah Tag",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const empty = canvasElement.querySelector<HTMLElement>("[data-testid^='custom-shipment-list-tags-add-']");
    await expect(empty).not.toBeNull();
    const id = empty!.getAttribute("data-testid")!.replace("custom-shipment-list-tags-add-", "");
    const cell = canvas.getByTestId(`custom-shipment-list-tags-cell-${id}`);
    await expect(cell).toHaveAttribute("data-opens", "tags");
    await expect(within(cell).queryByTestId(`custom-shipment-list-tags-${id}`)).toBeNull();

    await userEvent.click(cell);
    const popup = await screen.findByTestId(`custom-shipment-list-tag-popover-${id}`);
    await waitFor(() => expect(popup).toBeVisible());
    await expect(canvas.queryByTestId("custom-shipment-warehouse-page")).toBeNull();
    // Esc once the dialog HEARS it (`escapeFrom`): zag arms a dialog's Esc a frame after it opens, and an Esc pressed
    // before that frame is lost — the dialog stayed open (`data-state="open"`) on a loaded full run (#587). It then
    // leaves in a frame (zag's presence): that frame first, then the clock.
    await escapeFrom(popup);
    await nextFrame();
    await waitFor(() => expect(screen.queryByTestId(`custom-shipment-list-tag-popover-${id}`)).toBeNull());

    // A tagged parcel's cell opens it too, and draws no +.
    const tagged = canvas.getByTestId("custom-shipment-list-tags-cell-807");
    await expect(within(tagged).queryByTestId("custom-shipment-list-tags-add-807")).toBeNull();
    await userEvent.click(tagged);
    await waitFor(() => expect(screen.getByTestId("custom-shipment-list-tag-popover-807")).toBeVisible());
  },
};

/** ONGKIR — the amount over who pays; "Rp -" while there is none, and always for the team's own, which is not sent. */
export const Freight: Story = {
  name: "Ongkir",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("custom-shipment-pay-804")).toHaveTextContent("Rp 12.000Paid by the warehouse");
    await expect(canvas.getByTestId("custom-shipment-pay-801")).toHaveTextContent("Rp -Paid by the warehouse");
    await expect(canvas.getByTestId("custom-shipment-pay-802")).toHaveTextContent("Rp -Paid by the team");
  },
};
