import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, screen, waitFor, within } from "storybook/test";

import { asAdminTeam, statusChangeScenario, withOrderStatus, withSharedLabel } from "../../../../.storybook/sessionScenario";
import { layerHears } from "../../../components/chrome/layerStory";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { countIs } from "../../../features/picking/pickCountStory";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { heard, listen, soundOf } from "../../../lib/beepStory";
import { drawn } from "../../../lib/drawnStory";
import { userEvent } from "../../../lib/userEventStory";
import { PickQueuePage } from "../index";
import { AtAll, FULL, WAREHOUSE, openStation, resiOf, rowOf, scanIntoList, scanOnThePage, setUp } from "./pickStationKit";

// VALIDASI (validasi-scans-one-orders-products) — one order of Pengambilan or Pengemasan, its products scanned one by one;
// the last one counted, it is Selesai dikemas by itself. Opened from the row's status popup, its ⋯, or by a resi scanned on
// the page with nothing open over it. On Semua, 101 read Pengambilan with three products (./pickStationKit.tsx); 103 has one,
// KPH-M.
//
//   | story                       | what it pins                                                                    |
//   | --------------------------- | ------------------------------------------------------------------------------- |
//   | FromTheStatusPopup          | what it says; the one product scanned moves it, and it closes                   |
//   | CountedByTheScannerAlone    | no − + and no Fill; a wrong code and one too many are refused; one move, at the end |
//   | FromPengemasanToo           | an order Pengemasan is validated the same                                       |
//   | RefusedItWaits              | moved by somebody else meanwhile: why, and Try Again                            |
//   | NoLongerToValidate          | handed over since the list was read: it says so, nothing to scan                |
//   | OnlyItsCrossClosesIt        | not Esc, not a click outside, not a scanner's Enter                              |
//   | AResiScannedOnThePage       | opens that order's                                                              |
//   | AResiItCannotOpen           | another status, none, several: a sound and why — nothing opens                  |
//   | AnOpenDialogKeepsTheScanner | a scan belongs to what is open over the list                                    |
//   | AMonitorScansNothing        | a team that only reads has no page scan                                         |
//   | OnAPhone                    | the whole screen, nothing past the edge                                         |

const meta = {
  title: "Pages/Warehouse/Orders/List/Validate",
  component: PickQueuePage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen", viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: [setUp, listen, () => toaster.remove()],
  render: () => <AtAll />,
} satisfies Meta<typeof PickQueuePage>;

export default meta;
type Story = StoryObj<typeof meta>;

const ONE = 103n; // SP-2409-8852, Pengambilan, KPH-M ×1
const ONE_REF = "SP-2409-8852";
const PENDING = 102n;

/** The dialog, its products drawn. */
async function validating() {
  const dialog = await screen.findByTestId("order-validate-dialog", {}, { timeout: 5000 });
  await layerHears(dialog);
  await drawn(dialog, "order-validate-scan-hint");

  return within(dialog);
}

/** Opens an order's Validasi from its row's status popup. */
async function openFromRow(canvasElement: HTMLElement, id: bigint) {
  await rowOf(canvasElement, id);
  await userEvent.click(within(canvasElement).getByTestId(`pick-queue-status-${id}`));
  const box = await screen.findByTestId(`pick-queue-status-validate-${id}`);
  await waitFor(() => expect(box).toBeVisible());
  await userEvent.click(box);
}

const closed = () => waitFor(() => expect(screen.queryByTestId("order-validate-dialog")).toBeNull(), { timeout: 5000 });

/** FROM THE STATUS POPUP — what it will do said first, the order's card, its progress; its one product scanned, it is packed. */
export const FromTheStatusPopup: Story = {
  name: "From the status popup, packed by itself",
  play: async ({ canvasElement }) => {
    await openFromRow(canvasElement, ONE);
    const dialog = await validating();
    await expect(dialog.getByRole("heading", { name: `Validate #${ONE}` })).toBeInTheDocument();
    await expect(dialog.getByTestId("order-validate-note")).toHaveTextContent(/moves by itself from Picking to Packed\.$/);
    await expect(dialog.getByTestId("order-validate-identity")).toHaveTextContent(resiOf(ONE));
    await countIs(dialog.getByTestId("pick-scan-line-301"), 0, 1);
    await expect(statusChangeScenario.calls).toHaveLength(0);

    await scanOnThePage("KPH-M");
    await waitFor(() => expect(statusChangeScenario.calls).toEqual([{ teamId: WAREHOUSE, orderIds: [ONE], to: OrderStatus.PACKED }]));
    await toastSays(`${ONE_REF} validated, now Packed`);
    await closed();
    await waitFor(
      () => expect(within(canvasElement).getByTestId(`pick-queue-status-${ONE}`)).toHaveAttribute("data-status", String(OrderStatus.PACKED)),
      { timeout: 5000 },
    );
  },
};

