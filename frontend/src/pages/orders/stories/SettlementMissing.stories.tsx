import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { SETTLEMENT_NEVER_OPENED, orders, teams } from "../../../../.storybook/fixtures";
import { userEvent } from "../../../lib/userEventStory";
import { OrdersPage } from "../index";
import { SellerOrdersPage } from "../SellerOrders";
import { applyFilterPanel, openFilterPanel, ownIds, rowIds } from "./kit";

// a-missing-account-is-found-by-its-opened-at, design accepted in the-settlement-missing-badge-is-accepted
// (docs/business/settlement/context_decision.md). The order list with what the decision adds: *Settlement account: Not opened* behind
// the Filter button (`OrderListFilter.settlement_not_opened`) and, on a row whose account never opened
// (`settlement_opened_at_unix` 0), a warning badge under its status (an-order-without-settlement-reads-tanpa-settlement) — so the
// orders a person must fix by hand on the order page (a-missing-account-is-fixed-by-hand) are a click away, not a grep.
//
// LIVE for every reader of the list since the accept — TheLiveListShowsIt pins it on the routed `/orders` (OrdersPage).
// Toko Melati's 103 and 109 are the fixtures that never opened.

const TEAM = teams[1]!; // Toko Melati (12)

const Seller = routedPage(
  [
    { path: "/orders", element: <SellerOrdersPage /> },
    marker("/orders/new", "at-order-create"),
    marker("/orders/:orderId", "at-order-detail"),
  ],
  "/orders",
);

const Live = routedPage(
  [
    { path: "/orders", element: <OrdersPage /> },
    marker("/orders/:orderId", "at-order-detail"),
  ],
  "/orders",
);

const meta = {
  title: "Pages/Selling/Orders/List/SettlementMissing",
  component: SellerOrdersPage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen" },
  beforeEach: asTeam(TEAM.id),
  render: () => <Seller />,
} satisfies Meta<typeof SellerOrdersPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const OWN = orders.filter((o) => o.teamId === TEAM.id);
const MISSING = OWN.filter((o) => SETTLEMENT_NEVER_OPENED.has(o.id));
const OPENED = OWN.filter((o) => !SETTLEMENT_NEVER_OPENED.has(o.id));

// THE BADGE: every row whose account never opened carries it, under its status; a row that opened carries none.
export const TheRowSaysTheAccountNeverOpened: Story = {
  name: "The row's badge",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId(`order-row-${OWN[0]!.id}`);

    for (const o of MISSING) {
      await expect(canvas.getByTestId(`order-settlement-missing-${o.id}`)).toHaveTextContent("No settlement");
    }

    for (const o of OPENED) {
      await expect(canvas.queryByTestId(`order-settlement-missing-${o.id}`)).toBeNull();
    }
  },
};

// THE FILTER: applied, the list is exactly the orders still missing an account — the server's filter, so the pager
// counts them too — and a chip names it; Reset brings every order back.
export const TheFilterListsOnlyTheMissing: Story = {
  name: "The filter",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId(`order-row-${OWN[0]!.id}`);

    const panel = await openFilterPanel(canvasElement);
    await userEvent.click(panel.getByTestId("orders-settlement-chip-on"));
    await applyFilterPanel();

    await waitFor(() => expect(rowIds(canvasElement)).toEqual(ownIds((o) => SETTLEMENT_NEVER_OPENED.has(o.id))));
    await expect(canvas.getByTestId("orders-filters-applied-settlement")).toHaveTextContent("Settlement account: Not opened");

    await userEvent.click(canvas.getByTestId("orders-filters-clear"));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(ownIds()));
  },
};

// THE SAME LIST ON A PHONE-SHAPED CANVAS — for looking: the filter sits in the sheet with the others, the badge on
// a line of its card. No play(): the viewport global resizes the workbench canvas only.
export const Mobile: Story = {
  globals: { viewport: { value: "mobile2" } },
};

// THE LIVE LIST SHOWS IT (the-settlement-missing-badge-is-accepted): the routed `/orders` — what every reader opens —
// carries the badge on the rows that never opened, none on the rest, and offers the filter.
export const TheLiveListShowsIt: Story = {
  name: "On the live list",
  render: () => <Live />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId(`order-row-${MISSING[0]!.id}`);

    for (const o of MISSING) {
      await expect(canvas.getByTestId(`order-settlement-missing-${o.id}`)).toHaveTextContent("No settlement");
    }

    await expect(canvas.queryByTestId(`order-settlement-missing-${OPENED[0]!.id}`)).toBeNull();

    const panel = await openFilterPanel(canvasElement);
    await expect(panel.getByTestId("orders-settlement-chip-on")).toHaveTextContent("Not opened");
  },
};
