import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { moneySent } from "../../../features/customShipment/storyKit";
import { dialogGivesTheFocusBack } from "../../../components/chrome/rowMenuStory";
import { userEvent } from "../../../lib/userEventStory";
import { LIST_META, loaded, rowIds } from "./kit";

// THE ROWS OF THE WAREHOUSE'S QUEUE — its tabs, what a row opens, what it is sent, its menu.

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/List/Rows",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// The Requested tab is the work waiting — the reship among the samples.
export const TheRequestedTabIsTheWorkWaiting: Story = {
  name: "The requested tab is the work waiting",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-tab-requested"));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["807", "803", "801"]));
  },
};

// A row opens its parcel page.
export const ARowOpensItsParcelPage: Story = {
  name: "A row opens its parcel page",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-row-801"));
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-warehouse-page")).toBeVisible(), { timeout: 5000 });
  },
};

// THE WAREHOUSE IS ANSWERED NO SELLER MONEY — not only undrawn: the list rows the stub SENT Gudang Pusat carry no sample
// value, no line value, no team account and no *Kami bayar* ongkir (unset, not 0 — a-warehouse-sees-no-seller-money,
// the-warehouse-sees-the-ongkir-it-paid); the ongkir it paid itself (804) is its own.
export const TheWarehouseIsSentNoSellerMoney: Story = {
  name: "The warehouse is sent no seller money",
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);

    await expect(moneySent("CustomShipmentList", 11n, 802n)).toEqual({
      total: undefined,
      itemTotals: [undefined, undefined],
      financeAccountId: 0n,
      shippingCost: undefined,
    });
    await expect(moneySent("CustomShipmentList", 11n, 804n)).toEqual({
      total: undefined,
      itemTotals: [undefined],
      financeAccountId: 0n,
      shippingCost: 12000,
    });
  },
};

/**
 * UBAH TAG'S DIALOG GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#240): the queue's 801 ⋯ → Ubah Tag, then Esc, three
 * times over with the pointer left where the item was; the focus is back on the ⋯ each time, never on the page.
 */
export const TagsGivesTheFocusBack: Story = {
  name: "Desktop — Ubah Tag's dialog gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId("custom-shipment-row-801"), "custom-shipment-row-menu-801", "custom-shipment-action-edit-tags-801");
  },
};
