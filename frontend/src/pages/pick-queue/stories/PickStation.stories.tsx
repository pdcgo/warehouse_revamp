import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asAdminTeam, labelScanScenario, statusChangeScenario, withSharedLabel } from "../../../../.storybook/sessionScenario";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { PickQueuePage } from "../index";
import { readPickSession } from "../pickSession";
import {
  AtList,
  EARLIER,
  FULL,
  FULL_REF,
  FULL_SCANS,
  WAREHOUSE,
  lineOf,
  linesOf,
  openStation,
  orderAction,
  resiOf,
  rowOf,
  scan,
  scanOntoTable,
  setUp,
  tr,
  withPickSession,
} from "./pickStationKit";

// PINDAI UNTUK KEMAS — THE PICK STATION (backlog #182: the-pick-station-design-is-accepted, the-pick-station-prototype-is-
// accepted; a table of orders since the-pick-station-packs-a-table-of-orders). The list's *Pindai Label* is *Pindai untuk
// Kemas* for a writer: a dialog (full screen on a phone) — labels put their orders ON THE TABLE, products scanned into the
// same field fill the first order still short of them, and an order whose every product is exact moves to Selesai
// dikemas BY ITSELF. The session's count and list are the browser tab's (sessionStorage). The row's status popup is
// ./StatusPopup.stories.tsx; Ubah Langkah's Paksa Selesai Dikemas ./BulkForce.stories.tsx; what they share,
// ./pickStationKit.tsx (and the codes to scan by hand).
//
//   | story                          | what it pins                                                                    |
//   | ------------------------------ | ------------------------------------------------------------------------------- |
//   | TheDoor / TheDoorOnAPhone      | Pindai untuk Kemas in Scan Label's place — a labelled button; on a phone the icon |
//   | AMonitorKeepsScanLabel         | a monitoring team keeps Scan Label (it reads), no station                         |
//   | TheStationOpens                | title, the session's count, the manual field on top, focused, the scanner         |
//   |                                | listening under it (its pulsing hint), nothing on the table                       |
//   | AScanNeedsNoField              | a burst with nothing focused puts its order on the table, and counts a product    |
//   | AnOrderGoesOnTheTable          | the order on the table (ref, shop, customer, courier, status, scanned of all,     |
//   |                                | tags, notes) and ONE table of its products with racks and scans; its label again  |
//   |                                | is the same order; a code of nothing and one too many refused; nothing moves      |
//   | EveryLineExactMovesItByItself  | ONE plain OrderStatusChange to packed, the green line, count +1 over the tab's    |
//   |                                | session, the order off the table and on top of Baru saja selesai dikemas          |
//   | AScanFillsTheFirstOrderShort   | two orders on the table — KPH-M to the first still short, saying which; the       |
//   |                                | second, exact first, moves alone; the first moves when it is exact                |
//   | TakeOffMovesNothing            | ⋯ Lepas dari Meja takes an order off unmoved; scanned on again, it starts over    |
//   | ForcePackedAsksOnce            | ⋯ Paksa Selesai Dikemas → one confirm naming the order and who → the move sent    |
//   |                                | `forced`; the tab's session keeps it marked                                       |
//   | SeveralOrdersOnOneLabel        | listed, none put on the table                                                     |
//   | AnOrderNotConfirmed            | shown with its status and Buka, nothing to scan                                   |
//   | NoOrderSaysSo                  | the wrong sound's sentence                                                        |
//   | BukaOpensItsPickPage           | Baru saja selesai dikemas's Buka opens the order's pick page                      |
//   | BukaOnTheTableOpensItsPickPage | an order's ⋯ on the table has Buka — a missing good goes back from the pick page  |
//   | TheStationOnAPhone             | full screen, nothing past the edge                                                |

const meta = {
  title: "Pages/Warehouse Order/List/PickStation",
  component: PickQueuePage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen", viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: setUp,
  render: () => <AtList />,
} satisfies Meta<typeof PickQueuePage>;

export default meta;
type Story = StoryObj<typeof meta>;

const station = () => screen.getByTestId("pick-station");
const statusTriggers = (el: HTMLElement) => el.querySelectorAll('[data-testid^="pick-queue-status-"]');

