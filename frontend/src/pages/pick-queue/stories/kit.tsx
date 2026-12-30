import { screen, waitFor, within, expect } from "storybook/test";

import { asTeam, marker, markerWithSearch, routedPage } from "../../../../.storybook/pageStory";
import { orders, teams } from "../../../../.storybook/fixtures";
import { keepStatusMoves, withOrderStatus } from "../../../../.storybook/sessionScenario";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { deadlineUrgency, hoursFromNow, orderDeadline } from "../../../features/orders/deadline";
import { userEvent } from "../../../lib/userEventStory";
import { OrderReturnAcceptPage } from "../../order-return-accept";
import { PrintReceiptsPage } from "../../print-receipts/index";
import { WarehouseOrderDetailPage } from "../../warehouse-order-detail";
import { WarehouseOrderPickPage } from "../../warehouse-order-pick";
import { PickQueuePage } from "../index";
import { layerHears } from "../../../components/chrome/layerStory";
import { openRowMenu } from "../../../components/chrome/rowMenuStory";

// WHAT EVERY STORY FILE OF THE WAREHOUSE'S ORDER LIST SHARES — the list's stories are split by the part of the screen
// they are about (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` is what the list leads with,
// this folder one file per part, every dialog its own. Each file keeps its own `title` literal — Storybook reads it
// statically — and spreads the rest from here. Tags and ReprintLabel keep their own routes and helpers.

export const WAREHOUSE = teams[0]!; // Gudang Pusat (11)
export const SELLER = teams[1]!; // Toko Melati (12)

export const HERE = orders.filter((o) => o.warehouseId === WAREHOUSE.id);
export const NEW_HERE = HERE.filter((o) => o.status === OrderStatus.PENDING);
export const OVERDUE = NEW_HERE.find((o) => {
  const deadline = orderDeadline(o);
  return deadline !== undefined && deadlineUrgency(hoursFromNow(deadline)) === "overdue";
});
export const WITH_REF = NEW_HERE.find((o) => (o.orderExternalRefId ?? "") !== "")!;
export const PACKED_HERE = HERE.find((o) => o.status === OrderStatus.PACKED)!;
export const PROCESSED_HERE = HERE.find((o) => o.status === OrderStatus.PROCESSED)!;
export const resiOf = (o: { receiptCode: string }) => o.receiptCode;
export const REF = WITH_REF.orderExternalRefId ?? "";

const Routed = routedPage(
  [
    { path: "/warehouse-orders", element: <PickQueuePage /> },
    // Cetak Resi and a row's Print Label open the print page (Pages/Warehouse Order/Print Labels) — mounted for real,
    // so a story shows the way in lands.
    { path: "/warehouse-orders/print", element: <PrintReceiptsPage /> },
    // A row's #id and its ⋯ open the order's page. The pick opens as a dialog over the list — its page's markers show that
    // nothing lands there (the-pick-page-takes-any-number-of-orders).
    marker("/warehouse-orders/:orderId/detail", "at-order-page"),
    markerWithSearch("/warehouse-orders/pick", "at-pick-page"),
    marker("/warehouse-orders/:orderId", "at-pick-order"),
    // The accept page (the-return-accept-page-is-accepted) is Retur's — its own stories are Pages/Warehouse/OrderReturnAccept.
    marker("/inventories/returns/:orderId/accept", "at-return-accept"),
  ],
  "/warehouse-orders",
);

/**
 * THE LIST AS THE APP HAS IT — Default and Mobile (the-list-story-is-live): every page the list opens mounted for real,
 * at the router's own addresses, and the stub KEEPS every move (`keepStatusMoves`), so a confirm, a pick page's
 * *Selesai dikemas* or a Paksa lands the order in its tab and its count, as it does live. The part files keep `Routed`'s
 * markers: their assertions are where a click LANDS and that a move was SENT.
 */
const LiveRouted = routedPage(
  [
    { path: "/warehouse-orders", element: <PickQueuePage /> },
    { path: "/warehouse-orders/pick", element: <WarehouseOrderPickPage /> },
    { path: "/warehouse-orders/print", element: <PrintReceiptsPage /> },
    { path: "/warehouse-orders/:orderId", element: <WarehouseOrderPickPage /> },
    { path: "/warehouse-orders/:orderId/detail", element: <WarehouseOrderDetailPage /> },
    { path: "/inventories/returns/:orderId/accept", element: <OrderReturnAcceptPage /> },
  ],
  "/warehouse-orders",
);

/** A live story's own part — spread on the story, over LIST_META (the-list-story-is-live). */
export const LIVE = {
  // 105 is read Pengemasan, so every step of the list has an order in it.
  beforeEach: () => {
    keepStatusMoves();
    withOrderStatus(105n, OrderStatus.PICKED)();
  },
  render: () => <LiveRouted />,
};

/** Everything in a file's meta but its title. */
export const LIST_META = {
  component: PickQueuePage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen" },
  beforeEach: asTeam(WAREHOUSE.id),
  render: () => <Routed />,
};

/**
 * WHERE THE FILTER CONTROLS ARE — behind the Filter button on both shells: on a phone every control but the search in a
 * bottom sheet, on a desktop all but the search and the date in a popover (the-warehouse-filters-fold-behind-one-button).
 * Both carry the same test ids, so this opens whichever the canvas has.
 */
export async function filterControls(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const open = canvas.queryByTestId("warehouse-orders-filters-open");

  if (!open) return canvas;

  await userEvent.click(open);
  const sheet = await screen.findByTestId("warehouse-orders-filters-sheet");
  await waitFor(() => expect(sheet).toBeVisible());

  return within(sheet);
}

