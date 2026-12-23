import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { moveTheClock } from "../../../../.storybook/heldClock";
import { inboundById, isSettled, settledForStory, settlementKindsOf } from "../../../../.storybook/restockResolutionScenario";
import { takeProblemTagsOff } from "../../../../.storybook/restockTagScenario";
import { CustomShipmentDirection } from "../../../gen/warehouse/inventory/v1/custom_shipment_pb";
import { RestockLogKind } from "../../../gen/warehouse/inventory/v1/restock_request_pb";
import { DESKTOP, PHONE, WAREHOUSE_META, resolutionCalls, typeInto, warehouseAt } from "../../../features/restockResolution/storyKit";
import { formatUnixDateTime } from "../../../lib/datetime";
import { customShipmentScenario } from "../../../../.storybook/customShipmentScenario";
import { layerHears } from "../../../components/chrome/layerStory";
import { A_01_1, confirmAccept, count, place } from "../../../features/receiving/storyReceiving";
import { userEvent } from "../../../lib/userEventStory";

// RESTOK MASUK · INBOUND RESHIPPING PARCELS (backlog #101, live since the-restock-resolutions-prototype-is-accepted). A
// supplier's reshipping is an INBOUND custom shipment the warehouse sees in its incoming list like a restock on its way
// (a-suppliers-reshipping-comes-in-as-a-custom-shipment, 🔄 *"A"*) — asked for with `direction` INBOUND (a warehouse's
// custom-shipment queue stays what it ships): a row per parcel in the tab of its step, its number marked with the kind's icon,
// naming the restock it settles, ticked and printed with the restocks; *Tandai Tiba* (the door charge noted) and *Terima* (the count: what is in the box,
// broken among it, the good units' rack; the charge final) on the row. No seller price anywhere — the server answers none.
//
// The seed: #901 (503's, on its way, 2 Beras by JNE) and #902 (504's, at the door, 15 Gula, Rp 8.000 noted at Tiba).

const Incoming = warehouseAt("/inventories/restock");
const OnItsWay = warehouseAt("/inventories/restock?status=ongoing");

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/List/Reshipping",
  component: Incoming,
  ...WAREHOUSE_META,
  globals: DESKTOP,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function listed(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("inbound-row-901", {}, { timeout: 4000 });
  return canvas;
}

/**
 * The dialog `found` brings up (Tandai Tiba's confirm, Terima's count), once it hears what comes next (`layerHears`): its
 * focus trap moves the focus to its × a frame after it opens, and a charge typed before then lost its keys there (#425).
 */
async function heard(found: Promise<HTMLElement>) {
  const box = await found;
  await layerHears(box);
  return box;
}

/** IN THE INCOMING LIST — the two parcels on top of the restocks, their steps and acts; no seller price on the row. */
export const InTheIncomingList: Story = {
  name: "Incoming list — the reshipping parcels",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    const row901 = within(canvas.getByTestId("inbound-row-901"));
    await expect(row901.getByTestId("inbound-number-901")).toHaveTextContent("#901");
    await expect(row901.getByTestId("inbound-number-901")).toHaveAccessibleName("Reshipping 901");
    await waitFor(() => expect(row901.getByTestId("inbound-for-901")).toHaveTextContent("Restock #503 · Toko Melati"));
    await expect(row901.getByTestId("inbound-status-on_the_way")).toBeVisible();
    await expect(row901.getByTestId("inbound-action-sign-901")).toHaveTextContent("Set Arrived");
    await expect(within(canvas.getByTestId("inbound-row-902")).getByTestId("inbound-action-receive-902")).toHaveTextContent("Count In");
    await expect(canvas.getByTestId("inbound-row-901")).not.toHaveTextContent("65.000");
    await expect(canvas.getByTestId("restock-row-501")).toBeVisible();
    // Asked for as INBOUND — the warehouse sees the parcels coming in only when it asks for them.
    const asked = customShipmentScenario.calls.filter((c) => c.rpc === "CustomShipmentList").at(-1);
    await expect((asked?.req.filter as { direction?: number } | undefined)?.direction).toBe(CustomShipmentDirection.INBOUND);
  },
};

/** THE TABS — a parcel sits in the tab of its step, as a restock box: Dalam Perjalanan holds #901, not #902. */
export const ByItsStep: Story = {
  name: "Tabs — a parcel in the tab of its step",
  render: () => <OnItsWay />,
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await expect(canvas.queryByTestId("inbound-row-902")).toBeNull();
    await userEvent.click(canvas.getByTestId("restock-tab-arrived"));
    await canvas.findByTestId("inbound-row-902", {}, { timeout: 3000 });
    await expect(canvas.queryByTestId("inbound-row-901")).toBeNull();
  },
};