/** KEMAS PESANAN IN THE HEADER, where Scan Label was — the writer's door into the station. */
export const TheDoor: Story = {
  name: "The door",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 102n);

    const door = canvas.getByTestId("warehouse-orders-pick-station");
    // A phone draws it as an icon; a desktop's header has a ⋯ as well (a-desktop-header-shows-three-actions), so the shell
    // is read off the door itself.
    if (door.hasAttribute("aria-label")) {
      await expect(door).toHaveAttribute("aria-label", tr("warehouseOrders.pickStation.door"));
    } else {
      await expect(door).toHaveTextContent(tr("warehouseOrders.pickStation.door"));
    }
    await expect(canvas.queryByTestId("warehouse-orders-scan-label")).toBeNull();
  },
};

/** ON A PHONE the door is the pinned icon on the title's row (scan-label-stays-an-icon-on-a-phone); the rest fold. */
export const TheDoorOnAPhone: Story = {
  name: "The door on a phone",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 102n);

    const menu = canvas.queryByTestId("warehouse-orders-actions");
    // The runner's canvas decides the shell: on a desktop-width canvas the header keeps its labelled buttons.
    if (!menu) {
      await expect(canvas.getByTestId("warehouse-orders-pick-station")).toHaveTextContent(tr("warehouseOrders.pickStation.door"));
      return;
    }

    const door = canvas.getByTestId("warehouse-orders-pick-station");
    await expect(door).toHaveAttribute("aria-label", tr("warehouseOrders.pickStation.door"));
    const centre = (el: HTMLElement) => el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2;
    await expect(Math.abs(centre(door) - centre(menu))).toBeLessThan(8);

    await userEvent.click(menu);
    for (const id of ["warehouse-orders-handover", "pick-queue-receive"]) {
      const item = await screen.findByTestId(id);
      await waitFor(() => expect(item).toBeVisible());
    }
  },
};

/** A MONITORING TEAM KEEPS SCAN LABEL — it only reads; no station, and its row badges stay plain badges. */
export const AMonitorKeepsScanLabel: Story = {
  name: "A monitor keeps Scan Label",
  beforeEach: () => {
    asAdminTeam()();
    setUp();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 102n);

    await expect(canvas.getByTestId("warehouse-orders-scan-label")).toBeInTheDocument();
    await expect(canvas.queryByTestId("warehouse-orders-pick-station")).toBeNull();
    await expect(statusTriggers(canvasElement)).toHaveLength(0);
  },
};

