import type { Meta, StoryObj } from "@storybook/react-vite";
import { create } from "@bufbuild/protobuf";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { orderDetailFor, orders } from "../../../../.storybook/fixtures";
import { asRole, statusChangeScenario, withOrderStatus, withSharedLabel } from "../../../../.storybook/sessionScenario";
import { openRowMenu, openRowSheet } from "../../../components/chrome/rowMenuStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { OrderSchema, OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { FindParcelDialog } from "../components/FindParcelDialog";
import { PickQueuePage } from "../index";
import { AtAll, AtList, FULL, FULL_REF, openStation, resiOf, rowOf, scan, scanOrderIn, setUp, tr } from "./pickStationKit";

// THE WAREHOUSE LIST'S `frontend` ACCEPTANCE GIVENS — docs/acceptances/inventory/order.md, the scan rows: the item scan
// (68, 69) and a cancelled order's label (73) at Kemas Pesanan — the writer's door since #182 (a monitor keeps Scan
// Label) —, the handover scan (81, 86, 88) and Find This Parcel (91–95). Every given is `warehouse:owner`
// (asRole(WAREHOUSE_OWNER)) in Gudang Pusat (11), the pick station kit's world (./pickStationKit.tsx).
//
// THE SOUND IS HEARD AT ITS ONE SEAM. Every scan screen plays through `lib/beep.ts`, which draws its two tones with the
// browser's `AudioContext` — the fulfilled one a sine, the wrong one a square buzz. The meta's `beforeEach` puts a
// listening AudioContext in the window, so a play reads which tone a scan made, and that it made exactly one.

/** Every tone lib/beep.ts played since the story began, in order. */
const heard: ("fulfilled" | "wrong" | "other")[] = [];

/**
 * A stand-in for the browser's AudioContext that records each tone as it starts. beep.ts keeps the first context it
 * makes for the page, so every story of this file writes into the one `heard` above.
 */
class ListeningAudioContext {
  currentTime = 0;
  destination = {};

  createGain() {
    return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
  }

  createOscillator() {
    const oscillator = {
      type: "",
      frequency: { value: 0 },
      connect() {},
      stop() {},
      start() {
        heard.push(oscillator.type === "square" ? "wrong" : oscillator.type === "sine" ? "fulfilled" : "other");
      },
    };

    return oscillator;
  }
}

/** A `beforeEach`: nothing heard yet, and the listening context in the window (the browser's own put back after). */
function listen() {
  heard.length = 0;
  const before = window.AudioContext;
  window.AudioContext = ListeningAudioContext as unknown as typeof AudioContext;

  return () => {
    window.AudioContext = before;
  };
}

/** The ONE tone an action makes — it waits for it, and fails on none or on two. */
async function toneOf(act: () => Promise<void>) {
  const before = heard.length;
  await act();
  await waitFor(() => expect(heard.length).toBeGreaterThan(before));
  await new Promise((r) => setTimeout(r, 100));
  await expect(heard.slice(before)).toHaveLength(1);

  return heard[before];
}

const meta = {
  title: "Pages/Warehouse/PickQueuePage/AcceptanceOrder",
  component: PickQueuePage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen" },
  beforeEach: [setUp, asRole(Role.WAREHOUSE_OWNER), listen],
  render: () => <AtList />,
} satisfies Meta<typeof PickQueuePage>;

export default meta;
type Story = StoryObj<typeof meta>;

// ── Kemas Pesanan: the package validated (order.md 68, 69, 73) ─────────────────────────────────────────────────────────

/** 101 as the station reads it — Dikonfirmasi (setUp), three lines. */
const DETAIL = orderDetailFor(FULL)!;

/**
 * order 68 — `warehouse:owner` wants to validate an order's package · status processed · an item not on the order
 * scanned → validate package order → scan refused with the wrong sound · cannot set picked (Tandai Dikemas stays off,
 * and nothing moves).
 */
export const Order68AnItemNotOnTheOrderIsRefused: Story = {
  name: "68 · an item not on the order: refused, wrong sound",
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);
    const items = await scanOrderIn(label, FULL_REF, FULL);

    const tone = await toneOf(() => scan(items, "NOT-ON-101"));
    await expect(tone).toBe("wrong");
    await expect(screen.getByTestId("pick-scan-problem")).toHaveTextContent(tr("picking.scan.unknown", { code: "NOT-ON-101" }));

    await expect(screen.getByTestId("pick-station-set")).toBeDisabled();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/**
 * order 69 — `warehouse:owner` wants to validate an order's package · status processed · more items than ordered
 * scanned → validate package order → scan refused with the wrong sound · item count stays at the ordered quantity.
 */
