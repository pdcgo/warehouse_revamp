import { useMemo } from "react";

import { Text } from "@chakra-ui/react";
import { RouterProvider, createMemoryRouter, useParams } from "react-router-dom";
import { expect, screen, waitFor, within } from "storybook/test";

import { fillIn } from "../../../components/inputs/fillInStory";
import { products, shops } from "../../../../.storybook/fixtures";
import { asTeam } from "../../../../.storybook/pageStory";
import { seedReturnMap } from "../../../../.storybook/returnConfigurationStub";
import { orderKeyScenario } from "../../../../.storybook/sessionScenario";
import { menuHearsOutside } from "../../../components/chrome/rowMenuStory";
import { todayWibDateInput } from "../../../lib/datetime";
import { userEvent } from "../../../lib/userEventStory";
import { OrderCreatePage } from "../index";

// WHAT EVERY ORDER-CREATE STORY FILE SHARES — the page's stories are split by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` holds Default and Mobile, this folder one
// file per part. Each file keeps its own `title` literal — Storybook reads it statically — and spreads the rest from here.
//
// The FIRST page storied, rather than another shared component — and the reason is that this screen
// is where stock leaves the building. Placing an order draws its goods out of the chosen warehouse in
// the same transaction that writes it, so the rules below are not form polish: they are what stops an
// order being taken for goods that are not there.
//
// ⚠ THIS STORY BUILDS ITS OWN ROUTER, via `parameters: { dataRouter: true }`.
//
// The page's unsaved-work guard is `useBlocker`, which needs a DATA router — the global
// `<MemoryRouter>` in .storybook/preview.tsx has no data-router context and the hook throws. Nesting
// one router inside another is refused by react-router, so the decorator stands down entirely and the
// routes below are the app's, cut down to the four this page can reach.

export const routes = [
  { path: "/order-create", element: <OrderCreatePage /> },
  // The three destinations, stubbed as markers. A story asserts it ARRIVED — pulling in the real
  // orders list would make this a test of that page's queries instead.
  { path: "/orders", element: <Text data-testid="at-orders">Orders</Text> },
  // Carries the id it was opened for, so a story can tell a promoted draft (902) from a new order (900).
  { path: "/orders/:orderId", element: <OrderDetailMarker /> },
  // Where a saved draft, and a deleted one, go: the drafts list (the-draft-opens-in-the-order-form).
  { path: "/order-drafts", element: <Text data-testid="at-drafts">Drafts</Text> },
];

function OrderDetailMarker() {
  const { orderId } = useParams();

  return (
    <Text data-testid="at-order-detail" data-order={orderId}>
      Order detail
    </Text>
  );
}

// ⚠ MEMOISED. Storybook calls `render` on every re-render, so building the router inline would hand
// the page a fresh one each time — and with it a fresh history, resetting the navigation this file
// exists to assert on.
function RoutedOrderCreate() {
  const router = useMemo(() => createMemoryRouter(routes, { initialEntries: ["/order-create"] }), []);

  return <RouterProvider router={router} />;
}

// The form opened FROM A DRAFT — `?draft=201`: three scraped lines, two of them mapped to products 71 and 72, one not.
export function RoutedFromDraft() {
  const router = useMemo(() => createMemoryRouter(routes, { initialEntries: ["/order-create?draft=201"] }), []);

  return <RouterProvider router={router} />;
}

// Draft 202 — MEL-9002 in Melati Store, every line mapped, its date and sell price stored. Its two products are Gudang
// Pusat's, so Toko Melati needs their return maps before Create (a-borrowed-line-needs-its-map-at-create): seeded as
// standing pairs to its own Beras (74), as an earlier order would have left them.
export function RoutedFromDraft202() {
  const router = useMemo(() => createMemoryRouter(routes, { initialEntries: ["/order-create?draft=202"] }), []);

  return <RouterProvider router={router} />;
}

export function asMelatiWithMaps() {
  asTeam(12n)();
  seedReturnMap(12n, 71n, 74n);
  seedReturnMap(12n, 72n, 74n);
}