/** THE STATION OPENS on its label field, focused; the session's count reads 0 and Baru saja dikemas is empty. */
export const TheStationOpens: Story = {
  name: "The station opens",
  play: async ({ canvasElement }) => {
    await openStation(canvasElement);

    await expect(within(station()).getByText(tr("warehouseOrders.pickStation.title"))).toBeInTheDocument();
    await expect(screen.getByTestId("pick-station-count")).toHaveAttribute("data-count", "0");
    await expect(screen.getByTestId("pick-station-count")).toHaveTextContent(tr("warehouseOrders.pickStation.count", { count: 0 }));
    await expect(screen.getByTestId("pick-station-recent-empty")).toBeInTheDocument();
    await expect(screen.queryByTestId("pick-station-table")).toBeNull();

    // THE MANUAL FIELD ON TOP, THE SCANNER LISTENING UNDER IT (owner: *"kedua pindai ini ada icon scan dengan pulse, auto
    // detect transaksi dari scan resi — input manual masih ada di atas"*, both-scans-listen-with-a-pulse-under-the-manual-field).
    const label = screen.getByTestId("pick-station-label");
    await expect(label).toHaveAttribute("placeholder", tr("warehouseOrders.pickStation.manualPlaceholder"));
    await expect(within(station()).getByText(tr("warehouseOrders.scan.manual"))).toBeInTheDocument();
    const hint = screen.getByTestId("pick-station-scan-hint");
    await expect(hint).toHaveTextContent(tr("warehouseOrders.pickStation.scanHint"));
    // Not a small alert — the big icon, its words under it (owner: *"jangan alert kecil"*).
    await expect(hint).toHaveAttribute("data-size", "stage");
    await expect(hint.querySelector("svg.lucide-scan-line")!.getBoundingClientRect().width).toBeGreaterThanOrEqual(40);
    await expect(within(hint).getByTestId("pick-station-scan-hint-pulse")).toBeInTheDocument();
    await expect(label.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  },
};

/**
 * A SCAN NEEDS NO FIELD (both-scans-listen-with-a-pulse-under-the-manual-field) — the scanner is heard by the station
 * itself: with the manual field left (nothing focused), a scanner's burst still puts its order on the table, and a
 * product's burst is counted to it. The hint stays — the station keeps listening.
 */
export const AScanNeedsNoField: Story = {
  name: "A scan needs no field",
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    // The station hands its field the focus for a beat after it opens (a popup closing behind it) — leave it after that.
    await new Promise((r) => setTimeout(r, 700));
    label.blur();
    await expect(label).not.toHaveFocus();

    await userEvent.keyboard(`${resiOf(FULL)}{Enter}`);
    await waitFor(() => expect(lineOf(FULL, 302n)).toHaveTextContent("0 / 1"), { timeout: 5000 });
    await expect(label).not.toHaveFocus();
    await expect(label).toHaveValue("");

    await userEvent.keyboard("KPP-L{Enter}");
    await waitFor(() => expect(lineOf(FULL, 302n)).toHaveTextContent("1 / 1"));
    await expect(screen.getByTestId("pick-station-scan-hint")).toBeInTheDocument();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/**
 * A LABEL PUTS ITS ORDER ON THE TABLE (the-pick-station-packs-a-table-of-orders) — the ref, shop and customer, the courier,
 * its status, how many scanned of how many, tags and notes; then its products in ONE table
 * (the-pick-station-prototype-is-accepted, point 1), each once with its racks (two racks / the unplaced pile / no recorded
 * rack) and its scan count. Its label again is the same order, not a second one. A code that is no label and no product
 * here is refused saying both, one too many is refused, and nothing moves.
 */
export const AnOrderGoesOnTheTable: Story = {
  name: "An order goes on the table",
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    await scanOntoTable(label, resiOf(FULL), FULL);

    await expect(screen.getByTestId(`pick-station-order-ref-${FULL}`)).toHaveTextContent(FULL_REF);
    await waitFor(() => expect(screen.getByTestId(`pick-station-order-who-${FULL}`)).toHaveTextContent("Bu Ani"));
    await expect(screen.getByTestId(`pick-station-order-${FULL}`)).toHaveTextContent(tr("orders.step.confirm"));
    await expect(screen.getByTestId(`pick-station-progress-${FULL}`)).toHaveTextContent("0 / 4");
    await expect(screen.getByTestId(`pick-station-order-tags-${FULL}`)).toHaveTextContent("Kirim Pagi");
    await expect(screen.getAllByTestId(`pick-station-order-note-${FULL}`)).toHaveLength(2);
    await expect(screen.getByTestId("pick-station-table")).toHaveTextContent(tr("warehouseOrders.pickStation.table", { count: 1 }));

    // ONE TABLE: each product once — its racks in its own row, beside its scan count.
    await expect(within(lineOf(FULL, 301n)).getByTestId(`pick-station-racks-${FULL}-301-41`)).toHaveAttribute("data-rack-code", "A-01-1");
    await expect(screen.getByTestId(`pick-station-racks-${FULL}-301-42`)).toHaveAttribute("data-rack-code", "A-01-2");
    await expect(within(lineOf(FULL, 302n)).getByTestId(`pick-station-racks-${FULL}-302-0`)).toHaveAttribute("data-quantity", "1");
    await expect(within(lineOf(FULL, 303n)).getByTestId(`pick-station-racks-${FULL}-303-unrecorded`)).toHaveAttribute("data-quantity", "1");
    await expect(linesOf(FULL)).toHaveLength(3);

    // Its label again — asked of the server, and still ONE order on the table.
    await scan(label, FULL_REF);
    await waitFor(() => expect(labelScanScenario.searches).toContain(FULL_REF));
    await waitFor(() => expect(screen.queryByTestId("pick-station-result")).toBeNull());
    await expect(screen.getAllByTestId(/^pick-station-order-\d+$/)).toHaveLength(1);

    // No label and no product here — refused, saying both.
    await scan(label, "NO-SUCH-SKU");
    await waitFor(() => expect(screen.getByTestId("pick-station-result")).toHaveAttribute("data-state", "none"));
    await expect(screen.getByTestId("pick-station-result")).toHaveTextContent(
      tr("warehouseOrders.pickStation.unknown", { code: "NO-SUCH-SKU" }),
    );

    for (let n = 0; n < 3; n += 1) await scan(label, "KPH-M");
    await expect(screen.getByTestId("pick-scan-problem")).toHaveTextContent("Kaos Polos Hitam");
    await expect(lineOf(FULL, 301n)).toHaveTextContent("2 / 2");
    await expect(lineOf(FULL, 302n)).toHaveTextContent("0 / 1");
    await expect(screen.getByTestId(`pick-station-progress-${FULL}`)).toHaveTextContent("2 / 4");
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/**
 * EVERY LINE EXACT MOVES IT BY ITSELF — one plain OrderStatusChange to packed, nothing pressed: the green line names the
 * order, the count goes up by one over the two this TAB packed earlier (kept in its sessionStorage — a reload finds
 * them), the order is off the table, and it is on top of Baru saja selesai dikemas with its Buka.
 */
export const EveryLineExactMovesItByItself: Story = {
  name: "Every line exact moves it by itself",
  beforeEach: withPickSession(EARLIER),
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    await expect(screen.getByTestId("pick-station-count")).toHaveAttribute("data-count", "2");

    await scanOntoTable(label, resiOf(FULL), FULL);
    for (const code of FULL_SCANS) await scan(label, code);

    const done = await screen.findByTestId("pick-station-done", {}, { timeout: 5000 });
    await expect(done).toHaveTextContent(FULL_REF);
    await expect(done).not.toHaveAttribute("data-forced");
    await expect(statusChangeScenario.calls).toEqual([{ teamId: WAREHOUSE, orderIds: [FULL], to: OrderStatus.PACKED }]);

    await expect(screen.getByTestId("pick-station-count")).toHaveAttribute("data-count", "3");
    await waitFor(() => expect(screen.getByTestId("pick-station-label")).toHaveFocus());
    await waitFor(() => expect(screen.queryByTestId("pick-station-table")).toBeNull());

    // Newest first: this order on top of the two packed earlier.
    const recent = within(screen.getByTestId("pick-station-recent")).getAllByTestId(/^pick-station-recent-\d+$/);
    await expect(recent.map((row) => row.getAttribute("data-testid"))).toEqual([
      `pick-station-recent-${FULL}`,
      "pick-station-recent-105",
      "pick-station-recent-111",
    ]);
    await expect(screen.getByTestId(`pick-station-recent-open-${FULL}`)).toBeInTheDocument();
    await expect(readPickSession(WAREHOUSE).map((pick) => pick.id)).toEqual([FULL, 105n, 111n]);
  },
};

/**
 * A SCAN FILLS THE FIRST ORDER STILL SHORT (the-pick-station-packs-a-table-of-orders) — 101 (KPH-M ×2, …) and then 103
 * (KPH-M ×1) on the table: KPH-M goes into 101 twice — the line under the field saying which box it goes into, its row
 * lit — and then into 103, which is exact first and moves ALONE, off the table; 101 stays until its own products are
 * scanned, and then moves.
 */
export const AScanFillsTheFirstOrderShort: Story = {
  name: "A scan fills the first order still short",
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    await scanOntoTable(label, resiOf(FULL), FULL);
    await scanOntoTable(label, resiOf(103n), 103n);
    await expect(screen.getByTestId("pick-station-table")).toHaveTextContent(tr("warehouseOrders.pickStation.table", { count: 2 }));

    await scan(label, "KPH-M");
    const placed = await screen.findByTestId("pick-station-placed");
    await expect(placed).toHaveAttribute("data-order-id", FULL.toString());
    await expect(placed).toHaveTextContent(FULL_REF);
    await expect(lineOf(FULL, 301n)).toHaveAttribute("data-placed", "true");
    await scan(label, "KPH-M");
    await expect(lineOf(FULL, 301n)).toHaveTextContent("2 / 2");
    await expect(lineOf(103n, 301n)).toHaveTextContent("0 / 1");

    // 101 has its two — the third goes into 103, which is then exact and moves by itself, alone.
    await scan(label, "KPH-M");
    await waitFor(() => expect(statusChangeScenario.calls).toEqual([{ teamId: WAREHOUSE, orderIds: [103n], to: OrderStatus.PACKED }]), {
      timeout: 5000,
    });
    await waitFor(() => expect(screen.queryByTestId("pick-station-order-103")).toBeNull());
    await expect(screen.getByTestId("pick-station-done")).toHaveTextContent("SP-2409-8852");
    await expect(screen.getByTestId(`pick-station-order-${FULL}`)).toBeInTheDocument();

    for (const code of ["KPP-L", "TOP-01"]) await scan(label, code);
    await waitFor(() => expect(statusChangeScenario.calls).toHaveLength(2), { timeout: 5000 });
    await expect(statusChangeScenario.calls[1]).toEqual({ teamId: WAREHOUSE, orderIds: [FULL], to: OrderStatus.PACKED });
    await waitFor(() => expect(screen.queryByTestId("pick-station-table")).toBeNull());
    await expect(screen.getByTestId("pick-station-count")).toHaveAttribute("data-count", "2");
  },
};

/** ⋯ LEPAS DARI MEJA takes an order off the table unmoved; scanned on again, its count starts over — nothing was kept. */
export const TakeOffMovesNothing: Story = {
  name: "Lepas dari Meja moves nothing",
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    await scanOntoTable(label, resiOf(FULL), FULL);

    await scan(label, "KPP-L");
    await expect(lineOf(FULL, 302n)).toHaveTextContent("1 / 1");

    await orderAction(FULL, `pick-station-take-off-${FULL}`);
    await waitFor(() => expect(screen.queryByTestId(`pick-station-order-${FULL}`)).toBeNull());
    await expect(statusChangeScenario.calls).toHaveLength(0);
    await expect(screen.getByTestId("pick-station-count")).toHaveAttribute("data-count", "0");

    await scanOntoTable(label, FULL_REF, FULL);
    await expect(lineOf(FULL, 302n)).toHaveTextContent("0 / 1");
  },
};

