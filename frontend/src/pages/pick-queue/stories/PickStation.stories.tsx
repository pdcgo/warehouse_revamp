import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, screen, waitFor, within } from "storybook/test";

import { asAdminTeam, labelScanScenario, statusChangeScenario, withOrderStatus, withSharedLabel } from "../../../../.storybook/sessionScenario";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { fillIn } from "../../../components/inputs/fillInStory";
import { heard, listen, soundOf } from "../../../lib/beepStory";
import { drawn } from "../../../lib/drawnStory";
import { userEvent } from "../../../lib/userEventStory";
import { testsAt } from "../../../../.storybook/testViewport";
import { PickQueuePage } from "../index";
import {
  AtList,
  FULL,
  FULL_REF,
  answered,
  listedCodes,
  openManual,
  openStation,
  pickListTab,
  resiOf,
  rowOf,
  scanIntoList,
  scanOnThePage,
  setUp,
  summaryOf,
  tr,
  typeIntoList,
} from "./pickStationKit";

// PINDAI UNTUK AMBIL — THE ORDERS TO PICK, GATHERED BY THEIR LABELS (the-pick-scan-lists-orders-for-the-pick-page,
// a-scanned-code-is-a-row-with-its-answer). A writer's *Scan to Pick* in the list's header: every code scanned or typed is
// a row of a table — valid, not valid, or not found — and *Ambil Pesanan* opens the pick over the list with the valid ones.
// Nothing here moves an order. Its table, summary, tabs and Input Manual are Pindai untuk Diserahkan's too
// (./Handover.stories.tsx) and Pindai untuk Kemas's (./PackScan.stories.tsx). What the stories share: ./pickStationKit.tsx (and the codes to try by hand).
//
//   | story                              | what it pins                                                               |
//   | ---------------------------------- | -------------------------------------------------------------------------- |
//   | TheDoor / TheDoorOnAPhone          | a line of the header's ⋯; on a phone the pinned icon                        |
//   | AMonitorKeepsScanLabel             | a monitoring team has Scan Label instead                                    |
//   | TheStationOpens                    | the listening icon and Input Manual's button — no field, no table           |
//   | AScanIsARow                        | #id · resi under its courier · Order ID · status · valid; nothing moves     |
//   | TheSameParcelIsOneRow              | scanned again, or by its other barcode: one row, the fulfilled sound        |
//   | EveryCodeIsARow                    | packed already and not found are rows too: the summary, the tabs, the couriers |
//   | NotConfirmedYetIsValid             | Perlu konfirmasi is picked too — confirmed on the way                       |
//   | TheFirstScanPicksTheTab            | none valid → Semua; an emptied list starts over                             |
//   | SeveralOrdersOnOneLabel            | one row, not valid, none taken                                              |
//   | ACancelledOrderIsNotValid          | shown, not taken                                                            |
//   | ReloadAsksAgain                    | the row's order as it is now                                                |
//   | RemoveTakesItOut                   | ✕; the last one out, the listening icon is back                             |
//   | InputManualTakesManyLines          | many at once, blank and repeated lines dropped, each sound once              |
//   | InputManualAddsOnShiftEnter        | Shift + Enter is its button                                                 |
//   | InputManualOnAPhone                | a sheet from the bottom, its field waiting for a tap                        |
//   | AmbilPesananOpensThePick           | the valid orders, as scanned, in the pick over the list                     |
//   | TheWholeWayToSelesaiDikemas        | scanned, picked, marked — the list behind has it in Selesai dikemas          |
//   | OnlyItsOwnButtonsCloseIt           | not Esc, not a click outside; closed, its list is gone                      |
//   | TheStationOnAPhone                 | full screen, nothing past the edge                                          |

const meta = {
  title: "Pages/Warehouse/Orders/List/PickStation",
  component: PickQueuePage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen", viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: [setUp, listen],
  render: () => <AtList />,
} satisfies Meta<typeof PickQueuePage>;

export default meta;
type Story = StoryObj<typeof meta>;