/** TANDAI TIBA — the courier asked Rp 5.000 at the door: noted, kept, the row moves to Tiba and offers Terima. */
export const SignForItWithACharge: Story = {
  name: "Tandai Tiba — with the courier's charge",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await userEvent.click(canvas.getByTestId("inbound-action-sign-901"));
    const dialog = within(await heard(screen.findByRole("alertdialog", {}, { timeout: 3000 })));
    await userEvent.click(dialog.getByTestId("sign-courier-asked-yes"));
    await typeInto(await dialog.findByTestId("sign-courier-charge"), "5000");
    await typeInto(dialog.getByTestId("sign-courier-note"), "COD diminta kurir");
    await userEvent.click(dialog.getByTestId("confirm-action"));

    await waitFor(() => expect(within(canvas.getByTestId("inbound-row-901")).getByTestId("inbound-status-arrived")).toBeVisible());
    await expect(canvas.getByTestId("inbound-action-receive-901")).toBeVisible();
    await expect(resolutionCalls().map((c) => c.rpc)).toEqual(["CustomShipmentArrive"]);
    await expect(resolutionCalls()[0]!.req).toMatchObject({ teamId: 11n, id: 901n, doorCharge: 5000, doorChargeNote: "COD diminta kurir" });
  },
};

/**
 * SET ARRIVED WITH A CHARGE AND NO NOTE (the-couriers-charge-note-is-optional; an-arrival-is-set-arrived): the dialog is
 * *Set Arrived — Reshipping #901*; on Ada the amount alone frees it, and the parcel is set arrived with an empty note.
 */
export const SetArrivedWithAChargeAndNoNote: Story = {
  name: "Set Arrived — a charge with no note",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await userEvent.click(canvas.getByTestId("inbound-action-sign-901"));
    const box = await heard(screen.findByRole("alertdialog", {}, { timeout: 3000 }));
    const dialog = within(box);
    await expect(box).toHaveTextContent("Set Arrived — Reshipping #901");
    await expect(dialog.getByTestId("confirm-action")).toHaveTextContent("Set Arrived");

    await userEvent.click(dialog.getByTestId("sign-courier-asked-yes"));
    await expect(await dialog.findByTestId("confirm-action")).toBeDisabled();
    await typeInto(await dialog.findByTestId("sign-courier-charge"), "5000");
    await waitFor(() => expect(dialog.getByTestId("confirm-action")).toBeEnabled());
    await userEvent.click(dialog.getByTestId("confirm-action"));

    await waitFor(() => expect(within(canvas.getByTestId("inbound-row-901")).getByTestId("inbound-status-arrived")).toBeVisible());
    await expect(resolutionCalls()[0]!.req).toMatchObject({ teamId: 11n, id: 901n, doorCharge: 5000, doorChargeNote: "" });
  },
};

/**
 * TERIMA — #902, on its own page (pages/custom-shipment-accept): the charge opens with Tiba's Rp 8.000; 14 in the box, 1
 * broken → 13 good to a rack, 1 short; counted, the page returns to the list and the row reads Diterima.
 */
export const CountItIn: Story = {
  name: "Terima — good, broken, short; the charge final",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await userEvent.click(canvas.getByTestId("inbound-action-receive-902"));
    const accept = within(canvasElement);
    await accept.findByTestId("inbound-accept-page", {}, { timeout: 4000 });
    await count(canvasElement, 73n, "14", "1");
    await place(canvasElement, 73n, 0, A_01_1);
    await confirmAccept(canvasElement);

    await waitFor(() => expect(within(canvas.getByTestId("inbound-row-902")).getByTestId("inbound-status-received")).toBeVisible());
    await expect(resolutionCalls().map((c) => c.rpc)).toEqual(["CustomShipmentReceive"]);
    await expect(resolutionCalls()[0]!.req).toMatchObject({
      teamId: 11n,
      id: 902n,
      lines: [{ itemId: 90201n, received: 14n, broken: 1n, rackId: 41n }],
      doorCharge: 8000,
      doorChargeNote: "Ongkir COD diminta kurir",
    });
  },
};

/**
 * A SHORT TERIMA REOPENS A SETTLED RESTOCK (🔄 A) — 503 was marked settled; its reshipping #901 comes in 1 of 2: the
 * server lifts the mark and writes the Riwayat's REOPENED row (settled → reopened).
 */
