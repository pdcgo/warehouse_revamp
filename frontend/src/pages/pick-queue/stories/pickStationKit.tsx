import { expect, screen, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { orders } from "../../../../.storybook/fixtures";
import { keepStatusMoves, withOrderStatus } from "../../../../.storybook/sessionScenario";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import i18n from "../../../i18n/config";
import { layerHears } from "../../../components/chrome/layerStory";
import { fillIn } from "../../../components/inputs/fillInStory";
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
// Pindai untuk Kemas's *Ambil Pesanan* opens the REAL pick over the list (the-pick-scan-lists-orders-for-the-pick-page), so
// a story may carry on there — its goods scanned, as the crew does.
//
// TO TRY IT BY HAND in Storybook, with no scanner: *Input Manual* in the station — an order's resi (101 → its fixture resi,
// below), its marketplace ref (SP-2409-8841) or its id, one a line.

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
  marker("/warehouse-orders/:orderId/detail", "at-order-page"),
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

/** Opens the station from the header (a labelled button on a desktop, the pinned icon on a phone); its dialog, listening. */
export async function openStation(canvasElement: HTMLElement) {
  const door = await within(canvasElement).findByTestId("warehouse-orders-pick-station", {}, { timeout: 5000 });
  await userEvent.click(door);

  const dialog = await screen.findByTestId("pick-station");
  await layerHears(dialog);

  return dialog;
}

/** What a row of a scan dialog's list answers (scanRows). */
export type Outcome = "valid" | "invalid" | "notFound";

/** A scan dialog — by the prefix of its test ids. */
export type ScanList = "pick-station" | "handover";

/** A code's row, once it has its answer. It is on screen only while the picked tab holds it. */
export async function answered(code: string, outcome: Outcome = "valid", list: ScanList = "pick-station") {
  const row = await screen.findByTestId(`${list}-row-${code}`, {}, { timeout: 5000 });
  await waitFor(() => expect(row).toHaveAttribute("data-valid", outcome), { timeout: 5000 });

  return row;
}

/** Scans a label with no field, as the crew does, and waits for its answer on the list. Returns its row. */
export async function scanIntoList(code: string, outcome: Outcome = "valid", list: ScanList = "pick-station") {
  await scanOnThePage(code);
  return answered(code, outcome, list);
}

/** The rows on screen, top to bottom — the newest scan first. */
export const listedCodes = (list: ScanList = "pick-station") =>
  screen.queryAllByTestId(new RegExp(`^${list}-row-`)).map((row) => row.dataset.testid!.replace(`${list}-row-`, ""));

/** The four cards over the list: total, valid, not valid, not found. */
export const summaryOf = (list: ScanList = "pick-station") =>
  ["total", "valid", "invalid", "notFound"].map((part) => Number(screen.getByTestId(`${list}-summary-${part}-value`).textContent?.trim()));

/** Picks a tab of the list. */
export async function pickListTab(tab: "all" | Outcome, list: ScanList = "pick-station") {
  await userEvent.click(screen.getByTestId(`${list}-tab-${tab}`));
}

/** INPUT MANUAL — opens it from its button; its text field, focused. */
export async function openManual(list: ScanList = "pick-station") {
  await userEvent.click(screen.getByTestId(`${list}-manual`));
  const manual = await screen.findByTestId(`${list}-manual-dialog`);
  await layerHears(manual);

  return screen.getByTestId(`${list}-manual-dialog-text`);
}

/** Types lines into Input Manual, all at once, and adds them; it closes by itself. */
export async function typeIntoList(lines: string[], list: ScanList = "pick-station") {
  await fillIn(await openManual(list), lines.join("\n"));
  await userEvent.click(screen.getByTestId(`${list}-manual-dialog-add`));
  await waitFor(() => expect(screen.queryByTestId(`${list}-manual-dialog`)).toBeNull(), { timeout: 5000 });
}

/**
 * Scans a code as a handheld scanner does on a page with no field — a burst of keys and Enter, nothing focused.
 * `delay: null` — no timer between keys: the page drops keys further apart than a scanner's (useScannerEvents'
 * SCAN_GAP_MS, 100 ms), and the default 0 ms timer per key can come that late while the test browser is busy (#402).
 */
export async function scanOnThePage(code: string) {
  (document.activeElement as HTMLElement | null)?.blur();
  await userEvent.keyboard(`${code}{Enter}`, { delay: null });
}