export const Order69OneMoreThanOrderedIsRefused: Story = {
  name: "69 · more than ordered: refused, wrong sound, count stays",
  play: async ({ canvasElement }) => {
    const line = DETAIL.items.find((item) => item.productCode === "TOP-01")!;
    const label = await openStation(canvasElement);
    const items = await scanOrderIn(label, FULL_REF, FULL);

    for (let n = 0; n < line.quantity; n += 1) {
      await expect(await toneOf(() => scan(items, line.productCode))).toBe("fulfilled");
    }
    await waitFor(() => expect(screen.getByTestId(`pick-scan-line-${line.id}`)).toHaveAttribute("data-exact", "true"));

    const tone = await toneOf(() => scan(items, line.productCode));
    await expect(tone).toBe("wrong");
    await expect(screen.getByTestId("pick-scan-problem")).toHaveTextContent(tr("picking.scan.over", { name: line.name }));
    await expect(screen.getByTestId(`pick-scan-line-${line.id}`)).toHaveTextContent(`${line.quantity} / ${line.quantity}`);
    await expect(screen.getByTestId(`pick-scan-line-${line.id}`)).toHaveAttribute("data-exact", "true");
  },
};

/**
 * order 73 — `warehouse:owner` wants to validate an order's package · status cancel · the receipt of a cancelled order
 * scanned → validate package order → scan marked, with the wrong sound · no pick page opened.
 */
export const Order73ACancelledOrdersLabelOpensNothing: Story = {
  name: "73 · a cancelled order's label: marked, wrong sound, nothing opens",
  beforeEach: [withSharedLabel("SPX-GONE-73", 104n), withOrderStatus(104n, OrderStatus.CANCEL)],
  play: async ({ canvasElement }) => {
    const label = await openStation(canvasElement);

    const tone = await toneOf(() => scan(label, "SPX-GONE-73"));
    await expect(tone).toBe("wrong");

    // Settled: no order inside the station, and no pick page behind it.
    await new Promise((r) => setTimeout(r, 300));
    await expect(screen.queryByTestId("pick-station-order")).toBeNull();
    await expect(within(canvasElement).queryByTestId("at-pick-order")).toBeNull();

    const result = screen.getByTestId("pick-station-result");
    await waitFor(() => expect(result).toHaveAttribute("data-state", "cancelled"));
    await expect(result).toHaveTextContent(tr("warehouseOrders.scanLabel.cancelledOnly", { code: "SPX-GONE-73", orders: "#104" }));
  },
};

// ── The handover scan (order.md 81, 86, 88) ────────────────────────────────────────────────────────────────────────

/**
 * A HEADER ACTION — its labelled button on a desktop, or a line of the ⋯ menu on a phone (as index.stories.tsx opens it).
 */
