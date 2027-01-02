import { screen, waitFor, within, expect } from "storybook/test";

import { orders, teams } from "../../../../.storybook/fixtures";
import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { userEvent } from "../../../lib/userEventStory";
import { OrdersPage } from "../index";

// WHAT THE STORY FILES OF THE SELLING TEAM'S ORDER LIST SHARE — `../index.stories.tsx` is what the page leads with (Default,
// Mobile), this folder one file per part (stories-are-grouped-by-the-part-of-the-screen). Each file keeps its own `title`
// literal — Storybook reads it statically — and spreads the rest from here.
//
// The scene is Toko Melati, standing in front of the orders it took. The team is chosen by planting the current-team key
// before the providers mount (`asTeam`), which is what the team switcher does — the page has no prop for it, and should not.
// A warehouse's orders are its own screen at `/warehouse-orders` (Pages/Warehouse Order/List).

export const TEAM = teams[1]!; // Toko Melati (12)

/** The fixture orders this team placed. */
export const OWN = orders.filter((o) => o.teamId === TEAM.id);

export const Routed = routedPage(
  [
    { path: "/orders", element: <OrdersPage /> },
    marker("/orders/new", "at-order-create"),
    marker("/orders/:orderId", "at-order-detail"),
    marker("/order-drafts", "at-order-drafts"),
    marker("/warehouse-orders", "at-warehouse-orders"),
  ],
  "/orders",
);

/** Everything in a file's meta but its title. */
export const ORDERS_META = {
  component: OrdersPage,
  parameters: {
    // `useTeam()` throws outside a TeamProvider, and this page reads the current team on every path.
    signedIn: true,
    // The page builds its own data router (see pageStory.tsx), so the shared one stands down.
    dataRouter: true,
    layout: "fullscreen",
  },
  beforeEach: asTeam(TEAM.id),
  render: () => <Routed />,
};

/**
 * WHERE THE STRIP'S CONTROLS ARE: on a desktop in the strip itself — the warehouse, the shop, who typed it in, the dates; on
 * a phone every control but the search is in a bottom sheet behind the Filter button, opened here.
 */
export async function filterControls(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  return canvas.queryByTestId("orders-warehouse-filter") ? canvas : openFilterPanel(canvasElement);
}

/**
 * WHAT IS BEHIND THE FILTER BUTTON — a desktop's panel (the marketplace, the tags, the settlement: a draft until
 * `applyFilterPanel`), a phone's sheet.
 */
export async function openFilterPanel(canvasElement: HTMLElement) {
  await userEvent.click(within(canvasElement).getByTestId("orders-filters-open"));
  const panel = await screen.findByTestId("orders-filters-sheet");
  await waitFor(() => expect(panel).toBeVisible());

  return within(panel);
}

/** Apply on the desktop's panel, which closes with it — shut, it stays in the page, hidden. */
export async function applyFilterPanel() {
  await userEvent.click(screen.getByTestId("orders-filters-apply"));
  await waitFor(() => expect(screen.getByTestId("orders-filters-sheet")).not.toBeVisible());
}

/** The orders on screen, by id. */
export const rowIds = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll("[data-testid^='order-row-']")].map((el) => el.getAttribute("data-testid")!.replace("order-row-", "")).sort();

/** The orders of this team, by id — every one, or those a question keeps. */
export const ownIds = (keep: (order: (typeof OWN)[number]) => boolean = () => true) =>
  OWN.filter(keep)
    .map((order) => order.id.toString())
    .sort();
