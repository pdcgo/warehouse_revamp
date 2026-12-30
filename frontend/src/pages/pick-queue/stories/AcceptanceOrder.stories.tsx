import type { Meta, StoryObj } from "@storybook/react-vite";
import { create } from "@bufbuild/protobuf";
import { expect, screen, waitFor, within } from "storybook/test";

import { orderDetailFor, orders } from "../../../../.storybook/fixtures";
import { asRole, statusChangeScenario, withOrderStatus, withSharedLabel } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { OrderSchema, OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { FindParcelDialog } from "../../../features/picking/FindParcelDialog";
import { countIs } from "../../../features/picking/pickCountStory";
import { listen, soundOf } from "../../../lib/beepStory";
import { drawn } from "../../../lib/drawnStory";
import { userEvent } from "../../../lib/userEventStory";
import { PickQueuePage } from "../index";
import { openHandover, pickUntilShown } from "./kit";
import { AtAll, AtList, FULL, FULL_REF, answered, openStation, resiOf, scanIntoList, scanOnThePage, setUp, summaryOf, tr } from "./pickStationKit";

// THE WAREHOUSE LIST'S `frontend` ACCEPTANCE GIVENS — docs/acceptances/inventory/order.md, the scan rows: the item scan
// (68, 69) and a cancelled order's label (73) from Pindai untuk Ambil — the writer's door since #182 (a monitor keeps Scan
// Label) —, the handover scan (81, 86, 88) and Find This Parcel (91–95). Every given is `warehouse:owner`
// (asRole(WAREHOUSE_OWNER)) in Gudang Pusat (11), the pick station kit's world (./pickStationKit.tsx).
//
// Each scan's sound is heard at the one seam every scan screen plays through (lib/beepStory `listen` / `soundOf`) — which
// file it played, and that it played exactly one. ⚠ Since each-scan-answers-with-its-own-sound there are more than two of
// them: where a then says *the right sound* it is `correct`, and *the wrong sound* is the one that answers that case.
//
// ⚠ Cari Paket is offered on a handed-over order alone (a-handed-over-order-offers-cari-paket), so the givens at *picked*
// (91, 93, 94) are played on one at *shipping* — the dialog and its answers do not read the status.

const meta = {
  title: "Pages/Warehouse/Orders/List/AcceptanceOrder",
  component: PickQueuePage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen" },
  beforeEach: [setUp, asRole(Role.WAREHOUSE_OWNER), listen],
  render: () => <AtList />,
} satisfies Meta<typeof PickQueuePage>;

export default meta;
type Story = StoryObj<typeof meta>;

// ── Pindai untuk Ambil: the package validated (order.md 68, 69, 73) ────────────────────────────────────────────────────

/** 101 as the station reads it — Pengambilan (setUp), three lines. */
const DETAIL = orderDetailFor(FULL)!;

/**
 * Pindai untuk Ambil → 101 in the list → Ambil Pesanan: the pick over the list, where its goods are scanned
 * (the-pick-scan-lists-orders-for-the-pick-page — the station gathers, the pick validates).
 */
async function pickOf101(canvasElement: HTMLElement) {
  await openStation(canvasElement);
  await scanIntoList(FULL_REF);
  await userEvent.click(screen.getByTestId("pick-station-pick"));
  const pick = await screen.findByTestId("order-pick-dialog", {}, { timeout: 5000 });
  await drawn(pick, "pick-scan-line-301");
  await waitFor(() => expect(screen.queryByTestId("pick-station")).toBeNull());

  return within(pick);
}

/**
 * order 68 — `warehouse:owner` wants to validate an order's package · status processed · an item not on the order
 * scanned → validate package order → scan refused with the wrong sound · cannot set picked (no product of it counted,
 * and nothing moves). Scanned in the pick the station's list opened.
 */
export const Order68AnItemNotOnTheOrderIsRefused: Story = {
  name: "68 · an item not on the order: refused, wrong sound",
  play: async ({ canvasElement }) => {
    const pick = await pickOf101(canvasElement);

    await expect(await soundOf(() => scanOnThePage("NOT-ON-101"))).toBe("wrong");
    await waitFor(() => expect(pick.getByTestId("pick-scan-problem")).toHaveTextContent(tr("picking.scan.unknown", { code: "NOT-ON-101" })));

    await countIs(pick.getByTestId("pick-scan-line-301"), 0, 2);
    await expect(pick.queryAllByTestId(/^pick-scan-line-/).filter((line) => line.dataset.have !== "0")).toEqual([]);
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/**
 * order 69 — `warehouse:owner` wants to validate an order's package · status processed · more items than ordered
 * scanned → validate package order → scan refused, with the sound of one already full · item count stays at the ordered
 * quantity.
 */
export const Order69OneMoreThanOrderedIsRefused: Story = {
  name: "69 · more than ordered: refused, its sound, count stays",
  play: async ({ canvasElement }) => {
    const line = DETAIL.items.find((item) => item.productCode === "TOP-01")!;
    const pick = await pickOf101(canvasElement);
    const count = () => pick.getByTestId(`pick-scan-line-${line.productId}`);

    for (let n = 0; n < line.quantity; n += 1) {
      await expect(await soundOf(() => scanOnThePage(line.productCode))).toBe("correct");
    }
    await countIs(count(), line.quantity, line.quantity);

    await expect(await soundOf(() => scanOnThePage(line.productCode))).toBe("fulfilled");
    await waitFor(() => expect(pick.getByTestId("pick-scan-problem")).toHaveTextContent(tr("picking.scan.over", { name: line.name })));
    await countIs(count(), line.quantity, line.quantity);
    await expect(count()).toHaveAttribute("data-exact", "true");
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
    await openStation(canvasElement);
    await expect(await soundOf(() => scanOnThePage("SPX-GONE-73"))).toBe("wrong");

    // Marked: the order it is, at its status, not valid — so there is nothing to pick.
    const row = await answered("SPX-GONE-73", "invalid");
    await expect(row).toHaveTextContent("#104");
    await expect(within(row).getByTestId(`order-status-${OrderStatus.CANCEL}`)).toBeInTheDocument();
    await expect(screen.getByTestId("pick-station-pick")).toBeDisabled();
    await expect(screen.queryByTestId("order-pick-dialog")).toBeNull();
  },
};

// ── The handover scan (order.md 81, 86, 88) ────────────────────────────────────────────────────────────────────────

const PROCESSED_HERE = 103n; // Pengambilan in the fixtures — still being picked
const NEW_HERE = 102n; // on the tab the list opens on (101 is read Pengambilan here)

/**
 * order 81 — `warehouse:owner` wants to hand an order to the courier · status processed · its receipt scanned → hand
 * over order → scan marked error, with the sound of one not packed yet (and nothing is handed over).
 */
export const Order81AProcessedParcelIsAnError: Story = {
  name: "81 · a processed parcel: error, its sound",
  play: async ({ canvasElement }) => {
    const dialog = await openHandover(canvasElement, NEW_HERE);
    const code = resiOf(PROCESSED_HERE);

    await expect(await soundOf(() => scanOnThePage(code))).toBe("notPacked");

    const row = await answered(code, "invalid", "handover");
    await expect(within(row).getByTestId(`order-status-${OrderStatus.PROCESSED}`)).toHaveTextContent(tr("orders.step.confirm"));
    await expect(dialog.getByTestId("handover-submit")).toBeDisabled();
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
    await openHandover(canvasElement, NEW_HERE);
    await expect(await soundOf(() => scanOnThePage("NO-SUCH-RESI-86"))).toBe("wrong");

    const row = await answered("NO-SUCH-RESI-86", "notFound", "handover");
    await expect(row).toHaveTextContent(tr("warehouseOrders.scan.validNone"));
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/**
 * order 88 — `warehouse:owner` wants to hand an order to the courier · status processed · bulk handover on · only error
 * scans (the processed parcel, and a label no order carries) → hand over order → cannot hand over. Bulk is always on
 * now (the-handover-scan-is-always-a-mass).
 */
export const Order88OnlyErrorScansCannotBeHandedOver: Story = {
  name: "88 · only errors: cannot hand over",
  play: async ({ canvasElement }) => {
    const dialog = await openHandover(canvasElement, NEW_HERE);

    await scanIntoList(resiOf(PROCESSED_HERE), "invalid", "handover");
    await scanIntoList("NO-SUCH-RESI-88", "notFound", "handover");

    await expect(summaryOf("handover")).toEqual([2, 0, 1, 1]);
    await expect(dialog.getByTestId("handover-submit")).toBeDisabled();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

// ── Find This Parcel (order.md 91–95) ──────────────────────────────────────────────────────────────────────────────

/** A row's ⋯ → Find Parcel; the dialog. Picked again when the pick comes to nothing under load (#348). */
async function openFind(canvasElement: HTMLElement, id: bigint) {
  const dialog = await pickUntilShown(canvasElement, id, `pick-queue-find-${id}`, "find-parcel-dialog");
  await waitFor(() => expect(dialog).toBeVisible());

  return within(dialog);
}

/** What the dialog's one place says — the parcel, or not this one. */
const says = (dialog: ReturnType<typeof within>, match: boolean) =>
  waitFor(() => expect(dialog.getByTestId("find-parcel-result")).toHaveAttribute("data-match", String(match)));

const SHIPPING_HERE = orders.find((o) => o.id === 106n)!; // Sudah diserahkan — *shipping*
const OTHER_SHIPPING = orders.find((o) => o.id === 108n)!;

/**
 * order 91 — `warehouse:owner` wants to find a parcel in a pile · 1 order · its label scanned → find parcel → scan shows
 * match with the right sound · order status unchanged (no move asked).
 */
export const Order91ItsOwnLabelIsAMatch: Story = {
  name: "91 · its own label: match, right sound, status unchanged",
  render: () => <AtAll />,
  play: async ({ canvasElement }) => {
    const dialog = await openFind(canvasElement, SHIPPING_HERE.id);

    await expect(await soundOf(() => scanOnThePage(SHIPPING_HERE.receiptCode))).toBe("correct");
    await says(dialog, true);
    await expect(dialog.getByTestId("find-parcel-result")).toHaveTextContent(tr("warehouseOrders.find.match"));
    await expect(statusChangeScenario.calls).toHaveLength(0);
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

    await expect(await soundOf(() => scanOnThePage(OTHER_SHIPPING.receiptCode))).toBe("wrong");
    await says(dialog, false);
    await expect(dialog.getByTestId("find-parcel-result")).toHaveTextContent(tr("warehouseOrders.find.noMatch"));
  },
};

/**
 * order 93 — `warehouse:owner` wants to find a parcel in a pile · 1 order · no resi recorded (106 reads an empty
 * `receipt_code`) · its Order ID scanned → find parcel → scan shows match with the right sound.
 */
export const Order93NoResiItsOrderIdIsAMatch: Story = {
  name: "93 · no resi, its Order ID: match, right sound",
  render: () => <AtAll />,
  beforeEach: withSharedLabel("", SHIPPING_HERE.id),
  play: async ({ canvasElement }) => {
    const dialog = await openFind(canvasElement, SHIPPING_HERE.id);
    // The given: nothing is recorded to look for but the Order ID.
    await expect(dialog.queryByTestId("find-parcel-resi")?.textContent ?? "—").toBe("—");

    await expect(await soundOf(() => scanOnThePage(SHIPPING_HERE.orderExternalRefId!))).toBe("correct");
    await says(dialog, true);
  },
};

/**
 * order 94 — `warehouse:owner` wants to find a parcel in a pile · 1 order · resi changed after the label was printed (106
 * reads SPX-NEW-94 now) · the old label's resi scanned → find parcel → scan shows not this parcel with the wrong sound.
 */
export const Order94TheOldLabelIsNotIt: Story = {
  name: "94 · resi changed, the old label: not this parcel, wrong sound",
  render: () => <AtAll />,
  beforeEach: withSharedLabel("SPX-NEW-94", SHIPPING_HERE.id),
  play: async ({ canvasElement }) => {
    const dialog = await openFind(canvasElement, SHIPPING_HERE.id);
    await expect(dialog.getByTestId("find-parcel-resi")).toHaveTextContent("SPX-NEW-94");

    // The fixture's resi is the one printed on the old label.
    await expect(await soundOf(() => scanOnThePage(SHIPPING_HERE.receiptCode))).toBe("wrong");
    await says(dialog, false);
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

    await expect(await soundOf(() => scanOnThePage(TWIN.orderExternalRefId))).toBe("correct");
    await says(dialog, true);
    await expect(dialog.getByTestId("find-parcel-result")).toHaveTextContent(tr("warehouseOrders.find.match"));

    // The twin's resi is not 106's.
    await expect(await soundOf(() => scanOnThePage(TWIN.receiptCode))).toBe("wrong");
    await says(dialog, false);
  },
};
