import { expect, screen, waitFor, within } from "storybook/test";

import { orders, teams } from "../../../../.storybook/fixtures";
import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { withOrdersInReturn } from "../../../../.storybook/sessionScenario";
import { RETURN_ACCEPT_PATH } from "../../../features/orders/returnAccept";
import { userEvent } from "../../../lib/userEventStory";
import { ReturnsPage } from "../../returns";
import { OrderReturnAcceptPage, description } from "../index";

// WHAT EVERY ACCEPT-RETURN STORY FILE SHARES — the page's stories are split by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` is what the page leads with, this folder one
// file per part. Each file keeps its own `title` literal — Storybook reads it statically — and spreads the rest from here.
//
// Gudang Pusat (11) opens order #101, read in `return` — Toko Melati's return, and Gudang Pusat is its return warehouse.

export const WAREHOUSE = teams[0]!; // Gudang Pusat (11) — Toko Melati's return warehouse
export const CABANG = teams[3]!; // Gudang Cabang (14)
export const MELATI = teams[1]!; // Toko Melati (12)
export const ORDER = orders.find((o) => o.id === 101n)!; // 2 × KPH-M, 1 × KPP-L, 1 × TOP-01 — read in `return`

export const KAOS = 1n; // Kaos Polos Hitam — M × 2
export const PUTIH = 2n; // Kaos Polos Putih — L × 1
export const TOPI = 3n; // Topi Rajut × 1

export const A_01_1 = 41n;
export const A_01_2 = 42n;
export const B_02_1 = 43n;

export const AtAccept = routedPage(
  [
    { path: RETURN_ACCEPT_PATH, element: <OrderReturnAcceptPage /> },
    marker("/warehouse-orders/:orderId/detail", "at-order-page"),
  ],
  `/inventories/returns/${ORDER.id}/accept`,
);

// Receive a Return opens the page — Retur and the page under one router, so the navigation is real. Receive a Return is
// Retur's, not the warehouse order list's (returns-are-handled-by-retur-not-the-order-list). The order's page is the other
// way in (its stories: Pages/Warehouse Order/Detail/Actions). The pick page no longer opens it — it is a walk of products
// (the-pick-page-takes-any-number-of-orders).
export const AtReturns = routedPage(
  [
    { path: "/inventories/returns", element: <ReturnsPage /> },
    { path: RETURN_ACCEPT_PATH, element: <OrderReturnAcceptPage /> },
    marker("/warehouse-orders/:orderId/detail", "at-order-page"),
  ],
  "/inventories/returns",
);

/** Everything in a file's meta but its title. */
export const ACCEPT_META = {
  component: AtAccept,
  parameters: { signedIn: true, dataRouter: true, docs: { description: { component: description } } },
  beforeEach: [asTeam(WAREHOUSE.id), withOrdersInReturn(ORDER.id)],
};

export async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("return-accept-page", {}, { timeout: 4000 });
  return canvas;
}

export async function lineOf(canvasElement: HTMLElement, itemId: bigint) {
  const canvas = await loaded(canvasElement);
  return within(await canvas.findByTestId(`return-accept-line-${itemId}`, {}, { timeout: 4000 }));
}

// A controlled field drops characters at machine speed — type with a delay.
export async function typeInto(el: HTMLElement, value: string) {
  await userEvent.clear(el);
  if (value !== "") await userEvent.type(el, value, { delay: 40 });
}

// RackSelect renders inline (no portal), so its options are found inside the row.
export async function pickRack(canvasElement: HTMLElement, itemId: bigint, index: number, rackId: bigint) {
  const line = await lineOf(canvasElement, itemId);
  const field = within(line.getByTestId(`return-accept-rack-${itemId}-${index}`));

  await userEvent.click(field.getByTestId("rack-select"));
  const option = await field.findByTestId(`rack-select-option-${rackId}`);
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
  await waitFor(() => expect(field.getByTestId("rack-select")).not.toHaveTextContent(/select a rack/i));
}

export async function submitButton(canvasElement: HTMLElement) {
  const canvas = await loaded(canvasElement);
  return canvas.getByTestId("return-accept-submit");
}

// The confirm dialog SAYS THE COUNT (the-confirm-says-the-count) — open it and read its figures; it is portalled.
export async function confirmSummary(canvasElement: HTMLElement) {
  await userEvent.click(await submitButton(canvasElement));
  const summary = await screen.findByTestId("return-accept-confirm-summary");
  await waitFor(() => expect(summary).toBeVisible());
  return within(summary);
}

export async function dismissConfirm() {
  await userEvent.click(screen.getByTestId("confirm-dismiss"));
  await waitFor(() => expect(screen.queryByTestId("return-accept-confirm-summary")).toBeNull());
}

export async function accept(canvasElement: HTMLElement) {
  await userEvent.click(await submitButton(canvasElement));
  const confirm = await screen.findByTestId("confirm-action");
  await waitFor(() => expect(confirm).toBeVisible());
  await userEvent.click(confirm);
}