const station = () => screen.getByTestId("pick-station");
const statusTriggers = (el: HTMLElement) =>
  el.querySelectorAll('[data-testid^="pick-queue-status-"]:not([data-testid^="pick-queue-status-cell-"])');
const tab = (id: string) => screen.getByTestId(`pick-station-tab-${id}`);

/** PINDAI UNTUK AMBIL, a line of the desktop header's ⋯ — the writer's door into the station; no Scan Label beside it. */
export const TheDoor: Story = {
  name: "The door",
  globals: testsAt("desktop1440"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 102n);

    await userEvent.click(canvas.getByTestId("warehouse-orders-actions"));
    const door = await screen.findByTestId("warehouse-orders-pick-station");
    await waitFor(() => expect(door).toBeVisible());
    await expect(door).toHaveTextContent(tr("warehouseOrders.pickStation.door"));
    await expect(screen.queryByTestId("warehouse-orders-scan-label")).toBeNull();
  },
};

/** ON A PHONE the door is the pinned icon on the title's row (scan-label-stays-an-icon-on-a-phone); the rest fold. */
export const TheDoorOnAPhone: Story = {
  name: "The door on a phone",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 102n);

    const door = canvas.getByTestId("warehouse-orders-pick-station");
    const menu = canvas.getByTestId("warehouse-orders-actions");
    await expect(door).toHaveAttribute("aria-label", tr("warehouseOrders.pickStation.door"));
    const centre = (el: HTMLElement) => el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2;
    await expect(Math.abs(centre(door) - centre(menu))).toBeLessThan(8);

    await userEvent.click(menu);
    for (const id of ["warehouse-orders-pack-scan", "warehouse-orders-handover", "warehouse-orders-pile"]) {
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

/** THE STATION OPENS on its listening icon, Input Manual's button under it: no field to type into, no table, nothing to pick. */
export const TheStationOpens: Story = {
  name: "The station opens",
  play: async ({ canvasElement }) => {
    await openStation(canvasElement);

    await expect(within(station()).getByText(tr("warehouseOrders.pickStation.title"))).toBeInTheDocument();
    await expect(within(station()).queryByRole("textbox")).toBeNull();
    for (const id of ["pick-station-summary", "pick-station-list"]) await expect(screen.queryByTestId(id)).toBeNull();

    const hint = screen.getByTestId("pick-station-scan-hint");
    await expect(hint).toHaveTextContent(tr("warehouseOrders.pickStation.scanHint"));
    // The big icon, its words under it — not a small alert.
    await expect(hint).toHaveAttribute("data-size", "stage");
    await expect(hint.querySelector("svg.lucide-scan-line")!.getBoundingClientRect().width).toBeGreaterThanOrEqual(40);
    await expect(within(hint).getByTestId("pick-station-scan-hint-pulse")).toBeInTheDocument();
    await expect(within(hint).getByTestId("pick-station-manual")).toHaveTextContent(tr("warehouseOrders.scan.manualTitle"));

    const pick = screen.getByTestId("pick-station-pick");
    await expect(pick).toBeDisabled();
    await expect(pick).toHaveTextContent(tr("warehouseOrders.pickStation.pick", { count: 0 }));
  },
};

/**
 * A SCAN IS A ROW — heard with nothing focused, the icon giving way to the table: the order's #id, its resi under its
 * courier, its Order ID, its status and whether Ambil Pesanan takes it. The dialog grows for the table. Nothing moves.
 */
export const AScanIsARow: Story = {
  name: "A scan is a row",
  play: async ({ canvasElement }) => {
    const dialog = await openStation(canvasElement);
    const before = dialog.getBoundingClientRect().height;
    await expect(await soundOf(() => scanOnThePage(resiOf(FULL)))).toBe("correct");

    const row = within(await answered(resiOf(FULL)));
    await expect(row.getByText(`#${FULL}`)).toBeVisible();
    await expect(row.getByText(resiOf(FULL))).toBeVisible();
    await expect(row.getByText(FULL_REF)).toBeVisible();
    await waitFor(() => expect(row.getByText("JNE")).toBeVisible());
    await expect(row.getByText("Picking")).toBeVisible();
    await expect(row.getByTestId(`pick-station-valid-${resiOf(FULL)}`)).toHaveTextContent(tr("warehouseOrders.scan.validYes"));

    await expect(screen.queryByTestId("pick-station-scan-hint")).toBeNull();
    // What it takes: an order whose goods may still come off the racks.
    await expect(screen.getByTestId("pick-station-valid-note")).toHaveTextContent(/To confirm\s*Picking\s*Packing/);
    await waitFor(() => expect(dialog.getBoundingClientRect().height).toBeGreaterThan(before));

    const pick = screen.getByTestId("pick-station-pick");
    await expect(pick).toBeEnabled();
    await expect(pick).toHaveTextContent(tr("warehouseOrders.pickStation.pick", { count: 1 }));
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/**
 * THE SAME PARCEL IS ONE ROW — its label again, or the label's other barcode (its marketplace ref after its resi): the
 * fulfilled sound, no second row. The newest parcel is on top.
 */
export const TheSameParcelIsOneRow: Story = {
  name: "The same parcel is one row",
  play: async ({ canvasElement }) => {
    await openStation(canvasElement);
    await scanIntoList(resiOf(FULL));

    await expect(await soundOf(() => scanOnThePage(resiOf(FULL)))).toBe("fulfilled");
    await expect(await soundOf(() => scanOnThePage(FULL_REF))).toBe("fulfilled");
    await expect(labelScanScenario.searches).toContain(FULL_REF);
    await expect(listedCodes()).toEqual([resiOf(FULL)]);

    await scanIntoList(resiOf(103n));
    await expect(listedCodes()).toEqual([resiOf(103n), resiOf(FULL)]);
    await expect(summaryOf()).toEqual([2, 2, 0, 0]);
  },
};

/**
 * EVERY CODE IS A ROW — an order at another step is not valid, a code of no order here is not found, both with the wrong
 * sound. The four cards count them, the tabs narrow the table to one of them, and the couriers are counted for the tab
 * that is open. Ambil Pesanan counts the valid ones alone.
 */
export const EveryCodeIsARow: Story = {
  name: "Every code is a row",
  play: async ({ canvasElement }) => {
    await openStation(canvasElement);
    await scanIntoList(resiOf(FULL));
    await expect(tab("valid")).toHaveAttribute("aria-pressed", "true");

    // The tab stays the person's: a row that is not valid is counted, and not on this one.
    await expect(await soundOf(() => scanOnThePage(resiOf(105n)))).toBe("wrong");
    await expect(await soundOf(() => scanOnThePage("NO-SUCH-LABEL"))).toBe("wrong");
    await waitFor(() => expect(summaryOf()).toEqual([3, 1, 1, 1]));
    await expect(listedCodes()).toEqual([resiOf(FULL)]);

    await pickListTab("invalid");
    const other = within(await answered(resiOf(105n), "invalid"));
    await expect(other.getByText("Packed")).toBeVisible();
    await expect(other.getByTestId(`pick-station-valid-${resiOf(105n)}`)).toHaveTextContent(tr("warehouseOrders.scan.validNo"));
    await expect(listedCodes()).toEqual([resiOf(105n)]);

    await pickListTab("notFound");
    await expect(within(await answered("NO-SUCH-LABEL", "notFound")).getByText("NO-SUCH-LABEL")).toBeVisible();
    await expect(screen.queryByTestId("pick-station-courier-counts")).toBeNull();

    await pickListTab("all");
    await expect(listedCodes()).toEqual(["NO-SUCH-LABEL", resiOf(105n), resiOf(FULL)]);
    await expect(screen.getByTestId("pick-station-courier-count-91")).toHaveAttribute("data-count", "2");
    await pickListTab("valid");
    await expect(screen.getByTestId("pick-station-courier-count-91")).toHaveAttribute("data-count", "1");

    await expect(screen.getByTestId("pick-station-pick")).toHaveTextContent(tr("warehouseOrders.pickStation.pick", { count: 1 }));
  },
};

/**
 * A PERLU KONFIRMASI ORDER IS VALID TOO (picked-stands-between-confirmed-and-packed): its goods are picked like any other's,
 * and marking them confirms it on the way.
 */
export const NotConfirmedYetIsValid: Story = {
  name: "Not confirmed yet is valid",
  play: async ({ canvasElement }) => {
    await openStation(canvasElement);
    const row = within(await scanIntoList(resiOf(102n)));
    await expect(row.getByText("To confirm")).toBeVisible();
    await expect(screen.getByTestId("pick-station-pick")).toBeEnabled();
  },
};

/**
 * THE FIRST SCAN PICKS THE TAB — Valid when it is valid, Semua when it is not, so what was just scanned is on screen. A
 * tab with nothing in it says so. The list emptied, the next first scan picks again.
 */
export const TheFirstScanPicksTheTab: Story = {
  name: "The first scan picks the tab",
  play: async ({ canvasElement }) => {
    await openStation(canvasElement);
    await scanIntoList("NO-SUCH-LABEL", "notFound");
    await expect(tab("all")).toHaveAttribute("aria-pressed", "true");

    await pickListTab("valid");
    await expect(await screen.findByTestId("pick-station-tab-empty")).toHaveTextContent(tr("warehouseOrders.scan.tabEmpty"));

    await pickListTab("all");
    await userEvent.click(screen.getByTestId("pick-station-remove-NO-SUCH-LABEL"));
    await screen.findByTestId("pick-station-scan-hint");
    await scanIntoList(resiOf(103n));
    await expect(tab("valid")).toHaveAttribute("aria-pressed", "true");
  },
};

/** SEVERAL LIVE ORDERS ON ONE LABEL are one row that names them, not valid: none is taken (two-orders-on-one-label-are-shown-not-chosen). */
export const SeveralOrdersOnOneLabel: Story = {
  name: "Several orders on one label",
  beforeEach: withSharedLabel("SPX-TWIN-1", 103n, 104n),
  play: async ({ canvasElement }) => {
    await openStation(canvasElement);
    const row = await scanIntoList("SPX-TWIN-1", "invalid");

    await expect(row).toHaveTextContent("#103");
    await expect(row).toHaveTextContent("#104");
    await expect(screen.getByTestId("pick-station-pick")).toBeDisabled();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/** A CANCELLED ORDER is shown with its status, and not taken. */
export const ACancelledOrderIsNotValid: Story = {
  name: "A cancelled order is not valid",
  beforeEach: withOrderStatus(104n, OrderStatus.CANCEL),
  play: async ({ canvasElement }) => {
    await openStation(canvasElement);
    await expect(await soundOf(() => scanOnThePage(resiOf(104n)))).toBe("wrong");

    const row = within(await answered(resiOf(104n), "invalid"));
    await expect(row.getByText("#104")).toBeVisible();
    await expect(row.getByText("Cancelled")).toBeVisible();
    await expect(screen.getByTestId("pick-station-pick")).toBeDisabled();
  },
};

/** RELOAD ASKS THE ROW AGAIN — an order sent back meanwhile turns valid where it stands, with no sound of its own. */
export const ReloadAsksAgain: Story = {
  name: "Reload asks the row again",
  play: async ({ canvasElement }) => {
    await openStation(canvasElement);
    await scanIntoList(resiOf(105n), "invalid");
    await expect(summaryOf()).toEqual([1, 0, 1, 0]);

    withOrderStatus(105n, OrderStatus.PENDING)();
    const said = heard.length;
    await userEvent.click(screen.getByTestId(`pick-station-reload-${resiOf(105n)}`));
    await answered(resiOf(105n));
    await expect(summaryOf()).toEqual([1, 1, 0, 0]);
    await expect(heard).toHaveLength(said);
    await expect(screen.getByTestId("pick-station-pick")).toBeEnabled();
  },
};

/** ✕ TAKES A ROW OUT of the list; the last one out, the listening icon is back and Ambil Pesanan is off again. */
export const RemoveTakesItOut: Story = {
  name: "✕ takes a row out",
  play: async ({ canvasElement }) => {
    await openStation(canvasElement);
    await scanIntoList(resiOf(FULL));
    await scanIntoList(resiOf(103n));

    const remove = screen.getByTestId(`pick-station-remove-${resiOf(FULL)}`);
    await expect(remove).toHaveAttribute("aria-label", tr("warehouseOrders.scan.remove"));
    await userEvent.click(remove);
    await expect(listedCodes()).toEqual([resiOf(103n)]);

    await userEvent.click(screen.getByTestId(`pick-station-remove-${resiOf(103n)}`));
    await waitFor(() => expect(screen.queryByTestId("pick-station-list")).toBeNull());
    await expect(screen.getByTestId("pick-station-scan-hint")).toBeInTheDocument();
    await expect(screen.getByTestId("pick-station-pick")).toBeDisabled();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/**
 * INPUT MANUAL TAKES MANY LINES — a resi, an Order ID or our #id, one a line. Its button counts the lines, the blank and
 * the repeated ones dropped. Added, it closes and every line is a row; each kind of answer is heard once, one after the
 * other.
 */
export const InputManualTakesManyLines: Story = {
  name: "Input Manual takes many lines",
  play: async ({ canvasElement }) => {
    await openStation(canvasElement);
    const text = await openManual();
    await expect(text).toHaveFocus();
    const add = screen.getByTestId("pick-station-manual-dialog-add");
    await expect(add).toBeDisabled();

    const lines = [resiOf(FULL), "", "LZ-4471902", ` ${resiOf(FULL)} `, "NO-SUCH-LABEL"];
    await fillIn(text, lines.join("\n"));
    await expect(add).toHaveTextContent("(3)");
    await userEvent.click(add);
    await waitFor(() => expect(screen.queryByTestId("pick-station-manual-dialog")).toBeNull());

    // One valid among them — the list opens on Valid.
    await waitFor(() => expect(summaryOf()).toEqual([3, 2, 0, 1]), { timeout: 5000 });
    await waitFor(() => expect(tab("valid")).toHaveAttribute("aria-pressed", "true"));
    await waitFor(() => expect(heard).toEqual(["correct", "wrong"]));
  },
};

/** SHIFT + ENTER IS INPUT MANUAL'S BUTTON — a plain Enter is the next line. */
export const InputManualAddsOnShiftEnter: Story = {
  name: "Input Manual adds on Shift + Enter",
  play: async ({ canvasElement }) => {
    await openStation(canvasElement);
    const text = await openManual();
    await fillIn(text, resiOf(103n));
    await userEvent.keyboard("{Enter}");
    await expect(text).toHaveValue(`${resiOf(103n)}\n`);

    await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
    await waitFor(() => expect(screen.queryByTestId("pick-station-manual-dialog")).toBeNull());
    await answered(resiOf(103n));
  },
};

/** ON A PHONE Input Manual is a sheet from the bottom, its field waiting for a tap — no keyboard over it at once. */
export const InputManualOnAPhone: Story = {
  name: "Input Manual on a phone",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    await openStation(canvasElement);
    await expect(await openManual()).not.toHaveFocus();
    const sheet = screen.getByTestId("pick-station-manual-dialog");
    await waitFor(() => expect(Math.round(sheet.getBoundingClientRect().bottom)).toBe(window.innerHeight));
    await expect(Math.round(sheet.getBoundingClientRect().width)).toBe(window.innerWidth);
  },
};

/**
 * AMBIL PESANAN OPENS THE PICK over the list with the valid orders alone, in the order they were scanned; the station is
 * gone, the list is still the page behind, and nothing has moved.
 */
export const AmbilPesananOpensThePick: Story = {
  name: "Ambil Pesanan opens the pick",
  play: async ({ canvasElement }) => {
    await openStation(canvasElement);
    await typeIntoList([resiOf(103n)]);
    await answered(resiOf(103n));
    await scanOnThePage(resiOf(105n));
    await scanIntoList(resiOf(FULL));

    await userEvent.click(screen.getByTestId("pick-station-pick"));
    const pick = await screen.findByTestId("order-pick-dialog", {}, { timeout: 5000 });
    await drawn(pick, "pick-order-check-103");
    const boxes = [...pick.querySelectorAll('[data-testid^="pick-order-check-"]')].map((box) => box.getAttribute("data-testid"));
    await expect(boxes.filter((id) => /-\d+$/.test(id ?? ""))).toEqual(["pick-order-check-103", `pick-order-check-${FULL}`]);
    await waitFor(() => expect(screen.queryByTestId("pick-station")).toBeNull());
    await expect(within(canvasElement).getByTestId("warehouse-orders-header")).toBeInTheDocument();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/**
 * THE WHOLE WAY TO SELESAI DIKEMAS — 103's resi into the list, Ambil Pesanan, its one KPH-M scanned in the pick, ticked and
 * marked; the pick closed, the list has 103 in Selesai dikemas, its status read so, and no longer in Pengambilan.
 */
export const TheWholeWayToSelesaiDikemas: Story = {
  name: "The whole way to Selesai dikemas",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openStation(canvasElement);
    await scanIntoList(resiOf(103n));
    await userEvent.click(screen.getByTestId("pick-station-pick"));

    const pick = await screen.findByTestId("order-pick-dialog", {}, { timeout: 5000 });
    const box = await drawn(pick, "pick-order-check-103");
    await waitFor(() => expect(screen.queryByTestId("pick-station")).toBeNull());
    await scanOnThePage("KPH-M");
    await waitFor(() => expect(box).not.toHaveAttribute("data-disabled"));
    await userEvent.click(box);
    await userEvent.click(within(pick).getByTestId("pick-order-set-packed"));
    await waitFor(() => expect(statusChangeScenario.calls).toEqual([{ teamId: 11n, orderIds: [103n], to: OrderStatus.PACKED }]));

    await userEvent.click(screen.getByTestId("order-pick-dialog-close"));
    await waitFor(() => expect(screen.queryByTestId("order-pick-dialog")).toBeNull());
    await userEvent.click(canvas.getByTestId("pick-tab-packed"));
    await rowOf(canvasElement, 103n);
    await waitFor(() => expect(canvas.getByTestId("pick-queue-status-103")).toHaveAttribute("data-status", String(OrderStatus.PACKED)));

    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    await rowOf(canvasElement, 104n);
    await expect(canvas.queryByTestId("pick-queue-row-103")).toBeNull();
  },
};

/**
 * ONLY ITS OWN BUTTONS CLOSE IT — Esc and a click outside leave it, and what was scanned, where they are. Closed by its ×,
 * it opens empty the next time.
 */
export const OnlyItsOwnButtonsCloseIt: Story = {
  name: "Only its own buttons close it",
  play: async ({ canvasElement }) => {
    const dialog = await openStation(canvasElement);
    await scanIntoList(resiOf(FULL));

    await userEvent.keyboard("{Escape}");
    const outside = dialog.parentElement!;
    await fireEvent.pointerDown(outside, { button: 0 });
    await fireEvent.click(outside);
    await new Promise((r) => setTimeout(r, 300));
    await expect(station()).toBeVisible();
    await expect(listedCodes()).toEqual([resiOf(FULL)]);

    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByTestId("pick-station")).toBeNull());
    await openStation(canvasElement);
    await expect(screen.queryByTestId("pick-station-list")).toBeNull();
  },
};

/** ON A PHONE the station is the whole screen, and nothing in it runs past the edge. */
export const TheStationOnAPhone: Story = {
  name: "The station on a phone",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    await openStation(canvasElement);
    await scanIntoList(resiOf(FULL));

    await waitFor(() => expect(Math.round(station().getBoundingClientRect().width)).toBe(window.innerWidth));
    await expect(station().scrollWidth).toBeLessThanOrEqual(station().clientWidth);
  },
};