/**
 * PAKSA SELESAI DIKEMAS ASKS ONCE — the confirm names the order and who; then the move, SENT FORCED (the order's history keeps
 * *dipaksa, tanpa scan*); the tab's session list marks it forced too.
 */
export const ForcePackedAsksOnce: Story = {
  name: "Paksa Selesai Dikemas asks once",
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    await scanOntoTable(label, resiOf(FULL), FULL);

    await orderAction(FULL, `pick-station-force-${FULL}`);
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    const dialog = confirm.closest('[role="alertdialog"]') as HTMLElement;
    await expect(dialog).toHaveTextContent(tr("warehouseOrders.pickStation.forceTitle"));
    await expect(dialog).toHaveTextContent(tr("warehouseOrders.pickStation.forceBody", { ref: FULL_REF, who: "ani" }));
    await expect(statusChangeScenario.calls).toHaveLength(0);

    await userEvent.click(confirm);
    const done = await screen.findByTestId("pick-station-done", {}, { timeout: 5000 });
    await expect(done).toHaveAttribute("data-forced", "true");
    await expect(statusChangeScenario.calls).toEqual([{ teamId: WAREHOUSE, orderIds: [FULL], to: OrderStatus.PACKED, forced: true }]);
    await expect(screen.getByTestId(`pick-station-recent-${FULL}`)).toHaveAttribute("data-forced", "true");
    await expect(screen.getByTestId(`pick-station-recent-forced-${FULL}`)).toHaveTextContent(tr("warehouseOrders.pickStation.forcedMark"));
    await expect(readPickSession(WAREHOUSE)[0]).toEqual(expect.objectContaining({ id: FULL, forced: true }));
    await waitFor(() => expect(screen.getByTestId("pick-station-label")).toHaveFocus(), { timeout: 3000 });
  },
};