/** The row's own element — a table row on a desktop canvas, a block on a phone (the runner is one). */
export async function rowOf(canvasElement: HTMLElement, id: bigint) {
  const canvas = within(canvasElement);
  return waitFor(() => canvas.queryByTestId(`pick-queue-row-${id}`) ?? canvas.getByTestId(`pick-queue-block-${id}`));
}

/** No row of this order on screen — neither a table row nor a phone block. */
export async function noRowOf(canvasElement: HTMLElement, id: bigint) {
  const canvas = within(canvasElement);
  await waitFor(() =>
    expect(canvas.queryByTestId(`pick-queue-row-${id}`) ?? canvas.queryByTestId(`pick-queue-block-${id}`)).toBeNull(),
  );
}

/**
 * A ROW'S MENU (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click) — the ⋯ at the desktop row's end; a
 * right-click opens nothing of ours, and a phone's card has no menu. Returns the open menu.
 */
export async function openMenuOf(canvasElement: HTMLElement, id: bigint): Promise<HTMLElement> {
  return (await openRowMenu(await rowOf(canvasElement, id), `pick-queue-row-menu-${id}`)).menu;
}

/**
 * Picks `itemTestId` from the row's menu (opened here) and returns `shownTestId` once the pick has opened it — the item's
 * dialog, or a control in it (#327, #348). Under a full run's load the pick can come to nothing: the item's click never
 * reaches the menu, which stays open with no dialog (a Chakra `Menu.Item` click swallowed), or the menu has closed under
 * it. So each round looks for what the pick opens FIRST — a pick that landed is never picked again, and a dialog of any
 * other kind ends the rounds — then clicks the item again while the menu is still open (a landed pick always closes it),
 * and opens the menu again only once it has closed AND a slow dialog has had its time. A pick that opens something
 * else, or nothing, still fails here, on the same find.
 */
export async function pickUntilShown(
  canvasElement: HTMLElement,
  id: bigint,
  itemTestId: string,
  shownTestId: string,
): Promise<HTMLElement> {
  const menuTestId = `pick-queue-row-menu-${id}`;
  const shown = () => screen.queryByTestId(shownTestId);
  // A dialog the pick did not open.
  const otherDialog = () => [...screen.queryAllByRole("alertdialog"), ...screen.queryAllByRole("dialog")].length > 0;
  const showsWithin = (timeout: number) => waitFor(() => expect(shown()).not.toBeNull(), { timeout }).catch(() => undefined);
  const until = Date.now() + 9000;

  for (let round = 0; !shown() && !otherDialog() && Date.now() < until; round += 1) {
    let item = screen.queryByTestId(itemTestId);
    if (!item?.checkVisibility()) {
      if (round > 0) {
        // The menu closed: the last pick may have landed with a slow dialog — give it its time before opening again.
        await showsWithin(3000);
        if (shown() || otherDialog()) break;
      }
      await waitFor(() => expect(screen.queryByTestId(menuTestId)).toBeNull(), { timeout: 3000 });
      await openMenuOf(canvasElement, id);
      item = await screen.findByTestId(itemTestId);
    }

    await waitFor(() => expect(item).toBeVisible());
    await userEvent.click(item);
    await showsWithin(2000);
  }

  return screen.findByTestId(shownTestId, {}, { timeout: 1000 });
}

/**
 * A HEADER ACTION — its labelled button on a desktop, its icon on a phone, or, past two of them, a line of the ⋯ menu
 * (a-phone-header-action-is-an-icon). The menu's lines are portalled, so the header's own is looked for in the canvas.
 */
export async function headerAction(canvasElement: HTMLElement, testId: string) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("warehouse-orders-header", {}, { timeout: 4000 });

  const inline = canvas.queryByTestId(testId);
  if (inline) {
    await userEvent.click(inline);
    return;
  }

  await userEvent.click(canvas.getByTestId("warehouse-orders-actions"));
  const item = await screen.findByTestId(testId);
  await waitFor(() => expect(item).toBeVisible());
  await userEvent.click(item);
}

/** Opens Pindai untuk Diserahkan from the header; what is in it, once it hears the scanner. */
export async function openHandover(canvasElement: HTMLElement, drawn: bigint = NEW_HERE[0]!.id) {
  await rowOf(canvasElement, drawn);
  await headerAction(canvasElement, "warehouse-orders-handover");
  const dialog = await screen.findByTestId("handover-dialog");
  await layerHears(dialog);

  return within(dialog);
}

/** Opens Pindai untuk Kemas from the header; what is in it, once it hears the scanner. */
export async function openPackScan(canvasElement: HTMLElement) {
  await headerAction(canvasElement, "warehouse-orders-pack-scan");
  const dialog = await screen.findByTestId("pack-scan-dialog");
  await layerHears(dialog);

  return within(dialog);
}

export async function tick(canvasElement: HTMLElement, id: bigint) {
  const canvas = within(canvasElement);
  await rowOf(canvasElement, id);
  await userEvent.click(within(canvas.getByTestId(`pick-queue-select-${id}`)).getByRole("checkbox", { hidden: true }));
}

/**
 * What a handheld scanner does: types the whole code in ONE BURST, then presses Enter. `delay: null` — no timer between
 * keys: a timer per key waits behind the run's other story files on the test browser's one thread, which pushed a
 * story of scans past the 15 s story limit (#399, #402).
 */
export async function scan(input: HTMLElement, code: string) {
  await userEvent.type(input, `${code}{Enter}`, { delay: null });
}
