import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { orders, teams, users } from "../../../../.storybook/fixtures";
import { orderClient, userClient } from "../../../api/clients";
import { layerHears } from "../../../components/chrome/layerStory";
import { formatMarginPct, orderFee, orderMargin, orderMarginPct, orderSpend } from "../../../features/orders/margin";
import { formatRupiah } from "../../../lib/money";
import { userEvent } from "../../../lib/userEventStory";
import { ORDERS_META, OWN, TEAM, filterControls } from "./kit";

// THE ROWS — whose orders are here, what a row says, and what a click on it does.
const meta = {
  title: "Pages/Selling/Orders/List/Rows",
  ...ORDERS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The order this team must never see. */
const SOMEONE_ELSES = orders.find((o) => o.teamId !== TEAM.id)!;
// 109 ships from the OTHER warehouse (Gudang Cabang). It is still Melati's order, so it belongs here — which is the half of
// the two-sided read that a selling-team-only stub would still get right, and the reason the warehouse story checks the
// mirror of it.
const SHIPPED_FROM_ELSEWHERE = OWN.find((o) => o.warehouseId !== teams[0]!.id)!;

// THE SCOPE IS THE TEAM, whichever warehouse the goods leave from. A selling team's list is every
// order it took and nothing else — another team's orders are not "not shown yet", they are not this
// team's business at all.
export const ShowsEveryOrderThisTeamPlacedAndNobodyElses: Story = {
  name: "This team's orders, nobody else's",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId(`order-row-${OWN[0]!.id}`)).toBeInTheDocument());

    for (const o of OWN) {
      await expect(canvas.getByTestId(`order-row-${o.id}`)).toBeInTheDocument();
    }

    // Toko Kenanga's order, sitting in the same warehouse — invisible from here.
    await expect(canvas.queryByTestId(`order-row-${SOMEONE_ELSES.id}`)).toBeNull();
    // …and an order of ours that ships from a different building is still ours.
    await expect(canvas.getByTestId(`order-row-${SHIPPED_FROM_ELSEWHERE.id}`)).toBeInTheDocument();
  },
};

// THE WHOLE ROW OPENS THE ORDER, as every other list in the app does. The click target used to be
// the `#id` text alone — a few characters wide — so a row that looked clickable everywhere else did
// nothing when you clicked the shop or the total.
//
// ⚠ IT CLICKS THE DATE, WHICH IS THE POINT: a cell with nothing interactive in it, far from the two
// copy buttons and the ⋯. Those three stop the click on purpose (copying a number must not also
// navigate), and a story that clicked one of them would pass while the rest of the row was dead.
export const ClickingAnywhereOnARowOpensTheOrder: Story = {
  name: "A click opens the order",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const row = await canvas.findByTestId(`order-row-${OWN[0]!.id}`);
    await userEvent.click(within(row).getByTestId("order-placed-at"));

    await waitFor(() => expect(screen.getByTestId("at-order-detail")).toBeInTheDocument());
  },
};

// …and the two COPY buttons do NOT open it. Carrying a tracking number to a courier's site is the
// commonest thing anybody does on this screen, and doing it must not also leave the page — the copy
// would succeed and nobody would see it happen.
export const CopyingAReferenceDoesNotOpenTheOrder: Story = {
  name: "Copying does not open it",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const row = await canvas.findByTestId(`order-row-${OWN[0]!.id}`);
    await userEvent.click(within(row).getByTestId("order-receipt"));

    await expect(screen.queryByTestId("at-order-detail")).toBeNull();
  },
};

// THE TRACKING NUMBER IS THE ORDER'S OWN — `receipt_code`, the number typed at create, copyable from the row.
export const TheRowShowsTheOrdersOwnTrackingNumber: Story = {
  name: "The order's own tracking number",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const order = OWN[0]!;

    const row = await canvas.findByTestId(`order-row-${order.id}`);
    await expect(within(row).getByTestId("order-receipt")).toHaveTextContent(order.receiptCode);
  },
};

// WHAT THE ORDER LEAVES IS A COLUMN OF ITS OWN, right after the two it is made of (the-margin-has-its-own-column): the
// amount, and its share of the sale in a badge under it. An order nobody recorded a sale for (#108) has none to show.
export const TheMarginHasItsOwnColumn: Story = {
  name: "The margin, and its share as a badge",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const order = OWN[0]!;
    const unsold = OWN.find((o) => o.id === 108n)!;

    const row = within(await canvas.findByTestId(`order-row-${order.id}`, {}, { timeout: 4000 }));
    const headings = within(canvas.getByTestId("orders-table")).getAllByRole("columnheader").map((th) => th.textContent);
    await expect(headings.indexOf("Gross margin")).toBe(headings.indexOf("MP total") + 1);

    const spend = orderSpend(order.goodsCost ?? 0, orderFee(order) ?? 0, true)!;
    const margin = orderMargin(order.platformTotal!, spend)!;
    await expect(row.getByTestId("order-margin")).toHaveTextContent(formatRupiah(margin).replace(/\s/g, " "));
    await expect(row.getByTestId("order-margin-pct")).toHaveTextContent(formatMarginPct(orderMarginPct(order.platformTotal!, spend))!);

    await expect(within(canvas.getByTestId(`order-row-${unsold.id}`)).getByTestId("order-margin-none")).toBeInTheDocument();
  },
};

