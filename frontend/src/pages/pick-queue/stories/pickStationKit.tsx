import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { orders } from "../../../../.storybook/fixtures";
import { keepStatusMoves, withOrderStatus } from "../../../../.storybook/sessionScenario";
import { openRowSheet, pickRowMenuItem } from "../../../components/chrome/rowMenuStory";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import i18n from "../../../i18n/config";
import { PickQueuePage } from "../index";
import { pickSessionKey, writePickSession, type StationPick } from "../pickSession";

// WHAT THE PICK STATION'S STORIES SHARE (backlog #182 — ./PickStation.stories.tsx, ./StatusPopup.stories.tsx,
// ./BulkForce.stories.tsx).
//
// Gudang Pusat (11) on /warehouse-orders. Order 101 (SP-2409-8841, Toko Melati) is read Dikonfirmasi here — the fixture
// written out in full: three lines (KPH-M ×2 from A-01-1 and A-01-2 · KPP-L ×1 unplaced · TOP-01 ×1 with no recorded
// rack), a note from each side, three tags. 103 and 104 are Dikonfirmasi with one line (KPH-M ×1, B-02-1); 102 and 110
// wait for a confirm; 105 and 111 are Dikemas; 106 and 108 handed over. The stub KEEPS every move these stories make
// (`keepStatusMoves`): a moved order reads in its new status — the list re-reads it, as live — and its history row joins
// its timeline, with the forced mark.
//
// TO SCAN BY HAND in Storybook (type it into the field, then Enter — that is what the gun does): an order's resi
// (101 → its fixture resi, below), its marketplace ref (SP-2409-8841) or its id puts it on the table; a product by its
// code (KPH-M, KPP-L, TOP-01) goes into the same field (the-pick-station-packs-a-table-of-orders). 101 wants KPH-M ×2,
// KPP-L ×1 and TOP-01 ×1 (products 301, 302, 303); 103 (SP-2409-8852) and 104 want KPH-M ×1 each.

export const WAREHOUSE = 11n;
/** The full order, read Dikonfirmasi for these stories. */
export const FULL = 101n;
export const FULL_REF = "SP-2409-8841";

/** The order's tracking number — one of the label's barcodes (a-label-scan-reads-the-ref-or-the-receipt). */
export const resiOf = (id: bigint) => orders.find((o) => o.id === id)!.receiptCode;

/** The language the story is in — a play reads the copy through it, so a screenshot run in Indonesian plays too. */
export const tr = (key: string, opts?: Record<string, unknown>) => i18n.t(key, opts);

const routes = [
  {
    path: "/warehouse-orders",
    element: (
      <>
        <PickQueuePage />
        <LocationProbe hidden />
      </>
    ),
  },
  marker("/warehouse-orders/:orderId", "at-pick-order"),
];

/** The list as it opens (Perlu konfirmasi). */
export const AtList = routedPage(routes, "/warehouse-orders");
/** Semua — every order of the building on one page, so a row's popup is there whatever its step. */
export const AtAll = routedPage(routes, "/warehouse-orders?step=all");

/** The meta's `beforeEach`: Gudang Pusat, 101 read Dikonfirmasi, the moves kept, and this tab's station session empty. */
export function setUp() {
  asTeam(WAREHOUSE)();
  withOrderStatus(FULL, OrderStatus.PROCESSED)();
  keepStatusMoves();
  sessionStorage.removeItem(pickSessionKey(WAREHOUSE));
}

/** A `beforeEach`: these orders were packed earlier in this tab's session (what a reload finds in sessionStorage). */
export function withPickSession(session: StationPick[]) {
  return () => writePickSession(WAREHOUSE, session);
}

const minutesAgo = (m: number) => BigInt(Math.floor(Date.now() / 1000) - m * 60);

/** Two orders packed earlier this session (both Dikemas in the fixtures) — the second one forced. */
export const EARLIER: StationPick[] = [
  { id: 105n, ref: "TK-88120388", shopId: 22n, channelId: 91n, atUnix: minutesAgo(2), forced: false },
  { id: 111n, ref: "#111", shopId: 24n, channelId: 91n, atUnix: minutesAgo(4), forced: true },
];

/** The row's own element — a table row on a desktop canvas, a block on a phone. */
export async function rowOf(canvasElement: HTMLElement, id: bigint) {
  const canvas = within(canvasElement);
  return waitFor(() => canvas.queryByTestId(`pick-queue-row-${id}`) ?? canvas.getByTestId(`pick-queue-block-${id}`), {
    timeout: 5000,
  });
}

/** Ticks a row for the bar's bulk actions. */
export async function tick(canvasElement: HTMLElement, id: bigint) {
  await rowOf(canvasElement, id);
  await userEvent.click(within(within(canvasElement).getByTestId(`pick-queue-select-${id}`)).getByRole("checkbox", { hidden: true }));
}

/** Opens the station from the header (a labelled button on a desktop, the pinned icon on a phone); its label field. */
export async function openStation(canvasElement: HTMLElement) {
  const door = await within(canvasElement).findByTestId("warehouse-orders-pick-station", {}, { timeout: 5000 });
  await userEvent.click(door);

  const input = await screen.findByTestId("pick-station-label");
  await waitFor(() => expect(input).toBeVisible());
  await waitFor(() => expect(input).toHaveFocus());

  return input;
}

/** What a handheld scanner does: types the whole code, then presses Enter. */
export async function scan(input: HTMLElement, code: string) {
  await userEvent.type(input, `${code}{Enter}`, { delay: 10 });
}

/** An order's product lines on the station's table — `pick-station-line-<order>-<product>`. */
export const linesOf = (orderId: bigint) => screen.queryAllByTestId(new RegExp(`^pick-station-line-${orderId}-\\d+$`));

/** One product's line of an order on the table. */
export const lineOf = (orderId: bigint, productId: bigint) => screen.getByTestId(`pick-station-line-${orderId}-${productId}`);

/**
 * Scans a label in the station and waits for its order ON THE TABLE, its products drawn
 * (the-pick-station-packs-a-table-of-orders). Products are scanned into the same field.
 */
export async function scanOntoTable(label: HTMLElement, code: string, id: bigint) {
  await scan(label, code);
  await waitFor(() => expect(screen.getByTestId(`pick-station-order-${id}`)).toHaveAttribute("data-order-id", id.toString()), {
    timeout: 5000,
  });
  await waitFor(() => expect(linesOf(id).length).toBeGreaterThan(0), { timeout: 5000 });
}

/** Opens an order's ⋯ on the table (a dropdown on a desktop, a sheet on a phone) and picks one of its items. */
export async function orderAction(orderId: bigint, itemTestId: string) {
  const menu = await openRowSheet(screen.getByTestId(`pick-station-actions-${orderId}`), `pick-station-menu-${orderId}`);
  await pickRowMenuItem(menu, itemTestId);
}

/** 101's items, each as often as ordered — every line exact. */
export const FULL_SCANS = ["KPH-M", "KPH-M", "KPP-L", "TOP-01"];
