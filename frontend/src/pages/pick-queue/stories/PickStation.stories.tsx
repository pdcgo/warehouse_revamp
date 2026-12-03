import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asAdminTeam, statusChangeScenario, withSharedLabel } from "../../../../.storybook/sessionScenario";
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
  openStation,
  resiOf,
  rowOf,
  scan,
  scanOrderIn,
  setUp,
  tr,
  withPickSession,
} from "./pickStationKit";

// KEMAS PESANAN — THE PICK STATION (backlog #182: the-pick-station-design-is-accepted, the-pick-station-prototype-is-
// accepted). The list's *Pindai Label* is *Kemas Pesanan* for a writer: a dialog (full screen on a phone) that packs order
// after order — a label scanned, the order inside with ONE table of its lines (*Produk · Jml · Rak · Dipindai*), every
// line exact moves it to Dikemas BY ITSELF and the next label is ready. The session's count and list are the browser
// tab's (sessionStorage). The row's status popup is ./StatusPopup.stories.tsx; Ubah Langkah's Paksa Dikemas
// ./BulkForce.stories.tsx; what they share, ./pickStationKit.tsx (and the codes to scan by hand).
//
//   | story                          | what it pins                                                                    |
//   | ------------------------------ | ------------------------------------------------------------------------------- |
//   | TheDoor / TheDoorOnAPhone      | Kemas Pesanan in Scan Label's place — a labelled button; on a phone the pinned icon |
//   | AMonitorKeepsScanLabel         | a monitoring team keeps Scan Label (it reads), no station                         |
//   | TheStationOpens                | title, the session's count, the label field focused, Baru saja dikemas empty      |
//   | AnOrderOpensInside             | the order inside (ref, shop, customer, courier, status, tags, notes) and ONE table |
//   |                                | of its lines with racks and scans, the item field focused; a wrong item and one   |
//   |                                | too many refused; nothing moves                                                   |
//   | EveryLineExactMovesItByItself  | ONE plain OrderStatusChange to packed, the green line, count +1 over the tab's    |
//   |                                | session, the label field again, the order on top of Baru saja dikemas             |
//   | SetIsOffUntilExactAndSkipClears | the footer's Tandai Dikemas off until exact; Lewati moves nothing, field ready   |
//   | ForcePackedAsksOnce            | Paksa Dikemas → one confirm naming the order and who → the move sent `forced`;    |
//   |                                | the tab's session keeps it marked                                                 |
//   | SeveralOrdersOnOneLabel        | listed, none opened                                                               |
//   | AnOrderNotConfirmed            | shown with its status and Buka, nothing to scan                                   |
//   | NoOrderSaysSo                  | the wrong sound's sentence                                                        |
//   | BukaOpensItsPickPage           | Baru saja dikemas's Buka opens the order's pick page                              |
//   | BukaInsideOpensItsPickPage     | the order inside has Buka too — a missing good goes back from the pick page       |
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
    await expect(screen.queryByTestId("pick-station-order")).toBeNull();
  },
};

/**
 * A LABEL OPENS ITS ORDER INSIDE THE STATION — the ref, shop and customer, the courier, its status, tags and notes; then
 * ONE table of its lines (the-pick-station-prototype-is-accepted, point 1): each line with its racks (two racks / the
 * unplaced pile / no recorded rack) and its scan count, the item field focused under it. A wrong item is refused, one
 * too many is refused, and nothing moves.
 */