/** Everything in a file's meta but its title. */
export const ORDER_CREATE_META = {
  component: OrderCreatePage,
  parameters: {
    // `useTeam()` throws outside a TeamProvider, and this page reads the current team on every path.
    signedIn: true,
    // See the note above — the page cannot mount under the shared MemoryRouter.
    dataRouter: true,
    layout: "fullscreen",
  },
  render: () => <RoutedOrderCreate />,
};

// Two products, a name and a shop — the smallest order this form will accept. Reused by the rules
// that need a placeable order rather than an empty form.
export async function pickProduct(canvasElement: HTMLElement, productId: bigint) {
  const canvas = within(canvasElement);

  await userEvent.click(canvas.getByTestId("order-create-add-line"));

  const option = await screen.findByTestId(`product-picker-option-${productId}`);
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);

  await userEvent.click(await screen.findByTestId("product-picker-confirm"));
}

// THE COURIER — required to place (no-order-without-a-courier, the-courier-required-look-is-accepted): Create is held
// until one is picked. JNE, off the shared channel catalogue.
export async function pickCourier(canvasElement: HTMLElement, code = "jne") {
  const canvas = within(canvasElement);

  await userEvent.click(within(canvas.getByTestId("shipment-channel-select")).getByRole("combobox"));
  const option = await screen.findByTestId(`shipment-channel-option-${code}`);
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
}

// A DRAFT'S LINES ARE MAPPED HERE (a-draft-stores-no-mapping): the form seeds none, so the person picks our product —
// Toko Melati's own Beras (74), which Gudang Pusat holds.
export async function mapDraftLines(canvasElement: HTMLElement) {
  await pickProduct(canvasElement, 74n);
  await waitFor(() => expect(within(canvasElement).getByTestId("order-line-0")).toBeInTheDocument());
}

// THE MARKETPLACE'S ORDER DATE — required to place (platform-created-at-is-required-at-finalize). Picked off the
// calendar the way a person picks it: the trigger opens it, today's cell sets the day (at 00:00), Escape closes it.
// ⚠ ONCE THE CALENDAR HAS OPENED, AND UNTIL IT HAS HANDED THE FOCUS BACK (#411). zag moves the focus onto a day a frame
// after the calendar opens, arms its Escape a frame or two later, and hands the focus back to the button a frame after
// Escape shuts it. On a loaded PC those frames came after the story had moved on, and the sell price typed next lost
// its keys — to the button, or to the still-open calendar's day — so Create stayed off (*Not filled in: sell price*);
// or the focus left the duplicate-ref dialog Create had just opened, and the dialog shut.
export async function pickOrderDate(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await userEvent.click(canvas.getByTestId("order-create-order-date"));

  const content = await screen.findByTestId("order-create-order-date-content");
  await calendarOpened(content);

  const today = content.querySelector<HTMLElement>(`[data-part="table-cell-trigger"][data-value="${todayWibDateInput()}"]`);
  await userEvent.click(today!);
  await closeCalendar(content);
}

/**
 * THE CALENDAR HAS OPENED — `content` shows, and the frames its open queued have run: zag moves the focus onto a day in
 * the frame after the click (`focusActiveCell`) and arms its Esc a frame and a task later; `menuHearsOutside` waits
 * those frames, in order. ⚠ FRAMES, NOT THE FOCUS. A wait for a day to hold the focus (`layerHears`) ran out once
 * in #411's load loop (AcceptanceOrder *18*, 1 run of 11 on a PC short of memory) and no probe made it again — late
 * frames, late timers and React's late renders all left it green. Nothing after the open needs the focus inside: a
 * day click focuses its day, a typed time clicks its field, and the open calendar hears Esc from the document
 * wherever the focus is.
 */
export async function calendarOpened(content: HTMLElement): Promise<void> {
  await waitFor(() => expect(content).toBeVisible(), { timeout: 5000 });
  await menuHearsOutside();
}

/**
 * Esc on the open calendar `content` once it hears it, then until the frame in which zag hands the focus back to its
 * button has run, and the calendar has shut. A late hand-back took the focus out of the next field (the sell price
 * lost its keys, Create stayed off) or out of the duplicate-ref dialog Create had opened (it shut) (#411). The Esc
 * queues the hand-back as it is heard, so its frames are what is waited for — not the focus itself (`escapeList`),
 * for `calendarOpened`'s reason.
 */
