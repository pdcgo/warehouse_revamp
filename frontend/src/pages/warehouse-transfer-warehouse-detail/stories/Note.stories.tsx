import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { DETAIL_META, routedAt } from "./kit";

const At602 = routedAt(602n);

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Detail/Note",
  ...DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE TEAM'S NOTE IS A SECTION OF ITS OWN on a desktop, in the nav as the others.
export const ItsOwnSection: Story = {
  name: "Its own section",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("section-nav-note")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getAllByTestId("transfer-detail-note")[0]).toHaveTextContent("Stok untuk wilayah timur");
    await expect(canvas.getByTestId("transfer-detail-delivery")).not.toHaveTextContent("Stok untuk wilayah timur");
  },
};

/** No note is said, in its section. */
export const NoNote: Story = {
  name: "No note",
  render: () => <At602 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId("section-nav-note", {}, { timeout: 5000 });
    await expect(canvas.getAllByTestId("transfer-detail-note")[0]).toHaveTextContent(/no note/i);
  },
};

// ON A PHONE it is a grey alert on Produk, under the summary and over the lines — no tab
// (a-single-note-is-a-grey-alert-over-the-lines).
export const PhoneAlert: Story = {
  name: "Phone · an alert over the lines",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const note = await canvas.findByText("Stok untuk wilayah timur", {}, { timeout: 5000 });
    await expect(canvas.getByRole("tabpanel")).toContainElement(note);
    await expect(note.compareDocumentPosition(canvas.getByTestId("transfer-line-6011")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(canvas.queryByRole("tab", { name: "Note" })).toBeNull();
  },
};
