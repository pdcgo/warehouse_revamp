import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { formatRupiah } from "../../../lib/money";
import { FULL, ORDER_DETAIL_META, SELLER } from "./kit";

// THE ORDER DETAIL'S `frontend` ACCEPTANCE GIVEN — docs/acceptances/inventory/order.md 2: the order a `selling:owner`
// created shows what its items cost and the warehouse's fee. The page as the seller reads it (asRole(SELLING_OWNER) in
// Toko Melati, 12 — the seed's Selling 1), on 101: the order written out in full, shipping from Gudang Pusat (11).

const meta = {
  title: "Pages/Selling/Outbound/Orders/Detail/AcceptanceOrder",
  ...ORDER_DETAIL_META,
  beforeEach: [asTeam(SELLER.id), asRole(Role.SELLING_OWNER)],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const tr = (key: string) => i18n.t(key);

/** One line of the money panel — its label and its figure, read together. */
function moneyLine(panel: HTMLElement, label: string): HTMLElement {
  const text = within(panel).getByText(label, { exact: true });
  return text.parentElement!.parentElement!;
}

/**
 * order 2 — `selling:owner` wants to create an order · Product 1, own product · Warehouse 1 with its fee · Supplier 1 ·
 * note · receipt label · typed in → create order → the order shows its items cost and the warehouse fee: the money panel
 * reads the lines' cost and the fee frozen at create, each as the stub served it.
 */
export const Order2ItemsCostAndWarehouseFee: Story = {
  name: "2 · the order shows its items cost and the warehouse fee",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const panel = await canvas.findByTestId("order-money-breakdown", {}, { timeout: 4000 });

    await expect(FULL.goodsCost).toBeGreaterThan(0);
    await waitFor(() =>
      expect(moneyLine(panel, tr("orderDetail.money.productTotal"))).toHaveTextContent(formatRupiah(FULL.goodsCost)),
    );
    await expect(within(panel).getByTestId("money-fees")).toHaveTextContent(tr("orderDetail.money.fees"));
    await expect(within(panel).getByTestId("money-fees")).toHaveTextContent(formatRupiah(FULL.warehouseFee));
  },
};