async function headerAction(canvasElement: HTMLElement, testId: string) {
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

/** Opens Scan Handover, mass pickup on or off; the dialog. */
async function openHandover(canvasElement: HTMLElement, mass: boolean) {
  await rowOf(canvasElement, 102n);
  await headerAction(canvasElement, "warehouse-orders-handover");
  const dialog = within(await screen.findByTestId("handover-dialog"));
  if (mass) await userEvent.click(dialog.getByText(tr("warehouseOrders.handover.mass")));

  return dialog;
}

const PROCESSED_HERE = 103n; // Dikonfirmasi in the fixtures — still being picked

/**
 * order 81 — `warehouse:owner` wants to hand an order to the courier · status processed · its receipt scanned → hand
 * over order → scan marked error with the wrong sound (and nothing is handed over).
 */
export const Order81AProcessedParcelIsAnError: Story = {
  name: "81 · a processed parcel: error, wrong sound",
  play: async ({ canvasElement }) => {
    const dialog = await openHandover(canvasElement, false);
    const code = resiOf(PROCESSED_HERE);

    const tone = await toneOf(() => scan(dialog.getByTestId("handover-scan"), code));
    await expect(tone).toBe("wrong");

    const entry = dialog.getByTestId(`handover-entry-${code}`);
    await expect(entry).toHaveAttribute("data-state", "wrongStep");
    await expect(entry).toHaveTextContent(tr("warehouseOrders.handover.wrongStep", { step: tr("orders.step.confirm") }));
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/**
 * order 86 — `warehouse:owner` wants to hand an order to the courier · a receipt no order carries, scanned → hand over
 * order → scan marked not found with the wrong sound.
 */
export const Order86AnUnknownReceiptIsNotFound: Story = {
  name: "86 · an unknown receipt: not found, wrong sound",
  play: async ({ canvasElement }) => {
    const dialog = await openHandover(canvasElement, false);

    const tone = await toneOf(() => scan(dialog.getByTestId("handover-scan"), "NO-SUCH-RESI-86"));
    await expect(tone).toBe("wrong");

    const entry = dialog.getByTestId("handover-entry-NO-SUCH-RESI-86");
    await expect(entry).toHaveAttribute("data-state", "notFound");
    await expect(entry).toHaveTextContent(tr("warehouseOrders.handover.notFound"));
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/**
 * order 88 — `warehouse:owner` wants to hand an order to the courier · status processed · bulk handover on · only error
 * scans (the processed parcel, and a label no order carries) → hand over order → cannot hand over.
 */
export const Order88OnlyErrorScansCannotBeHandedOver: Story = {
  name: "88 · mass pickup, only errors: cannot hand over",
  play: async ({ canvasElement }) => {
    const dialog = await openHandover(canvasElement, true);
    const submit = await dialog.findByTestId("handover-submit");

    await scan(dialog.getByTestId("handover-scan"), resiOf(PROCESSED_HERE));
    await waitFor(() =>
      expect(dialog.getByTestId(`handover-entry-${resiOf(PROCESSED_HERE)}`)).toHaveAttribute("data-state", "wrongStep"),
    );
    await scan(dialog.getByTestId("handover-scan"), "NO-SUCH-RESI-88");
    await waitFor(() => expect(dialog.getByTestId("handover-entry-NO-SUCH-RESI-88")).toHaveAttribute("data-state", "notFound"));

    await expect(submit).toBeDisabled();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

// ── Find This Parcel (order.md 91–95) ──────────────────────────────────────────────────────────────────────────────

/** A row's ⋯ (a phone block's, or a desktop row's) → Find This Parcel; the dialog and its scan field. */
async function openFind(canvasElement: HTMLElement, id: bigint) {
  const row = await rowOf(canvasElement, id);
  if (row.dataset.testid === `pick-queue-block-${id}`) {
    await openRowSheet(within(row).getByTestId(`pick-queue-actions-${id}`), `pick-queue-row-menu-${id}`);
  } else {
    await openRowMenu(row, `pick-queue-row-menu-${id}`);
  }

  const item = await screen.findByTestId(`pick-queue-find-${id}`);
  await waitFor(() => expect(item).toBeVisible());
  await userEvent.click(item);

  const dialog = await screen.findByTestId("find-parcel-dialog", {}, { timeout: 5000 });
  await waitFor(() => expect(dialog).toBeVisible());

  return within(dialog);
}

const PACKED_HERE = orders.find((o) => o.id === 105n)!; // Dikemas — the acceptance's *picked*
const SHIPPING_HERE = orders.find((o) => o.id === 106n)!; // Sudah diserahkan — *shipping*
const OTHER_SHIPPING = orders.find((o) => o.id === 108n)!;

/**
 * order 91 — `warehouse:owner` wants to find a parcel in a pile · status picked · 1 order · its label scanned → find
 * parcel → scan shows match with the right sound · order status unchanged (no move asked, the row still Dikemas).
 */
export const Order91ItsOwnLabelIsAMatch: Story = {
  name: "91 · its own label: match, right sound, status unchanged",
  render: () => <AtAll />,
  play: async ({ canvasElement }) => {
    const dialog = await openFind(canvasElement, PACKED_HERE.id);

    const tone = await toneOf(() => scan(dialog.getByTestId("find-parcel-scan"), PACKED_HERE.receiptCode));
    await expect(tone).toBe("fulfilled");
    await expect(dialog.getByTestId("find-parcel-result")).toHaveAttribute("data-match", "true");
    await expect(dialog.getByTestId("find-parcel-result")).toHaveTextContent(tr("warehouseOrders.find.match"));

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("find-parcel-dialog")).toBeNull());
    await expect(statusChangeScenario.calls).toHaveLength(0);
    await expect(within(canvasElement).getByTestId(`pick-queue-status-${PACKED_HERE.id}`)).toHaveAttribute(
      "data-status",
      String(OrderStatus.PACKED),
    );
  },
};

/**
 * order 92 — `warehouse:owner` wants to find a parcel in a pile · status shipping · 1 order · another order's label
 * scanned (108's, handed over too) → find parcel → scan shows not this parcel with the wrong sound.
 */
export const Order92AnotherOrdersLabelIsNotIt: Story = {
  name: "92 · another order's label: not this parcel, wrong sound",
  render: () => <AtAll />,
  play: async ({ canvasElement }) => {
    const dialog = await openFind(canvasElement, SHIPPING_HERE.id);

    const tone = await toneOf(() => scan(dialog.getByTestId("find-parcel-scan"), OTHER_SHIPPING.receiptCode));
    await expect(tone).toBe("wrong");
    await expect(dialog.getByTestId("find-parcel-result")).toHaveAttribute("data-match", "false");
    await expect(dialog.getByTestId("find-parcel-result")).toHaveTextContent(tr("warehouseOrders.find.noMatch"));
  },
};

/**
 * order 93 — `warehouse:owner` wants to find a parcel in a pile · status picked · 1 order · no resi recorded (105 reads
 * an empty `receipt_code`) · its Order ID scanned → find parcel → scan shows match with the right sound.
 */
export const Order93NoResiItsOrderIdIsAMatch: Story = {
  name: "93 · no resi, its Order ID: match, right sound",
  render: () => <AtAll />,
  beforeEach: withSharedLabel("", PACKED_HERE.id),
  play: async ({ canvasElement }) => {
    const dialog = await openFind(canvasElement, PACKED_HERE.id);
    // The given: nothing is recorded to look for but the Order ID.
    await expect(dialog.getByTestId("find-parcel-resi")).toHaveTextContent("—");

    const tone = await toneOf(() => scan(dialog.getByTestId("find-parcel-scan"), PACKED_HERE.orderExternalRefId!));
    await expect(tone).toBe("fulfilled");
    await expect(dialog.getByTestId("find-parcel-result")).toHaveAttribute("data-match", "true");
  },
};

/**
 * order 94 — `warehouse:owner` wants to find a parcel in a pile · status picked · 1 order · resi changed after the label
 * was printed (105 reads SPX-NEW-94 now) · the old label's resi scanned → find parcel → scan shows not this parcel with
 * the wrong sound.
 */
export const Order94TheOldLabelIsNotIt: Story = {
  name: "94 · resi changed, the old label: not this parcel, wrong sound",
  render: () => <AtAll />,
  beforeEach: withSharedLabel("SPX-NEW-94", PACKED_HERE.id),
  play: async ({ canvasElement }) => {
    const dialog = await openFind(canvasElement, PACKED_HERE.id);
    await expect(dialog.getByTestId("find-parcel-resi")).toHaveTextContent("SPX-NEW-94");

    // The fixture's resi is the one printed on the old label.
    const tone = await toneOf(() => scan(dialog.getByTestId("find-parcel-scan"), PACKED_HERE.receiptCode));
    await expect(tone).toBe("wrong");
    await expect(dialog.getByTestId("find-parcel-result")).toHaveAttribute("data-match", "false");
    await expect(dialog.getByTestId("find-parcel-result")).toHaveTextContent(tr("warehouseOrders.find.noMatch"));
  },
};

/** 106 as the list hands it to the dialog, and a TWIN — another live order of its shop under the same Order ID. */
const LOOKED_FOR = create(OrderSchema, {
  id: SHIPPING_HERE.id,
  status: OrderStatus.SHIPPING,
  receiptCode: SHIPPING_HERE.receiptCode,
  orderExternalRefId: SHIPPING_HERE.orderExternalRefId,
});
const TWIN = { receiptCode: OTHER_SHIPPING.receiptCode, orderExternalRefId: SHIPPING_HERE.orderExternalRefId! };

/**
 * order 95 — `warehouse:owner` wants to find a parcel in a pile · status shipping · 2 orders with the same Order ID ·
 * the OTHER order's label scanned (its Order ID barcode) → find parcel (⚠ a risk,
 * `a-same-order-id-matches-another-parcel`) → scan shows match with the right sound. The stub has no knob for a
 * second order under one ref, so the dialog is drawn on its own here, for 106, exactly as the list opens it; the twin
 * is its label. Its resi still tells them apart.
 */
export const Order95ATwinsOrderIdIsAMatch: Story = {
  name: "95 · a twin's Order ID: match, right sound (a risk)",
  render: () => <FindParcelDialog order={LOOKED_FOR} onClose={() => {}} />,
  play: async () => {
    const dialog = within(await screen.findByTestId("find-parcel-dialog", {}, { timeout: 5000 }));
    const field = dialog.getByTestId("find-parcel-scan");

    const tone = await toneOf(() => scan(field, TWIN.orderExternalRefId));
    await expect(tone).toBe("fulfilled");
    await expect(dialog.getByTestId("find-parcel-result")).toHaveAttribute("data-match", "true");
    await expect(dialog.getByTestId("find-parcel-result")).toHaveTextContent(tr("warehouseOrders.find.match"));

    // The twin's resi is not 106's.
    await expect(await toneOf(() => scan(field, TWIN.receiptCode))).toBe("wrong");
    await expect(dialog.getByTestId("find-parcel-result")).toHaveAttribute("data-match", "false");
  },
};