export const AnOrderOpensInside: Story = {
  name: "An order opens inside",
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    const items = await scanOrderIn(label, resiOf(FULL), FULL);

    await expect(screen.getByTestId("pick-station-label-locked")).toHaveValue(resiOf(FULL));
    await expect(screen.getByTestId("pick-station-order-ref")).toHaveTextContent(FULL_REF);
    await waitFor(() => expect(screen.getByTestId("pick-station-order-who")).toHaveTextContent("Bu Ani"));
    await expect(screen.getByTestId("pick-station-order-card")).toHaveTextContent(tr("orders.step.confirm"));
    await expect(screen.getByTestId("pick-station-order-tags")).toHaveTextContent("Kirim Pagi");
    await expect(screen.getAllByTestId("pick-station-order-note")).toHaveLength(2);

    // ONE TABLE: each line once — its racks sit in the line's own row, beside its scan count.
    await expect(within(screen.getByTestId("pick-scan-line-1")).getByTestId("pick-station-racks-301-41")).toHaveAttribute("data-rack-code", "A-01-1");
    await expect(screen.getByTestId("pick-station-racks-301-42")).toHaveAttribute("data-rack-code", "A-01-2");
    await expect(within(screen.getByTestId("pick-scan-line-2")).getByTestId("pick-station-racks-302-0")).toHaveAttribute("data-quantity", "1");
    await expect(within(screen.getByTestId("pick-scan-line-3")).getByTestId("pick-station-racks-303-unrecorded")).toHaveAttribute("data-quantity", "1");
    await expect(screen.getAllByTestId(/^pick-station-line-\d+$/)).toHaveLength(3);
    await expect(screen.getAllByTestId(/^pick-scan-line-\d+$/)).toHaveLength(3);

    await scan(items, "NO-SUCH-SKU");
    await expect(screen.getByTestId("pick-scan-problem")).toHaveTextContent("NO-SUCH-SKU");

    for (let n = 0; n < 3; n += 1) await scan(items, "KPH-M");
    await expect(screen.getByTestId("pick-scan-problem")).toHaveTextContent("Kaos Polos Hitam");
    await expect(screen.getByTestId("pick-scan-line-1")).toHaveTextContent("2 / 2");
    await expect(screen.getByTestId("pick-scan-line-2")).toHaveTextContent("0 / 1");

    // The one write is the footer's — the item scan draws no button of its own here.
    await expect(screen.getByTestId("pick-station-set")).toBeDisabled();
    await expect(screen.queryByTestId("pick-order-set-packed")).toBeNull();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/**
 * EVERY LINE EXACT MOVES IT BY ITSELF — one plain OrderStatusChange to packed, nothing pressed: the green line names the
 * order, the count goes up by one over the two this TAB packed earlier (kept in its sessionStorage — a reload finds
 * them), the label field is focused for the next order, and the order is on top of Baru saja dikemas with its Buka.
 */
export const EveryLineExactMovesItByItself: Story = {
  name: "Every line exact moves it by itself",
  beforeEach: withPickSession(EARLIER),
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    await expect(screen.getByTestId("pick-station-count")).toHaveAttribute("data-count", "2");

    const items = await scanOrderIn(label, resiOf(FULL), FULL);
    for (const code of FULL_SCANS) await scan(items, code);

    const done = await screen.findByTestId("pick-station-done", {}, { timeout: 5000 });
    await expect(done).toHaveTextContent(FULL_REF);
    await expect(done).not.toHaveAttribute("data-forced");
    await expect(statusChangeScenario.calls).toEqual([{ teamId: WAREHOUSE, orderIds: [FULL], to: OrderStatus.PACKED }]);

    await expect(screen.getByTestId("pick-station-count")).toHaveAttribute("data-count", "3");
    await waitFor(() => expect(screen.getByTestId("pick-station-label")).toHaveFocus());
    await expect(screen.queryByTestId("pick-station-order")).toBeNull();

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

/** TANDAI DIKEMAS (the footer) IS OFF until every line is exact; LEWATI clears the order unmoved and the label field is ready. */
export const SetIsOffUntilExactAndSkipClears: Story = {
  name: "Set is off until exact, Lewati clears",
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    const items = await scanOrderIn(label, resiOf(FULL), FULL);

    await scan(items, "KPP-L");
    await expect(screen.getByTestId("pick-scan-line-2")).toHaveTextContent("1 / 1");
    await expect(screen.getByTestId("pick-station-set")).toBeDisabled();

    await userEvent.click(screen.getByTestId("pick-station-skip"));
    const again = await screen.findByTestId("pick-station-label");
    await waitFor(() => expect(again).toHaveFocus());
    await expect(screen.queryByTestId("pick-station-order")).toBeNull();
    await expect(statusChangeScenario.calls).toHaveLength(0);
    await expect(screen.getByTestId("pick-station-count")).toHaveAttribute("data-count", "0");

    // The same label again starts its count over — nothing was kept.
    await scanOrderIn(again, FULL_REF, FULL);
    await expect(screen.getByTestId("pick-scan-line-2")).toHaveTextContent("0 / 1");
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
    await scanOrderIn(label, resiOf(FULL), FULL);

    await userEvent.click(screen.getByTestId("pick-station-force"));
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

/** SEVERAL LIVE ORDERS ON ONE LABEL are listed and NONE is opened (two-orders-on-one-label-are-shown-not-chosen). */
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
    await expect(screen.queryByTestId("pick-station-order")).toBeNull();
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
    await expect(screen.queryByTestId("pick-scan-input")).toBeNull();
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

/** BUKA in Baru saja dikemas opens that order's pick page — the station closes. */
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

/** BUKA ON THE ORDER INSIDE opens its pick page — where a missing good goes back to pending (the ⚠ reading); nothing moves. */
export const BukaInsideOpensItsPickPage: Story = {
  name: "Buka inside opens its pick page",
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    await scanOrderIn(label, resiOf(FULL), FULL);
    await userEvent.click(screen.getByTestId("pick-station-order-open"));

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
    await scanOrderIn(label, resiOf(FULL), FULL);

    // The runner's canvas decides the shell; the phone checks hold only on a phone-width canvas.
    if (window.innerWidth > 400) return;
    const box = station().getBoundingClientRect();
    await expect(Math.round(box.width)).toBe(window.innerWidth);
    await expect(station().scrollWidth).toBeLessThanOrEqual(station().clientWidth);
  },
};