export const AShortCountReopensTheRestock: Story = {
  name: "Terima — short on a settled restock reopens it",
  beforeEach: () => {
    settledForStory(503n);
    takeProblemTagsOff(503n);
  },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await expect(isSettled(503n)).toBe(true);
    // Tiba first (no charge at the door), then Terima.
    await userEvent.click(canvas.getByTestId("inbound-action-sign-901"));
    const sign = within(await heard(screen.findByRole("alertdialog", {}, { timeout: 3000 })));
    await userEvent.click(sign.getByTestId("confirm-action"));
    await userEvent.click(await canvas.findByTestId("inbound-action-receive-901", {}, { timeout: 3000 }));
    await within(canvasElement).findByTestId("inbound-accept-page", {}, { timeout: 4000 });
    await count(canvasElement, 74n, "1");
    await place(canvasElement, 74n, 0, A_01_1);
    await confirmAccept(canvasElement);

    await waitFor(() => expect(within(canvas.getByTestId("inbound-row-901")).getByTestId("inbound-status-received")).toBeVisible());
    await expect(isSettled(503n)).toBe(false);
    await expect(settlementKindsOf(503n).filter((k) => k !== RestockLogKind.RESOLUTION)).toEqual([RestockLogKind.SETTLED, RestockLogKind.REOPENED]);
  },
};

/** ON A PHONE — each parcel a restock's card: a tap picks it, a hold opens it, and its acts are on its page; nothing runs off. */
export const OnAPhone: Story = {
  name: "Phone — the parcels as blocks",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    const card = canvas.getByTestId("inbound-row-902");
    await expect(canvas.queryByTestId("inbound-action-receive-902")).toBeNull();
    await userEvent.click(card);
    await waitFor(() => expect(card).toHaveAttribute("data-picked", "true"));
    await expect(canvas.getByTestId("restock-bulk-count")).toHaveTextContent(/^1 selected$/);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

// PAST THE 6-MONTH LINE a table date drops its clock for its year (a-table-date-is-short-and-every-time-is-wib, 🔄
// 2026-12-12), and the cell gives the full moment back on hover (#403). Today held at 10:00 WIB on 2 Jan 2027: #902 was
// sent last week, inside the line; #901 in June, past it. On the queue's own 7 days — a date window is a restock-only
// filter that leaves the parcels out (`restockOnlyFilter`), and the parcels follow no window. The parcels' dates are set
// here, absolute, on the seed the meta's `beforeEach` just laid.
const SENT_OLD = BigInt(Date.parse("2026-06-14T02:10:00Z") / 1000);
const SENT_LAST_WEEK = BigInt(Date.parse("2026-12-30T03:00:00Z") / 1000);

/** Sent in June reads `14 Jun 2026`, its full moment on hover; sent last week reads `30 Dec 10:00`, nothing on hover. */
export const AnOldParcelGivesItsClockOnHover: Story = {
  name: "A date past 6 months — its year, the clock on hover",
  beforeEach: () => {
    inboundById(901n)!.createdAtUnix = SENT_OLD;
    inboundById(902n)!.createdAtUnix = SENT_LAST_WEEK;

    return moveTheClock("2027-01-02T03:00:00Z");
  },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);

    const old = canvas.getByTestId("inbound-created-901");
    await expect(old).toHaveTextContent(/^14 Jun 2026$/);
    await expect(old).toHaveAttribute("title", formatUnixDateTime(SENT_OLD));
    await expect(formatUnixDateTime(SENT_OLD)).toMatch(/09:10/);

    const recent = canvas.getByTestId("inbound-created-902");
    await expect(recent).toHaveTextContent(/^30 Dec 10:00$/);
    await expect(recent).not.toHaveAttribute("title");
  },
};

/** TICKED AND PRINTED WITH THE RESTOCKS — #902 at the door has labels, #901 on its way has none yet; one run for both. */
export const PrintedWithTheRestocks: Story = {
  name: "Tick and print — with a restock",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    const box = (id: string) => canvas.getByTestId(`restock-pick-${id}`).querySelector("input")!;
    await expect(box("in-902")).toBeEnabled();
    await expect(box("in-901")).toBeDisabled();

    await userEvent.click(box("502"));
    await userEvent.click(box("in-902"));
    await waitFor(() => expect(canvas.getByTestId("restock-bulk-count")).toHaveTextContent(/^2 selected$/));
    await userEvent.click(canvas.getByTestId("restock-print-picked"));

    // The page of labels holds both; only the reshipping is read by itself, and the page says so.
    await waitFor(() => expect(canvas.getByTestId("labels-group-in-902")).toBeVisible(), { timeout: 4000 });
    await expect(canvas.getByTestId("labels-group-502")).toBeVisible();
    await expect(canvas.getByTestId("labels-restock-in-902")).toHaveTextContent("#902");
    await expect(canvas.getByTestId("labels-restock-in-902-count")).toHaveTextContent("15 labels");
    await expect(within(canvas.getByTestId("labels-group-in-902")).getByTestId("labels-arrived-note")).toBeVisible();
    await expect(canvas.getByTestId("not-implemented-summary")).toBeVisible();
  },
};
