import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { keepStatusMoves, statusChangeScenario, withOrderStatus } from "../../../../.storybook/sessionScenario";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { listen, soundOf } from "../../../lib/beepStory";
import { userEvent } from "../../../lib/userEventStory";
import { LIST_META, WAREHOUSE, openPackScan } from "./kit";
import { answered, listedCodes, pickListTab, resiOf, scanIntoList, scanOnThePage, summaryOf, typeIntoList } from "./pickStationKit";

// THE WAREHOUSE'S ORDER LIST — Pindai untuk Kemas, the packing table's scan (picked-stands-between-confirmed-and-packed):
// each packed parcel's resi scanned, then all of them marked Selesai dikemas in one go. Their goods were scanned at the
// racks, so only the label is. Its table, summary, tabs and Input Manual are Pindai untuk Ambil's (./PickStation.stories.tsx),
// its batch Pindai untuk Diserahkan's (./Handover.stories.tsx); here is what this one takes.
//
// 104 and 105 are read Pengemasan; 103 is Pengambilan, 111 Selesai dikemas, 106 Sudah diserahkan.

const meta = {
  title: "Pages/Warehouse/Orders/List/PackScan",
  ...LIST_META,
  beforeEach: [
    LIST_META.beforeEach,
    keepStatusMoves,
    withOrderStatus(104n, OrderStatus.PICKED),
    withOrderStatus(105n, OrderStatus.PICKED),
    listen,
    () => toaster.remove(),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const scanned = (id: bigint, outcome: "valid" | "invalid" = "valid") => scanIntoList(resiOf(id), outcome, "pack-scan");

/** IT HEARS THE SCANNER WITH NO FIELD — its own title and words; the first scan makes the table, and the button counts. */
export const TheScannerIsHeardWithNoField: Story = {
  name: "The scanner is heard with no field",
  play: async ({ canvasElement }) => {
    const dialog = await openPackScan(canvasElement);
    await expect(dialog.getByRole("heading")).toHaveTextContent("Scan to Pack");
    await expect(dialog.queryByRole("textbox")).toBeNull();
    await expect(dialog.getByTestId("pack-scan-scan-hint")).toHaveTextContent("Scan the label of each parcel you have packed");
    await expect(dialog.getByTestId("pack-scan-submit")).toBeDisabled();

    await scanned(105n);
    await expect(dialog.getByTestId("pack-scan-submit")).toHaveTextContent("Pack 1");
    await expect(dialog.getByTestId("pack-scan-valid-note")).toHaveTextContent("Packing");
    await expect(dialog.queryByTestId("pack-scan-scan-hint")).toBeNull();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/** THE VALID ONES ARE PACKED IN ONE GO — an order whose goods are not taken yet is a row, not valid, and stays. */
export const ItPacksThePickedOnes: Story = {
  name: "It packs the picked ones",
  play: async ({ canvasElement }) => {
    const dialog = await openPackScan(canvasElement);
    await typeIntoList([104n, 105n, 103n].map(resiOf), "pack-scan");
    await waitFor(() => expect(summaryOf("pack-scan")).toEqual([3, 2, 1, 0]), { timeout: 5000 });
    await expect([...listedCodes("pack-scan")].sort()).toEqual([resiOf(104n), resiOf(105n)].sort());

    await userEvent.click(dialog.getByTestId("pack-scan-submit"));
    await toastSays("2 parcels packed");
    await expect(statusChangeScenario.calls).toHaveLength(1);
    await expect(statusChangeScenario.calls[0]).toEqual(expect.objectContaining({ teamId: WAREHOUSE.id, to: OrderStatus.PACKED }));
    await expect([...statusChangeScenario.calls[0]!.orderIds].sort()).toEqual([104n, 105n]);

    // They stay on the list at their new status, and are not offered again.
    const row = await answered(resiOf(105n), "valid", "pack-scan");
    await waitFor(() => expect(within(row).getByText("Packed")).toBeVisible());
    await waitFor(() => expect(dialog.getByTestId("pack-scan-submit")).toBeDisabled());
  },
};

/**
 * A SOUND SAYS WHERE A PARCEL IS (each-scan-answers-with-its-own-sound) — Pengemasan: correct; scanned again, or packed
 * already: fulfilled; its goods not taken yet: check; with the courier: on the way; coming back: returned; cancelled and
 * not found: wrong.
 */
export const EachParcelHasItsSound: Story = {
  name: "Each parcel has its sound",
  beforeEach: [withOrderStatus(102n, OrderStatus.RETURN), withOrderStatus(110n, OrderStatus.CANCEL)],
  play: async ({ canvasElement }) => {
    await openPackScan(canvasElement);
    const heardOn = (code: string) => soundOf(() => scanOnThePage(code));

    await expect(await heardOn(resiOf(105n))).toBe("correct");
    await expect(await heardOn(resiOf(105n))).toBe("fulfilled");
    await expect(await heardOn(resiOf(111n))).toBe("fulfilled");
    await expect(await heardOn(resiOf(103n))).toBe("checkError");
    await expect(await heardOn(resiOf(106n))).toBe("onTheWay");
    await expect(await heardOn(resiOf(102n))).toBe("returned");
    await expect(await heardOn(resiOf(110n))).toBe("wrong");
    await expect(await heardOn("NO-SUCH-LABEL")).toBe("wrong");
  },
};

/** ONE SENT BACK MEANWHILE IS NOT PACKED — the batch says each order's status as it was scanned; the others go through. */
export const OneSentBackMeanwhileStays: Story = {
  name: "One sent back meanwhile stays",
  play: async ({ canvasElement }) => {
    const dialog = await openPackScan(canvasElement);
    await scanned(104n);
    await scanned(105n);

    withOrderStatus(105n, OrderStatus.PENDING)();
    await expect(await soundOf(() => userEvent.click(dialog.getByTestId("pack-scan-submit")))).toBe("checkError");
    await toastSays("1 parcel packed");
    await waitFor(() => expect(summaryOf("pack-scan")).toEqual([2, 1, 1, 0]));
    await pickListTab("invalid", "pack-scan");
    await expect(within(await answered(resiOf(105n), "invalid", "pack-scan")).getByText("To confirm")).toBeVisible();
  },
};

/** ON A PHONE the header's ⋯ opens it, full screen, and nothing in it runs past the edge. */
export const OnAPhone: Story = {
  name: "On a phone",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const dialog = await openPackScan(canvasElement);
    await scanned(105n);
    const list = dialog.getByTestId("pack-scan-entries");
    await expect(list.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