export async function closeCalendar(content: HTMLElement): Promise<void> {
  await menuHearsOutside();
  await userEvent.keyboard("{Escape}");
  await menuHearsOutside();
  await waitFor(() => expect(content).not.toBeVisible(), { timeout: 3000 });
}

// THE SELL PRICE — what the buyer paid on the storefront, required to place (platform-total-is-required-at-finalize).
// Comfortably over what one Kopi costs us (18.500 + the 2.000 fee), so no margin warning stands between Create and
// the order.
export async function fillSellPrice(canvasElement: HTMLElement, amount = "50000") {
  const canvas = within(canvasElement);

  await fillIn(canvas.getByTestId("order-marketplace-total"), amount);
}

// THE MARKETPLACE REF — required to place (an-order-ref-is-required-by-the-rpc). PASTED, as a ref usually arrives: one
// change to the box rather than a re-render of the whole form per keystroke.
export async function fillOrderRef(canvasElement: HTMLElement, ref = "260101AAAA0001") {
  const canvas = within(canvasElement);

  await userEvent.click(canvas.getByTestId("order-external-ref-id"));
  await userEvent.paste(ref);
}

// Sets the quantity of the line at `index`, the way a person types it.
export async function typeQuantity(canvasElement: HTMLElement, index: number, quantity: string) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(canvas.getByTestId(`order-line-qty-${index}`)).toBeInTheDocument());

  const qty = canvas.getByTestId(`order-line-qty-${index}`);
  await userEvent.clear(qty);
  await userEvent.type(qty, quantity, { delay: 40 });
}

// Every field Create needs, the ref last — the smallest order this form will place.
export async function fillPlaceableOrder(canvasElement: HTMLElement, ref: string) {
  const canvas = within(canvasElement);

  await fillIn(canvas.getByTestId("order-create-customer-name"), "Bu Ani");

  await userEvent.click(canvas.getByTestId("shop-select"));
  const shop = await canvas.findByTestId(`shop-select-option-${shops[0]!.id}`);
  await waitFor(() => expect(shop).toBeVisible());
  await userEvent.click(shop);
  await pickCourier(canvasElement);

  await pickProduct(canvasElement, products[0]!.id);
  await pickOrderDate(canvasElement);
  await fillSellPrice(canvasElement);
  await fillOrderRef(canvasElement, ref);

  const create = canvas.getByTestId("order-create-save");
  await waitFor(() => expect(create).toBeEnabled());

  return create;
}

/**
 * Presses `button` — Create, or a warning's Create Anyway — and gets the order on its way past its own checks: if they
 * ask anything (a thin margin, a label that disagrees), it is a warning with a way through, passed here, because the
 * stories that call this are about something else.
 *
 * ⚠ WAITED ON THE PAGE, NEVER ON A CLOCK (#438): whichever comes — the request reaching the server (the stub records
 * its key in `orderKeyScenario.sent`) or the checks asking. A probe for the dialog with an 800 ms timeout sat in every
 * caller, since the checks rarely ask here; a request that never leaves is red, as it should be.
 */
export async function submitPastTheChecks(button: HTMLElement) {
  const checks = await submit(button);
  if (checks) await userEvent.click(within(checks).getByTestId("order-checks-place"));
}

/**
 * As `submitPastTheChecks`, for a story whose decision says the checks have nothing to ask about it: the request goes
 * with no checks dialog on the way, and a dialog is red.
 */
export async function submitWithNoChecks(button: HTMLElement) {
  await expect(await submit(button)).toBeNull();
}

/** Presses `button`, then waits for the request or the checks dialog, whichever comes — and returns the dialog, if. */
async function submit(button: HTMLElement): Promise<HTMLElement | null> {
  const asked = () => screen.queryByTestId("order-checks-dialog");
  const sentBefore = orderKeyScenario.sent.length;

  await userEvent.click(button);
  await waitFor(() => {
    if (orderKeyScenario.sent.length === sentBefore && asked() === null) {
      throw new Error("Create sent no order, and the order's checks did not ask either");
    }
  });

  return asked();
}