/**
 * COUNTED BY THE SCANNER ALONE — no − + and no Fill on a product. A code of none of its products is refused, and one more
 * than asked too; nothing is sent until the last product is counted, and then once.
 */
export const CountedByTheScannerAlone: Story = {
  name: "Counted by the scanner alone",
  play: async ({ canvasElement }) => {
    await openFromRow(canvasElement, FULL);
    const dialog = await validating();
    for (const id of ["301", "302", "303"]) {
      await expect(dialog.getByTestId(`pick-line-${id}`)).toBeInTheDocument();
      for (const part of ["inc", "dec", "fill"]) await expect(dialog.queryByTestId(`pick-line-${part}-${id}`)).toBeNull();
    }

    await expect(await soundOf(() => scanOnThePage("NOT-ON-101"))).toBe("wrong");
    await waitFor(() => expect(dialog.getByTestId("pick-scan-problem")).toHaveTextContent("NOT-ON-101"));

    for (const code of ["KPP-L", "KPH-M", "KPH-M"]) await scanOnThePage(code);
    await countIs(dialog.getByTestId("pick-scan-line-301"), 2, 2);
    await expect(await soundOf(() => scanOnThePage("KPH-M"))).toBe("fulfilled");
    await countIs(dialog.getByTestId("pick-scan-line-301"), 2, 2);
    await expect(statusChangeScenario.calls).toHaveLength(0);

    await scanOnThePage("TOP-01");
    await closed();
    await expect(statusChangeScenario.calls).toEqual([{ teamId: WAREHOUSE, orderIds: [FULL], to: OrderStatus.PACKED }]);
  },
};

/** AN ORDER PENGEMASAN IS VALIDATED TOO — for one whose goods should be checked again at the table. */
export const FromPengemasanToo: Story = {
  name: "From Packing too",
  beforeEach: withOrderStatus(ONE, OrderStatus.PICKED),
  play: async ({ canvasElement }) => {
    await openFromRow(canvasElement, ONE);
    await expect((await validating()).getByTestId("order-validate-note")).toHaveTextContent(/from Packing to Packed\.$/);
    await scanOnThePage("KPH-M");
    await closed();
    await expect(statusChangeScenario.calls).toHaveLength(1);
  },
};

/**
 * REFUSED, IT WAITS — somebody else moved the order while it was being counted: why, in the scan's place, and Try Again; the
 * count stays, and trying again goes through, the person knowing now where the order was.
 */
export const RefusedItWaits: Story = {
  name: "Refused — it says why and waits",
  play: async ({ canvasElement }) => {
    await openFromRow(canvasElement, ONE);
    const dialog = await validating();
    withOrderStatus(ONE, OrderStatus.PICKED)();
    await scanOnThePage("KPH-M");

    const refused = await dialog.findByTestId("order-validate-refused", {}, { timeout: 5000 });
    await expect(refused).toHaveTextContent(`${ONE_REF} could not be marked packed`);
    await expect(refused).toHaveTextContent("now Packing — it changed since you opened it");
    await expect(dialog.queryByTestId("order-validate-scan-hint")).toBeNull();
    await countIs(dialog.getByTestId("pick-scan-line-301"), 1, 1);
    await expect(heard.at(-1)).toBe("checkError");

    await userEvent.click(dialog.getByTestId("order-validate-again"));
    await closed();
    await expect(statusChangeScenario.calls).toHaveLength(2);
  },
};

/** HANDED OVER SINCE THE LIST WAS READ — it says where the order is and which ones are validated; nothing to scan. */
export const NoLongerToValidate: Story = {
  name: "No longer to validate",
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, ONE);
    withOrderStatus(ONE, OrderStatus.SHIPPING)();
    await openFromRow(canvasElement, ONE);

    const notNow = await screen.findByTestId("order-validate-not-now", {}, { timeout: 5000 });
    await expect(notNow).toHaveTextContent(`#${ONE} cannot be validated`);
    await expect(notNow).toHaveTextContent("It is Handed over now. Only Picking / Packing orders are validated.");
    await expect(screen.queryByTestId("order-validate-scan-hint")).toBeNull();
  },
};

