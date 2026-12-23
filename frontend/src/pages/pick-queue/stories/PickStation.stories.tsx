import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { moveTheClock } from "../../../../.storybook/heldClock";
import { orders } from "../../../../.storybook/fixtures";
import { asAdminTeam, labelScanScenario, statusChangeScenario, withSharedLabel } from "../../../../.storybook/sessionScenario";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { formatUnixDateTime } from "../../../lib/datetime";
import { userEvent } from "../../../lib/userEventStory";
import { PickQueuePage } from "../index";
import {
  AtList,
  FULL,
  FULL_REF,
  listedIds,
  openStation,
  resiOf,
  rowOf,
  scan,
  scanIntoList,
  scanOnThePage,
  setUp,
  tr,
} from "./pickStationKit";

// PINDAI UNTUK KEMAS — A LIST OF ORDERS FOR THE PICK PAGE (backlog #182: the-pick-station-design-is-accepted; the list
// since the-pick-scan-lists-orders-for-the-pick-page — owner: *"pindai sesimpel scan atau isi manual, kasih gambaran list
// dan nanti listnya akan masuk ke daftar ambil"*). The list's *Pindai Label* is *Pindai untuk Kemas* for a writer: a dialog
// (full screen on a phone) — each resi scanned or typed puts its order in the list, and *Ambil Pesanan* opens the pick
// page with all of them, where their goods are scanned. Nothing here moves an order. The row's status popup is
// ./StatusPopup.stories.tsx; Ubah Langkah's Paksa Selesai Dikemas ./BulkForce.stories.tsx; what they share,
// ./pickStationKit.tsx (and the codes to scan by hand).
//
//   | story                          | what it pins                                                                    |
//   | ------------------------------ | ------------------------------------------------------------------------------- |
//   | TheDoor / TheDoorOnAPhone      | Pindai untuk Kemas in Scan Label's place — a labelled button; on a phone the icon |
//   | AMonitorKeepsScanLabel         | a monitoring team keeps Scan Label (it reads), no station                         |
//   | TheStationOpens                | the title, the manual field on top, focused, the scanner listening under it (its  |
//   |                                | pulsing icon), no list, Ambil Pesanan off                                         |
//   | AScanNeedsNoField              | a burst with nothing focused puts its order in the list — the icon gives way      |
//   | ALabelGoesIntoTheList          | each label's order in the list, newest on top — the AWB, the Order ID, the        |
//   |                                | courier; its label again is the same order; nothing moves                         |
//   | RemoveTakesItOut               | ✕ takes an order out; the list empty again, the icon is back, Ambil Pesanan off   |
//   | AmbilPesananOpensThePickList   | the pick page with the listed orders, in the order they were scanned; nothing moves |
//   | TheWholeWayToSelesaiDikemas    | scanned, picked, marked on the pick page — back on the list it is in Selesai       |
//   |                                | dikemas, its status read so, out of Dikemas                                        |
//   | SeveralOrdersOnOneLabel        | listed, none taken                                                                |
//   | AnOldOrderGivesItsClockOnHover | a twin past 6 months reads its year, its full moment on hover; a recent one none  |
//   | AnOrderNotDikemas              | shown with its status and Buka, not taken; Buka opens its page                    |
//   | NoOrderSaysSo                  | the wrong sound's sentence                                                        |
//   | TheStationOnAPhone             | full screen, nothing past the edge                                                |

const meta = {
  title: "Pages/Warehouse/Orders/List/PickStation",
  component: PickQueuePage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen", viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: setUp,
  render: () => <AtList />,
} satisfies Meta<typeof PickQueuePage>;

export default meta;
type Story = StoryObj<typeof meta>;

const station = () => screen.getByTestId("pick-station");
const statusTriggers = (el: HTMLElement) => el.querySelectorAll('[data-testid^="pick-queue-status-"]');

