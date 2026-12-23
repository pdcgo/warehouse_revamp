import { expect, screen, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { orders } from "../../../../.storybook/fixtures";
import { keepStatusMoves, withOrderStatus } from "../../../../.storybook/sessionScenario";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import { WarehouseOrderPickPage } from "../../warehouse-order-pick";
import { PickQueuePage } from "../index";

// WHAT THE PICK STATION'S STORIES SHARE (backlog #182 — ./PickStation.stories.tsx, ./StatusPopup.stories.tsx,
// ./BulkForce.stories.tsx, ./AcceptanceOrder.stories.tsx).
//
// Gudang Pusat (11) on /warehouse-orders. Order 101 (SP-2409-8841, Toko Melati) is read Dikemas here — the fixture
// written out in full: three lines (KPH-M ×2 from A-01-1 and A-01-2 · KPP-L ×1 unplaced · TOP-01 ×1 with no recorded
// rack), a note from each side, three tags. 103 and 104 are Dikemas with one line (KPH-M ×1, B-02-1); 102 and 110 wait
// for a confirm; 105 and 111 are Selesai dikemas; 106 and 108 handed over. The stub KEEPS every move these stories make
// (`keepStatusMoves`): a moved order reads in its new status — the list re-reads it, as live — and its history row joins
// its timeline, with the forced mark.
//
// Pindai untuk Kemas's *Ambil Pesanan* lands on the REAL pick page (the-pick-scan-lists-orders-for-the-pick-page), so a
// story may carry on there — its goods scanned, as the crew does.
//
// TO SCAN BY HAND in Storybook (type it into the field, then Enter — that is what the gun does): an order's resi
// (101 → its fixture resi, below), its marketplace ref (SP-2409-8841) or its id puts it in the list; on the pick page, a
// product by its code (KPH-M, KPP-L, TOP-01).

export const WAREHOUSE = 11n;
/** The full order, read Dikemas for these stories. */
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
  {
    path: "/warehouse-orders/pick",
    element: (
      <>
        <WarehouseOrderPickPage />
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

/** The meta's `beforeEach`: Gudang Pusat, 101 read Dikemas, the moves kept. */
export function setUp() {
  asTeam(WAREHOUSE)();
  withOrderStatus(FULL, OrderStatus.PROCESSED)();
  keepStatusMoves();
}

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

/**
 * What a handheld scanner does: types the whole code in ONE BURST, then presses Enter. `delay: null` — no timer between
 * keys: a timer per key waits behind the run's other story files on the test browser's one thread, which pushed a
 * story of scans past the 15 s story limit (#399, #402).
 */
export async function scan(input: HTMLElement, code: string) {
  await userEvent.type(input, `${code}{Enter}`, { delay: null });
}

/** Scans a label in the station and waits for its order in the list (the-pick-scan-lists-orders-for-the-pick-page). */
export async function scanIntoList(label: HTMLElement, code: string, id: bigint) {
  await scan(label, code);
  await waitFor(() => expect(screen.getByTestId(`pick-station-order-${id}`)).toBeInTheDocument(), { timeout: 5000 });
}

/** The station's list, top to bottom — the newest scan first. */
export const listedIds = () =>
  [...screen.getByTestId("pick-station-orders").querySelectorAll('[data-testid^="pick-station-order-"]')].map((row) =>
    row.getAttribute("data-testid")!.replace("pick-station-order-", ""),
  );

/**
 * Scans a code as a handheld scanner does on a page with no field — a burst of keys and Enter, nothing focused.
 * `delay: null` — no timer between keys: the page drops keys further apart than a scanner's (useScannerEvents'
 * SCAN_GAP_MS, 100 ms), and the default 0 ms timer per key can come that late while the test browser is busy (#402).
 */
export async function scanOnThePage(code: string) {
  (document.activeElement as HTMLElement | null)?.blur();
  await userEvent.keyboard(`${code}{Enter}`, { delay: null });
}
