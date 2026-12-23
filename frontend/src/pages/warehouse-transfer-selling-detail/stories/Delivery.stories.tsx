import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { transferCourierChargeForStory } from "../../../../.storybook/warehouseTransferStub";
import { userEvent } from "../../../lib/userEventStory";
import { At603, At605, DETAIL_META, opened } from "./kit";

// THE TRIP — the shipping the team pays and the account it comes from (Ongkir), the courier's charge at B's door it owes
// (Ongkir COD, once accepted), where the box goes and who carries it (Pengiriman), the label photo; on a phone Ongkir
// leads the Pengiriman tab, Ongkir COD after it.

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
    // Not counted in yet: B has entered no courier's charge, so no Ongkir COD.
    await expect(page.queryByTestId("transfer-detail-cod")).toBeNull();
    await expect(page.queryByTestId("section-nav-cod")).toBeNull();
    await expect(page.queryByTestId("transfer-detail-on-site")).toBeNull();
  },
};

// ONGKIR COD — THE COURIER'S CHARGE AT B'S DOOR, once accepted: B paid it there and the team owes it to B
// (the-on-site-charge-is-paid-by-b-at-accept), a section between Ongkir and Pengiriman as the restock page's
// (the-ongkir-cod-sits-over-the-delivery) — the figure, B's note, and who paid and who owes. #541's merge had lost it (#543).
export const AcceptedOngkirCod: Story = {
  name: "Accepted · Ongkir COD",
  render: () => <At605 />,
  play: async ({ canvasElement }) => {
    const { page } = await opened(canvasElement);

    const onSite = await page.findByTestId("transfer-detail-on-site");
    await expect(onSite).toHaveTextContent("5.000");
    await expect(onSite).toHaveTextContent("Biaya bongkar kurir");
    await expect(onSite).toHaveTextContent("Paid by Gudang Cabang when the box was handed over. Your team owes it");
    await expect(within(page.getByTestId("transfer-detail-cod")).getByText("Courier COD")).toBeInTheDocument();

    // Under Ongkir, over Pengiriman — in the nav too.
    const cod = page.getByTestId("transfer-detail-cod");
    const follows = (a: HTMLElement, b: HTMLElement) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    await expect(follows(page.getByTestId("transfer-detail-shipping"), cod)).toBe(true);
    await expect(follows(cod, page.getByTestId("transfer-detail-delivery"))).toBe(true);
    const navCod = page.getByTestId("section-nav-cod");
    await expect(follows(page.getByTestId("section-nav-shipping"), navCod)).toBe(true);
    await expect(follows(navCod, page.getByTestId("section-nav-delivery"))).toBe(true);
  },
};

// Counted in with no charge at the door: the section stays, saying so — as the restock's Ongkir COD.
export const AcceptedNoOngkirCod: Story = {
  name: "Accepted · no Ongkir COD",
  render: () => <At605 />,
  beforeEach: () => transferCourierChargeForStory(605n, 0, ""),
  play: async ({ canvasElement }) => {
    const { page } = await opened(canvasElement);

    await expect(await page.findByTestId("transfer-detail-on-site")).toHaveTextContent(/^None$/);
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
    // Not counted in: no Ongkir COD.
    await expect(facts.queryByTestId("transfer-detail-on-site")).toBeNull();
  },
};

// ONGKIR COD ON A PHONE — no tab of its own: Pengiriman's fact right after Ongkir and Dibayar dari, a rule above it, the
// charge and B's note alone — a restock's phone drops the who-owes-whom line too (the-phones-payment-is-its-own-tab).
export const PhoneOngkirCodFollowsOngkir: Story = {
  name: "Phone — Ongkir COD after Ongkir",
  render: () => <At605 />,
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    const { page } = await opened(canvasElement);

    await expect(page.queryByTestId("transfer-detail-tab-cod")).toBeNull();
    await userEvent.click(page.getByTestId("transfer-detail-tab-delivery"));

    const list = await page.findByTestId("transfer-detail-facts-list");
    const onSite = within(list).getByTestId("transfer-detail-on-site");
    await expect(onSite).toHaveTextContent("5.000");
    await expect(onSite).toHaveTextContent("Biaya bongkar kurir");
    await expect(onSite).not.toHaveTextContent(/owes/);
    // The second group, under Ongkir's (the rules between the groups are empty elements of their own).
    const groups = Array.from(list.children).filter((child) => child.childElementCount > 0) as HTMLElement[];
    await expect(within(groups[1]!).getByTestId("transfer-detail-on-site")).toBe(onSite);
    await expect(page.getAllByTestId("transfer-detail-on-site")).toHaveLength(1);
  },
};