/** ONLY ITS ✕ CLOSES IT — Esc, a click outside and a stray Enter leave it, and the count, where they are. */
export const OnlyItsCrossClosesIt: Story = {
  name: "Only its ✕ closes it",
  play: async ({ canvasElement }) => {
    await openFromRow(canvasElement, FULL);
    const dialog = await validating();
    await scanOnThePage("KPH-M");
    await countIs(dialog.getByTestId("pick-scan-line-301"), 1, 2);

    await userEvent.keyboard("{Escape}{Enter}");
    const outside = screen.getByTestId("order-validate-dialog").parentElement!;
    await fireEvent.pointerDown(outside, { button: 0 });
    await fireEvent.click(outside);
    await new Promise((r) => setTimeout(r, 300));
    await countIs(dialog.getByTestId("pick-scan-line-301"), 1, 2);

    await userEvent.click(dialog.getByTestId("order-validate-close"));
    await closed();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/** A RESI SCANNED ON THE PAGE, nothing open over it, opens that order's Validasi — then its products are what is scanned. */
export const AResiScannedOnThePage: Story = {
  name: "A resi scanned on the page opens it",
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, ONE);
    await expect(await soundOf(() => scanOnThePage(resiOf(ONE)))).toBe("correct");
    const dialog = await validating();
    await expect(dialog.getByRole("heading", { name: `Validate #${ONE}` })).toBeInTheDocument();

    // The gun read the resi twice: this order is open already.
    await expect(await soundOf(() => scanOnThePage(resiOf(ONE)))).toBe("fulfilled");
    await scanOnThePage("KPH-M");
    await closed();
    await expect(statusChangeScenario.calls).toHaveLength(1);
  },
};

/** A RESI IT CANNOT OPEN — an order at another status, no order, several on one label: a sound and why; nothing opens. */
export const AResiItCannotOpen: Story = {
  name: "A resi it cannot open says why",
  beforeEach: withSharedLabel("SPX-TWIN-5", 103n, 104n),
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, PENDING);
    await expect(await soundOf(() => scanOnThePage(resiOf(PENDING)))).toBe("checkError");
    await toastSays(`#${PENDING} cannot be validated`);
    await expect(await soundOf(() => scanOnThePage("NO-SUCH-LABEL"))).toBe("wrong");
    await toastSays("No order of this warehouse carries NO-SUCH-LABEL.");
    await expect(await soundOf(() => scanOnThePage("SPX-TWIN-5"))).toBe("checkError");
    await toastSays(/^Several orders carry SPX-TWIN-5/);
    await expect(screen.queryByTestId("order-validate-dialog")).toBeNull();
  },
};

/** WHAT IS OPEN OVER THE LIST KEEPS THE SCANNER — a resi scanned into Pindai untuk Ambil is a row of it, and opens no Validasi. */
export const AnOpenDialogKeepsTheScanner: Story = {
  name: "An open dialog keeps the scanner",
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, ONE);
    await openStation(canvasElement);
    await scanIntoList(resiOf(ONE));
    await new Promise((r) => setTimeout(r, 300));
    await expect(screen.queryByTestId("order-validate-dialog")).toBeNull();
    await expect(heard).toEqual(["correct"]);
  },
};

/** A MONITORING TEAM ONLY READS — a resi scanned on its page does nothing. */
export const AMonitorScansNothing: Story = {
  name: "A monitor's page hears no scan",
  beforeEach: () => {
    asAdminTeam()();
    setUp();
  },
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, ONE);
    await scanOnThePage(resiOf(ONE));
    await new Promise((r) => setTimeout(r, 500));
    await expect(heard).toHaveLength(0);
    await expect(screen.queryByTestId("order-validate-dialog")).toBeNull();
  },
};

/** ON A PHONE it is the whole screen, and nothing in it runs past the edge. */
export const OnAPhone: Story = {
  name: "On a phone",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, FULL);
    await scanOnThePage(resiOf(FULL));
    await validating();
    const dialog = screen.getByTestId("order-validate-dialog");
    await waitFor(() => expect(Math.round(dialog.getBoundingClientRect().width)).toBe(window.innerWidth));
    await expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth);
  },
};