/** SEVERAL LIVE ORDERS ON ONE LABEL are listed and NONE is put on the table (two-orders-on-one-label-are-shown-not-chosen). */
export const SeveralOrdersOnOneLabel: Story = {
  name: "Several orders on one label",
  beforeEach: withSharedLabel("SPX-TWIN-1", 103n, 104n),
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    await scan(label, "SPX-TWIN-1");

    const result = await screen.findByTestId("pick-station-result");
    await waitFor(() => expect(result).toHaveAttribute("data-state", "several"));
    await expect(screen.getByTestId("pick-station-match-103")).toBeInTheDocument();
    await expect(screen.getByTestId("pick-station-match-104")).toBeInTheDocument();
    await expect(screen.queryByTestId("pick-station-table")).toBeNull();
    await expect(screen.getByTestId("pick-station-label")).toHaveFocus();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/** AN ORDER NOT IN DIKEMAS is shown with its status and Buka — nothing to scan. */
export const AnOrderNotConfirmed: Story = {
  name: "An order not in Dikemas",
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    await scan(label, resiOf(105n));

    const found = await screen.findByTestId("pick-station-elsewhere", {}, { timeout: 5000 });
    await expect(found).toHaveAttribute("data-status", String(OrderStatus.PACKED));
    await expect(found).toHaveTextContent("TK-88120388");
    await expect(screen.getByTestId("pick-station-elsewhere-open")).toBeInTheDocument();
    await expect(screen.queryByTestId("pick-station-table")).toBeNull();
    await expect(screen.getByTestId("pick-station-label")).toHaveFocus();
  },
};

