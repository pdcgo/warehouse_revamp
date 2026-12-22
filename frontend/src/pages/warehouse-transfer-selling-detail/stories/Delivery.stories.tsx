import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { At603, DETAIL_META, opened } from "./kit";

// THE TRIP — the shipping the team pays and the account it comes from (Ongkir), where the box goes and who carries it
// (Pengiriman), the label photo; on a phone Ongkir leads the Pengiriman tab.

const meta = {
  title: "Pages/Selling/Inventories/Transfers/Detail/Delivery",
  ...DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// SHIPPED — the resi as a pill under the title, Ongkir with the account it is paid from (an identity, no card), and the
// route and the courier in Pengiriman.
export const Shipped: Story = {
  name: "Shipped",
  render: () => <At603 />,
  play: async ({ canvasElement }) => {
    const { page } = await opened(canvasElement);

    await expect(page.getByTestId("transfer-detail-tracking")).toHaveTextContent("JNE7788990011");
    await expect(page.getByTestId("transfer-detail-shipping-cost")).toHaveTextContent("18.000");
    await waitFor(() => expect(page.getByTestId("transfer-detail-account")).toHaveTextContent("BCA Operasional"));
    await expect(page.getByTestId("transfer-detail-from")).toHaveTextContent("Gudang Pusat");
    await expect(page.getByTestId("transfer-detail-to")).toHaveTextContent("Gudang Cabang");
    await expect(page.getByTestId("transfer-action-mark-lost-603")).toBeInTheDocument();
  },
};

// THE LABEL PHOTO A attached at ship — the owning team opens it too (every-side-of-a-transfer-opens-its-label-photo): a
// link minted on click by WarehouseTransferLabelPhoto, which checks the team is a side of the transfer.
export const TheOwnerOpensTheLabelPhoto: Story = {
  name: "Label photo",
  render: () => <At603 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const open = spyOn(window, "open").mockReturnValue(null);

    await userEvent.click(await canvas.findByTestId("transfer-detail-label-photo-open"));

    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(
        "https://example.invalid/transfer-photo/doc-transfer-603-label",
        "_blank",
        "noopener,noreferrer",
      ),
    );
    open.mockRestore();
  },
};

// A PHONE HAS NO ONGKIR TAB — Ongkir is Pengiriman's first fact, and Dibayar dari its own line under it with no rule
// between the two.
export const PhoneOngkirLeadsTheDelivery: Story = {
  name: "Phone — Ongkir leads Pengiriman",
  render: () => <At603 />,
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    const { page } = await opened(canvasElement);

    await expect(page.queryByTestId("transfer-detail-tab-shipping")).toBeNull();
    await userEvent.click(page.getByTestId("transfer-detail-tab-delivery"));

    const list = await page.findByTestId("transfer-detail-facts-list");
    const facts = within(list);
    await expect(facts.getByTestId("transfer-detail-shipping")).toHaveTextContent("18.000");
    await waitFor(() => expect(facts.getByTestId("transfer-detail-paid-from")).toHaveTextContent("BCA Operasional"));
    // One group: Ongkir and Dibayar dari share it, so the list's first child holds both.
    await expect(within(list.firstElementChild as HTMLElement).getByTestId("transfer-detail-paid-from")).toBeInTheDocument();
  },
};