/** PINDAI UNTUK KEMAS IN THE HEADER, where Scan Label was — the writer's door into the station. */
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
    for (const id of ["warehouse-orders-handover", "warehouse-orders-pile"]) {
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

/** THE STATION OPENS on its manual field, focused, the scanner listening under it; no list yet, Ambil Pesanan off. */
export const TheStationOpens: Story = {
  name: "The station opens",
  play: async ({ canvasElement }) => {
    await openStation(canvasElement);

    await expect(within(station()).getByText(tr("warehouseOrders.pickStation.title"))).toBeInTheDocument();
    // No session count and no "just packed" list — the station packs nothing now.
    await expect(screen.queryByTestId("pick-station-count")).toBeNull();
    await expect(screen.queryByTestId("pick-station-list")).toBeNull();

    // THE MANUAL FIELD ON TOP, THE SCANNER LISTENING UNDER IT (owner: *"kedua pindai ini ada icon scan dengan pulse, auto
    // detect transaksi dari scan resi — input manual masih ada di atas"*, both-scans-listen-with-a-pulse-under-the-manual-field).
    const label = screen.getByTestId("pick-station-label");
    await expect(label).toHaveAttribute("placeholder", tr("warehouseOrders.scan.manualPlaceholder"));
    await expect(within(station()).getByText(tr("warehouseOrders.scan.manual"))).toBeInTheDocument();
    const hint = screen.getByTestId("pick-station-scan-hint");
    await expect(hint).toHaveTextContent(tr("warehouseOrders.pickStation.scanHint"));
    // Not a small alert — the big icon, its words under it (owner: *"jangan alert kecil"*).
    await expect(hint).toHaveAttribute("data-size", "stage");
    await expect(hint.querySelector("svg.lucide-scan-line")!.getBoundingClientRect().width).toBeGreaterThanOrEqual(40);
    await expect(within(hint).getByTestId("pick-station-scan-hint-pulse")).toBeInTheDocument();
    await expect(label.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const pick = screen.getByTestId("pick-station-pick");
    await expect(pick).toBeDisabled();
    await expect(pick).toHaveTextContent(tr("warehouseOrders.pickStation.pick", { count: 0 }));
  },
};

/**
 * A SCAN NEEDS NO FIELD (both-scans-listen-with-a-pulse-under-the-manual-field) — the scanner is heard by the station
 * itself: with the manual field left (nothing focused), a scanner's burst still puts its order in the list, and the big
 * icon gives way to it (the-scan-icon-shows-only-before-a-list).
 */
export const AScanNeedsNoField: Story = {
  name: "A scan needs no field",
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    // The station hands its field the focus for a beat after it opens (a popup closing behind it) — leave it after that.
    await new Promise((r) => setTimeout(r, 700));
    label.blur();
    await expect(label).not.toHaveFocus();

    // A scanner's burst — no timer between keys (pickStationKit's scanOnThePage note, #402).
    await userEvent.keyboard(`${resiOf(FULL)}{Enter}`, { delay: null });
    await waitFor(() => expect(screen.getByTestId(`pick-station-order-${FULL}`)).toBeInTheDocument(), { timeout: 5000 });
    await expect(label).toHaveValue("");
    await expect(label).not.toHaveFocus();
    await expect(screen.queryByTestId("pick-station-scan-hint")).toBeNull();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/**
 * A LABEL PUTS ITS ORDER IN THE LIST (the-pick-scan-lists-orders-for-the-pick-page) — newest on top, each row the AWB and
 * the Order ID (copyable) and the courier, as a confirm lists them; its label again (its ref this time) is asked of the
 * server and is still ONE row. Ambil Pesanan counts them. Nothing moves.
 */
export const ALabelGoesIntoTheList: Story = {
  name: "A label goes into the list",
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    await scanIntoList(label, resiOf(FULL), FULL);

    await expect(screen.getByTestId(`pick-station-awb-${FULL}`)).toHaveTextContent(resiOf(FULL));
    await expect(screen.getByTestId(`pick-station-ref-${FULL}`)).toHaveTextContent(FULL_REF);
    await waitFor(() => expect(within(screen.getByTestId(`pick-station-courier-${FULL}`)).getByText("JNE")).toBeVisible());

    // Its label again — asked of the server, and still one row.
    await scan(label, FULL_REF);
    await waitFor(() => expect(labelScanScenario.searches).toContain(FULL_REF));
    await waitFor(() => expect(screen.queryByTestId("pick-station-result")).toBeNull());
    await expect(listedIds()).toEqual([FULL.toString()]);

    await scanIntoList(label, resiOf(103n), 103n);
    await expect(listedIds()).toEqual(["103", FULL.toString()]);
    await expect(screen.getByTestId("pick-station-list")).toHaveTextContent(tr("warehouseOrders.pickStation.list", { count: 2 }));
    const pick = screen.getByTestId("pick-station-pick");
    await expect(pick).toBeEnabled();
    await expect(pick).toHaveTextContent(tr("warehouseOrders.pickStation.pick", { count: 2 }));
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/** ✕ TAKES AN ORDER OUT of the list; the last one out, the icon is back and Ambil Pesanan is off again. */
export const RemoveTakesItOut: Story = {
  name: "✕ takes an order out",
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    await scanIntoList(label, resiOf(FULL), FULL);
    await scanIntoList(label, resiOf(103n), 103n);

    const remove = screen.getByTestId(`pick-station-remove-${FULL}`);
    await expect(remove).toHaveAttribute("aria-label", tr("warehouseOrders.pickStation.remove"));
    await userEvent.click(remove);
    await expect(listedIds()).toEqual(["103"]);

    await userEvent.click(screen.getByTestId("pick-station-remove-103"));
    await waitFor(() => expect(screen.queryByTestId("pick-station-list")).toBeNull());
    await expect(screen.getByTestId("pick-station-scan-hint")).toBeInTheDocument();
    await expect(screen.getByTestId("pick-station-pick")).toBeDisabled();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/**
 * AMBIL PESANAN OPENS THE PICK LIST (owner: *"nanti listnya akan masuk ke daftar ambil"*) — the pick page with the listed
 * orders, in the order they were scanned (the list shows the newest on top); the station closes; nothing moved.
 */
export const AmbilPesananOpensThePickList: Story = {
  name: "Ambil Pesanan opens the pick list",
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    await scanIntoList(label, resiOf(FULL), FULL);
    await scanIntoList(label, resiOf(103n), 103n);

    await userEvent.click(screen.getByTestId("pick-station-pick"));
    await waitFor(() => expect(within(canvasElement).getByTestId("pick-order-page")).toBeInTheDocument(), { timeout: 5000 });
    await expect(within(canvasElement).getByTestId("location-search")).toHaveTextContent(`?ids=${FULL},103`);
    await waitFor(() => expect(screen.queryByTestId("pick-station")).toBeNull());
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/**
 * THE WHOLE WAY TO SELESAI DIKEMAS (owner, 2026-12-04: *"apa selesai dikemas sudah ada statusnya dan berfungsi?"*) — 103's
 * resi into the list, Ambil Pesanan, its one KPH-M scanned on the pick page, ticked and marked; Back is the list, and
 * 103 is in the Selesai dikemas tab, its status read so — and no longer in Dikemas. The stub keeps the move, as live.
 */
export const TheWholeWayToSelesaiDikemas: Story = {
  name: "The whole way to Selesai dikemas",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const label = await openStation(canvasElement);
    await scanIntoList(label, resiOf(103n), 103n);
    await userEvent.click(screen.getByTestId("pick-station-pick"));

    const box = await canvas.findByTestId("pick-order-check-103", {}, { timeout: 5000 });
    await waitFor(() => expect(screen.queryByTestId("pick-station")).toBeNull());
    await scanOnThePage("KPH-M");
    await waitFor(() => expect(box).not.toHaveAttribute("data-disabled"));
    await userEvent.click(box);
    await userEvent.click(canvas.getByTestId("pick-order-set-packed"));
    await waitFor(() =>
      expect(statusChangeScenario.calls).toEqual([{ teamId: 11n, orderIds: [103n], to: OrderStatus.PACKED }]),
    );

    await userEvent.click(canvas.getByTestId("pick-order-back"));
    await userEvent.click(await canvas.findByTestId("pick-tab-packed", {}, { timeout: 5000 }));
    await rowOf(canvasElement, 103n);
    await waitFor(() => expect(canvas.getByTestId("pick-queue-status-103")).toHaveAttribute("data-status", String(OrderStatus.PACKED)));

    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    await rowOf(canvasElement, 104n);
    await expect(canvas.queryByTestId("pick-queue-row-103") ?? canvas.queryByTestId("pick-queue-block-103")).toBeNull();
  },
};

/** SEVERAL LIVE ORDERS ON ONE LABEL are listed and NONE is taken (two-orders-on-one-label-are-shown-not-chosen). */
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
    await expect(screen.queryByTestId("pick-station-list")).toBeNull();
    await expect(screen.getByTestId("pick-station-label")).toHaveFocus();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

// PAST THE 6-MONTH LINE a table date drops its clock for its year (a-table-date-is-short-and-every-time-is-wib, 🔄
// 2026-12-12), and the line gives the full moment back on hover (#403) — here the twins' line, what tells them apart.
// Today held at 10:00 WIB on 2 Jan 2027: 104 was written down last week, inside the line; 103 in June, past it.
// fixtures.ts dates its orders when its module LOADS, before any held clock — so the two are set here, absolute.
const WRITTEN_OLD = BigInt(Date.parse("2026-06-14T02:10:00Z") / 1000);
const WRITTEN_LAST_WEEK = BigInt(Date.parse("2026-12-30T03:00:00Z") / 1000);

/** The twin from June reads `14 Jun 2026`, its full moment on hover; last week's reads `30 Dec 10:00`, nothing on hover. */
export const AnOldOrderGivesItsClockOnHover: Story = {
  name: "A date past 6 months — its year, the clock on hover",
  beforeEach: [
    withSharedLabel("SPX-TWIN-1", 103n, 104n),
    () => {
      const restoreClock = moveTheClock("2027-01-02T03:00:00Z");
      const twins = [103n, 104n].map((id) => orders.find((o) => o.id === id)!);
      const was = twins.map((o) => o.createdAtUnix);
      twins[0]!.createdAtUnix = WRITTEN_OLD;
      twins[1]!.createdAtUnix = WRITTEN_LAST_WEEK;

      return () => {
        twins.forEach((o, i) => (o.createdAtUnix = was[i]!));
        restoreClock();
      };
    },
  ],
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    await scan(label, "SPX-TWIN-1");

    const result = await screen.findByTestId("pick-station-result");
    await waitFor(() => expect(result).toHaveAttribute("data-state", "several"));
    // The line holds the shop and the units too — the date between them.
    const old = screen.getByTestId("pick-station-match-when-103");
    await expect(old).toHaveTextContent(/ · 14 Jun 2026 · /);
    await expect(old).toHaveAttribute("title", formatUnixDateTime(WRITTEN_OLD));
    await expect(formatUnixDateTime(WRITTEN_OLD)).toMatch(/09:10/);

    const recent = screen.getByTestId("pick-station-match-when-104");
    await expect(recent).toHaveTextContent(/ · 30 Dec 10:00 · /);
    await expect(recent).not.toHaveAttribute("title");
  },
};

/** AN ORDER NOT IN DIKEMAS is shown with its status and Buka, and not taken; Buka opens its page — the station closes. */
export const AnOrderNotDikemas: Story = {
  name: "An order not in Dikemas",
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    await scan(label, resiOf(105n));

    const found = await screen.findByTestId("pick-station-elsewhere", {}, { timeout: 5000 });
    await expect(found).toHaveAttribute("data-status", String(OrderStatus.PACKED));
    await expect(found).toHaveTextContent("TK-88120388");
    await expect(screen.queryByTestId("pick-station-list")).toBeNull();
    await expect(screen.getByTestId("pick-station-label")).toHaveFocus();

    await userEvent.click(screen.getByTestId("pick-station-elsewhere-open"));
    await waitFor(() => expect(within(canvasElement).getByTestId("at-pick-order")).toBeInTheDocument());
    await waitFor(() => expect(screen.queryByTestId("pick-station")).toBeNull());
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

/** ON A PHONE the station is the whole screen, and nothing in it runs past the edge. */
export const TheStationOnAPhone: Story = {
  name: "The station on a phone",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    await scanIntoList(label, resiOf(FULL), FULL);

    // The runner's canvas decides the shell; the phone checks hold only on a phone-width canvas.
    if (window.innerWidth > 400) return;
    const box = station().getBoundingClientRect();
    await expect(Math.round(box.width)).toBe(window.innerWidth);
    await expect(station().scrollWidth).toBeLessThanOrEqual(station().clientWidth);
  },
};
