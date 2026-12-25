import { expect, screen, waitFor, within } from "storybook/test";

import { orders, teams } from "../../../../.storybook/fixtures";
import { marker, routedPage } from "../../../../.storybook/pageStory";
import { RETURN_ACCEPT_PATH } from "../../../features/orders/returnAccept";
import { aWaitingReturn } from "../../../features/orders/returnStory";
import { acceptControl, place, typeCount } from "../../../features/receiving/storyReceiving";
import { userEvent } from "../../../lib/userEventStory";
import { ReturnsPage } from "../../returns";
import { OrderReturnAcceptPage, description } from "../index";

// WHAT EVERY ACCEPT-RETURN STORY FILE SHARES — the page's stories are split by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` is what the page leads with, this folder one
// file per part. Each file keeps its own `title` literal — Storybook reads it statically — and spreads the rest from here.
//
// Gudang Pusat (11) opens order #101, read in `return` since 2 Dec — Toko Melati's return, and Gudang Pusat is its return
// warehouse.

// WHAT A PERSON DOES ON THE BOX — typing a count, picking a rack, a problem's note, the charge, Terima — is every accept
// page's, which draw the same body.
export * from "../../../features/receiving/storyReceiving";

export const WAREHOUSE = teams[0]!; // Gudang Pusat (11) — Toko Melati's return warehouse
export const CABANG = teams[3]!; // Gudang Cabang (14)
export const MELATI = teams[1]!; // Toko Melati (12)
export const ORDER = orders.find((o) => o.id === 101n)!; // 2 × KPH-M, 1 × KPP-L, 1 × TOP-01 — read in `return`

// The lines on the page, by their PRODUCT…
export const KAOS = 301n; // Kaos Polos Hitam — M × 2
export const PUTIH = 302n; // Kaos Polos Putih — L × 1
export const TOPI = 303n; // Topi Rajut × 1
// …and in the request, by the order's own line.
export const KAOS_LINE = 1n;
export const PUTIH_LINE = 2n;
export const TOPI_LINE = 3n;

const RETURN_PAGE = marker("/inventories/returns/:orderId", "at-return-page");

export const AtAccept = routedPage(
  [{ path: RETURN_ACCEPT_PATH, element: <OrderReturnAcceptPage /> }, RETURN_PAGE],
  `/inventories/returns/${ORDER.id}/accept`,
);

// Receive a Return opens the page — Retur and the page under one router, so the navigation is real. Receive a Return is
// Retur's, not the warehouse order list's (returns-are-handled-by-retur-not-the-order-list). The return's own page is the
// other way in (its stories: Returns/Detail/Accept).
export const AtReturns = routedPage(
  [
    { path: "/inventories/returns", element: <ReturnsPage /> },
    { path: RETURN_ACCEPT_PATH, element: <OrderReturnAcceptPage /> },
    RETURN_PAGE,
  ],
  "/inventories/returns",
);

/** Everything in a file's meta but its title. */
export const ACCEPT_META = {
  component: AtAccept,
  parameters: { signedIn: true, dataRouter: true, docs: { description: { component: description } } },
  beforeEach: aWaitingReturn,
};

export async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("return-accept-page", {}, { timeout: 4000 });
  return canvas;
}

/** So many of a line are not in the parcel — Kurang typed; Diterima follows. */
export async function missing(canvasElement: HTMLElement, productId: bigint, short: string) {
  await typeCount(await within(canvasElement).findByTestId(`accept-missing-input-${productId}`), short);
}

/** So many of a line are broken — a return opens whole, so Rusak is open from the start. */
export async function broken(canvasElement: HTMLElement, productId: bigint, count: string) {
  await typeCount(await within(canvasElement).findByTestId(`accept-broken-${productId}`), count);
}

/** Every line's good units onto a rack of their own: the Kaos on A-01-1, the Putih on A-01-2, the Topi on B-02-1. */
export async function placeAll(canvasElement: HTMLElement) {
  await place(canvasElement, KAOS, 0, 41n);
  await place(canvasElement, PUTIH, 0, 42n);
  await place(canvasElement, TOPI, 0, 43n);
}

// The confirm dialog SAYS THE COUNT (the-confirm-says-the-count) — open it and read its figures; it is portalled.
export async function openConfirm(canvasElement: HTMLElement) {
  await userEvent.click(acceptControl(canvasElement));
  const summary = await screen.findByTestId("accept-confirm-summary");
  await waitFor(() => expect(summary).toBeVisible());
  return within(await screen.findByRole("alertdialog"));
}

export async function dismissConfirm() {
  await userEvent.click(screen.getByTestId("confirm-dismiss"));
  await waitFor(() => expect(screen.queryByTestId("accept-confirm-summary")).toBeNull());
}