/** NO ORDER — the wrong sound and a sentence; the field is ready for the next label. */
export const NoOrderSaysSo: Story = {
  name: "No order says so",
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    await scan(label, "NO-SUCH-LABEL");

    const result = await screen.findByTestId("pick-station-result");
    await waitFor(() => expect(result).toHaveAttribute("data-state", "none"));
    await expect(result).toHaveTextContent(tr("warehouseOrders.scanLabel.none", { code: "NO-SUCH-LABEL" }));
    await expect(screen.getByTestId("pick-station-label")).toHaveFocus();
  },
};

/** BUKA in Baru saja selesai dikemas opens that order's pick page — the station closes. */
export const BukaOpensItsPickPage: Story = {
  name: "Buka opens its pick page",
  beforeEach: withPickSession(EARLIER),
  play: async ({ canvasElement }) => {
    await openStation(canvasElement);
    await userEvent.click(screen.getByTestId("pick-station-recent-open-105"));

    await waitFor(() => expect(within(canvasElement).getByTestId("at-pick-order")).toBeInTheDocument());
    await waitFor(() => expect(screen.queryByTestId("pick-station")).toBeNull());
  },
};

/** BUKA IN AN ORDER'S ⋯ ON THE TABLE opens its pick page — where a missing good goes back to pending (the ⚠ reading); nothing moves. */
export const BukaOnTheTableOpensItsPickPage: Story = {
  name: "Buka on the table opens its pick page",
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    await scanOntoTable(label, resiOf(FULL), FULL);
    await orderAction(FULL, `pick-station-order-open-${FULL}`);

    await waitFor(() => expect(within(canvasElement).getByTestId("at-pick-order")).toBeInTheDocument());
    await waitFor(() => expect(screen.queryByTestId("pick-station")).toBeNull());
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/** ON A PHONE the station is the whole screen, and nothing in it runs past the edge. */
export const TheStationOnAPhone: Story = {
  name: "The station on a phone",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    await scanOntoTable(label, resiOf(FULL), FULL);

    // The runner's canvas decides the shell; the phone checks hold only on a phone-width canvas.
    if (window.innerWidth > 400) return;
    const box = station().getBoundingClientRect();
    await expect(Math.round(box.width)).toBe(window.innerWidth);
    await expect(station().scrollWidth).toBeLessThanOrEqual(station().clientWidth);
  },
};