// HOW MANY PIECES, AND BEHIND THEM WHICH PRODUCTS (an-order-row-opens-the-products-ordered). The list carries the count
// alone, so the order is read when the dialog opens and not before — and the click never opens the order.
const readsTheOrder = () => {
  const spy = spyOn(orderClient, "orderDetail");

  return () => spy.mockRestore();
};

export const TheUnitsOpenTheProducts: Story = {
  name: "Units open the products ordered",
  beforeEach: readsTheOrder,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const units = await canvas.findByTestId("order-units-101", {}, { timeout: 4000 });
    await expect(units).toHaveTextContent(/^\d+ pcs$/);
    const pieces = parseInt(units.textContent ?? "", 10);
    await expect(orderClient.orderDetail).not.toHaveBeenCalled();

    await userEvent.click(units);
    const dialog = await screen.findByTestId("order-units-101-lines-dialog");
    await layerHears(dialog);
    await expect(within(dialog).getByTestId("order-units-101-lines-title")).toHaveTextContent("Products of Order #101");
    await waitFor(() => expect(within(dialog).queryByText("Kaos Polos Hitam — M")).not.toBeNull(), { timeout: 4000 });
    await expect(within(dialog).getByText("Topi Rajut")).toBeVisible();
    // The pieces beside the count are the same order's.
    await expect(within(dialog).getByTestId("order-units-101-lines-size-units")).toHaveTextContent(String(pieces));
    // No money beside them: a line's money is what it cost us.
    await expect(dialog.textContent).not.toMatch(/Rp/);
    await expect(orderClient.orderDetail).toHaveBeenCalledTimes(1);
    await expect(screen.queryByTestId("at-order-detail")).toBeNull();
  },
};

// THE ORDER COULD NOT BE READ — the dialog says so in the products' place, and the list stays as it is.
export const TheProductsCouldNotBeRead: Story = {
  name: "Units · the products could not be read",
  beforeEach: () => {
    const spy = spyOn(orderClient, "orderDetail").mockRejectedValue(new Error("down"));

    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByTestId("order-units-101", {}, { timeout: 4000 }));
    await waitFor(() => expect(screen.queryByTestId("order-units-101-failed")).not.toBeNull(), { timeout: 10000 });
    await expect(screen.getByTestId("order-units-101-failed")).toHaveTextContent("This order's products could not be read");
  },
};

// A PHONE READS EACH ORDER AS A CARD (a-phone-reads-an-order-as-a-card): no table, no button and no ⋯ on it — a tap opens
// the order, its pieces open their products.
export const PhoneCard: Story = {
  name: "Phone · the card",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const card = await canvas.findByTestId("order-row-101", {}, { timeout: 4000 });
    await expect(canvas.queryByRole("table")).toBeNull();
    await expect(canvas.getByTestId("orders-hold-hint")).toBeVisible();
    await expect(canvas.queryByTestId(/^order-actions-/)).toBeNull();

    const reads = within(card);
    await expect(reads.getByTestId("order-shop-101")).toHaveTextContent("Melati Official");
    await expect(reads.getByTestId("order-spend")).toHaveTextContent(/^Total cost Rp/);
    await expect(reads.getByTestId("order-margin")).toHaveTextContent(/^Gross margin Rp/);
    await expect(reads.getByTestId("order-margin-pct")).toHaveTextContent(/%$/);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

    await userEvent.click(reads.getByTestId("order-units-101"));
    await layerHears(await screen.findByTestId("order-units-101-lines-dialog"));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("order-units-101-lines-dialog")).toBeNull());
    await expect(screen.queryByTestId("at-order-detail")).toBeNull();

    await userEvent.click(reads.getByTestId("order-placed-at"));
    await waitFor(() => expect(screen.getByTestId("at-order-detail")).toBeInTheDocument());
  },
};

// THE PAGE'S PEOPLE ARE NAMED ONCE (#133, the-speed-audits-old-findings-are-fixed-smallest-first) — whoever typed each row
// in and the "created by" filter's people come from ONE UserByIDs of both id sets; a read each was UserByIDs twice a load.
export const ThePeopleAreNamedOnce: Story = {
  name: "People named once",
  beforeEach: () => {
    const spy = spyOn(userClient, "userByIDs");

    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const eko = users[4]!;
    const ekos = OWN.find((o) => o.createdByUserId === eko.id)!;

    const row = await canvas.findByTestId(`order-row-${ekos.id}`, {}, { timeout: 4000 });
    await waitFor(() => expect(within(row).getByTestId("order-placed-by")).toHaveTextContent(eko.name));

    const controls = await filterControls(canvasElement);
    await userEvent.click(within(controls.getByTestId("orders-creator-filter")).getByRole("combobox"));
    await waitFor(() => expect(screen.getByTestId(`person-filter-option-${eko.id}`)).toBeVisible(), { timeout: 5000 });
    await expect(screen.getByTestId(`person-filter-option-${eko.id}`)).toHaveTextContent(eko.name);

    const calls = (userClient.userByIDs as unknown as { mock: { calls: [{ filter?: { ids?: bigint[] } }][] } }).mock.calls;
    await expect(calls).toHaveLength(1);
    // Both sets in the one read: everyone who typed this team's orders in, the rows' typists among them.
    const typists = [...new Set(OWN.map((o) => o.createdByUserId).filter((id) => id > 0n))].map(String).sort();
    await expect((calls[0]![0].filter?.ids ?? []).map(String).sort()).toEqual(typists);
  },
};
