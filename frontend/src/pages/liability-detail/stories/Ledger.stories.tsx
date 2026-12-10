import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { marker, routedPage, asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { LiabilityDetailPage } from "../index";

// THE PAIR PAGE'S LEDGER, as docs/acceptances/balance/position.md's `frontend` givens draw it — each story names its
// acceptance id. Toko Melati (12, selling — the seed's Selling 1) reads its pair with Gudang Pusat (11, Warehouse 1).
const MelatiAtGudangPusat = routedPage(
  [
    { path: "/liability/:counterpartyId", element: <LiabilityDetailPage /> },
    marker("/liability", "at-liability-list"),
  ],
  "/liability/11",
);

const meta = {
  title: "Pages/Every Team/Accounts/Liability/Detail/Ledger",
  component: LiabilityDetailPage,
  render: () => <MelatiAtGudangPusat />,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
} satisfies Meta<typeof LiabilityDetailPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * position.md 17 — `selling:owner` opens its pair with Gudang Pusat, where an order fee (order #8990, Rp 30.000) was
 * charged and then reversed when the order was cancelled → reversal labelled: the reversing entry carries the Reversal
 * badge beside its cause, the fee it undoes does not.
 */
export const AReversedOrderFeeIsLabelled: Story = {
  name: "17 · A reversed order fee is labelled",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const ledger = await canvas.findByTestId("liability-detail-all", {}, { timeout: 3000 });

    const reversal = await within(ledger).findByTestId("liability-detail-entry-509");
    await waitFor(() => expect(within(reversal).getByTestId("liability-detail-reversal-509")).toHaveTextContent("Reversal"));
    await expect(reversal).toHaveTextContent("Order fee · order #8990");

    const fee = within(ledger).getByTestId("liability-detail-entry-510");
    await expect(fee).toHaveTextContent("Order fee · order #8990");
    await expect(within(fee).queryByTestId("liability-detail-reversal-510")).toBeNull();
  },
};
