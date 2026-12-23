import type { Meta, StoryObj } from "@storybook/react-vite";
import { Code, ConnectError } from "@connectrpc/connect";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asAdminTeam } from "../../../../.storybook/sessionScenario";
import { transferProcessedForStory, transferWire } from "../../../../.storybook/warehouseTransferStub";
import { warehouseTransferClient } from "../../../api/clients";
import { layerHasTheFocus } from "../../../components/chrome/layerStory";
import { toastSays } from "../../../components/feedback/toastStory";
import { WarehouseTransferStatus } from "../../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { userEvent } from "../../../lib/userEventStory";
import { EVERY_KIND, WAREHOUSE_META, addByHand, groupsShown, hrefOf, openScan, scan } from "./scanKit";

// PINDAI PAKET ON A DESKTOP (scanned-boxes-sort-themselves-by-status) — the third tab: scan the boxes in front of you, the
// list sorts itself by direction and status, and each status acts on what is ticked in it. A phone's arrangement is
// ./ScanPhone.stories.tsx; what both share is ./scanKit.tsx.
//
// Acceptance — docs/acceptances/inventory/warehouse_transfer.md given 38 (*send several*, `frontend`):
//   *each scan fills the next transfer with no number*                                ← Ship together
//   *same label scanned twice refused on the second transfer*                         ← Ship together
//   *transfer's own number scanned adds it, ticked, under Outgoing - Processed*       ← Scanned by their own numbers, to ship

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/List/Scan",
  ...WAREHOUSE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// ── The list ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** Nothing scanned: the pulse, big, what a scan does, and Manual Input under it — no list, no chips. */
export const NothingScanned: Story = {
  name: "Nothing scanned yet",
  play: async ({ canvasElement }) => {
    const canvas = await openScan(canvasElement);

    const hint = canvas.getByTestId("transfer-scan-hint");
    await expect(hint).toHaveAttribute("data-size", "stage");
    await expect(within(hint).getByTestId("transfer-scan-manual")).toBeVisible();
    await expect(canvas.getByTestId("transfer-scan-total")).toHaveTextContent("0");
    await expect(canvas.queryByTestId("transfer-scan-clear")).toBeNull();
    await expect(canvas.queryByTestId("transfer-scan-filter")).toBeNull();
  },
};

/**
 * EACH SCAN FINDS ITS TRANSFER AND ITS PLACE — by tracking number or by the transfer's own, whichever way it runs. Every
 * status is a card, open; a chip only for one with an act, and no box to tick where there is nothing to do.
 */
export const ScansSortThemselves: Story = {
  name: "Scans sort themselves",
  play: async ({ canvasElement }) => {
    const canvas = await openScan(canvasElement);

    await scan("SCP9988776655");
    await canvas.findByTestId("transfer-scan-row-608");
    await scan("#601");
    await canvas.findByTestId("transfer-scan-row-601");
    await scan("jne7788990011");
    await canvas.findByTestId("transfer-scan-row-603");
    await addByHand(canvas, "609\n602\nJNT5544332211");

    await expect(groupsShown(canvasElement)).toEqual([
      "outgoing-created",
      "outgoing-process",
      "outgoing-shipped",
      "outgoing-arrived",
      "incoming-shipped",
    ]);
    await expect(canvas.getByTestId("transfer-scan-total")).toHaveTextContent("6");
    await expect(canvas.getByTestId("transfer-scan-outgoing")).toHaveTextContent("5");
    await expect(canvas.getByTestId("transfer-scan-incoming")).toHaveTextContent("1");

    const chips = within(canvas.getByTestId("transfer-scan-filter")).getAllByRole("button");
    await expect(chips.map((chip) => chip.textContent)).toEqual(["All6", "Outgoing - Created2", "Outgoing - Processed1", "Incoming - Shipped1"]);

    // A scanned one is ticked; a status with nothing to do says so, with no box.
    await expect(canvas.getByTestId("transfer-scan-row-601")).toHaveAttribute("data-ticked");
    await expect(canvas.getByTestId("transfer-scan-no-act-outgoing-shipped")).toHaveTextContent("Nothing to do at this status.");
    await expect(canvas.queryByTestId("transfer-scan-tick-603")).toBeNull();
    // Named by its courier, its number to copy; with no courier yet, by the warehouse it leaves.
    await waitFor(() => expect(canvas.getByTestId("transfer-scan-name-603")).toHaveTextContent("#603 - JNE"));
    await expect(canvas.getByTestId("transfer-scan-receipt-603")).toHaveTextContent("JNE7788990011");
    await expect(canvas.getByTestId("transfer-scan-name-601")).toHaveTextContent("#601 - Shipment from Gudang Pusat");
    await expect(canvas.getByTestId("transfer-scan-other-608")).toHaveTextContent("From Gudang Cabang");
  },
};

/** A chip shows its status alone; a scan of another status brings them all back, so what was just scanned is seen. */
export const OneStatusAtATime: Story = {
  name: "One status at a time",
  play: async ({ canvasElement }) => {
    const canvas = await openScan(canvasElement);
    await addByHand(canvas, "601\nSCP9988776655");

    await userEvent.click(canvas.getByTestId("transfer-scan-filter-incoming-shipped"));
    await waitFor(() => expect(groupsShown(canvasElement)).toEqual(["incoming-shipped"]));
    await scan("602");
    await canvas.findByTestId("transfer-scan-row-602");
    await expect(groupsShown(canvasElement)).toEqual(["outgoing-created", "outgoing-process", "incoming-shipped"]);
    await expect(canvas.getByTestId("transfer-scan-filter-all")).toHaveAttribute("aria-pressed", "true");
  },
};

/** A label scanned twice is said, and added once; a label of no transfer here is said too. */
export const TwiceOrUnknown: Story = {
  name: "Scanned twice, or not ours",
  play: async ({ canvasElement }) => {
    const canvas = await openScan(canvasElement);

    await scan("SCP9988776655");
    await canvas.findByTestId("transfer-scan-row-608");
    await scan("SCP9988776655");
    await toastSays("#608 already in the list.");
    await scan("XX123");
    await toastSays("XX123 is none of this warehouse's transfers.");
    await expect(canvas.getByTestId("transfer-scan-total")).toHaveTextContent("1");
  },
};

/** MANUAL INPUT takes many at once, a line each; the lines not found stay in the field, and it stays open. */
export const ManualInput: Story = {
  name: "Manual input, a line each",
  play: async ({ canvasElement }) => {
    const canvas = await openScan(canvasElement);

    await userEvent.click(canvas.getByTestId("transfer-scan-manual"));
    const field = await screen.findByTestId<HTMLTextAreaElement>("transfer-manual-text");
    await layerHasTheFocus(field);
    await expect(screen.getByTestId("transfer-manual-add")).toBeDisabled();
    await userEvent.paste("601\nXX123\n\n#609\n601\n999");
    await waitFor(() => expect(screen.getByTestId("transfer-manual-add")).toHaveTextContent("Add 4"));
    await userEvent.click(screen.getByTestId("transfer-manual-add"));

    await waitFor(() => expect(field).toHaveValue("XX123\n999"));
    await expect(screen.getByTestId("transfer-manual-added")).toHaveTextContent("2 transfers added.");
    await expect(screen.getByTestId("transfer-manual-left")).toHaveTextContent("2 lines are none of this warehouse's transfers.");
    await expect(canvas.getByTestId("transfer-scan-total")).toHaveTextContent("2");
  },
};

/** The list outlasts a look at the other tabs, and is emptied only by its button, which asks first. */
export const KeptThenEmptied: Story = {
  name: "Kept across the tabs, then emptied",
  play: async ({ canvasElement }) => {
    const canvas = await openScan(canvasElement);
    await addByHand(canvas, "601\n609");

    await userEvent.click(canvas.getByTestId("transfer-direction-outgoing"));
    await canvas.findByTestId("transfer-row-601", {}, { timeout: 4000 });
    await userEvent.click(canvas.getByTestId("transfer-direction-scan"));
    await canvas.findByTestId("transfer-scan-row-609");

    await userEvent.click(canvas.getByTestId("transfer-scan-clear"));
    await waitFor(() => expect(screen.getByTestId("confirm-action")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(screen.getByTestId("confirm-action"));
    await waitFor(() => expect(canvas.getByTestId("transfer-scan-hint")).toHaveAttribute("data-size", "stage"));
    await expect(transferWire(601n).status).toBe(WarehouseTransferStatus.CREATED);
  },
};

/** The tab only acts, so a monitor has none. */
export const AMonitorHasNoScan: Story = {
  name: "Monitor — no scan",
  beforeEach: () => asAdminTeam()(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("transfer-row-601", {}, { timeout: 4000 });
    await expect(canvas.queryByTestId("transfer-direction-scan")).toBeNull();
  },
};

// ── The acts ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** THE ACT TAKES WHAT IS TICKED — Pick opens their one pick list in a new tab, so the scanned list stays. */
export const PickInANewTab: Story = {
  name: "Pick opens a new tab",
  play: async ({ canvasElement }) => {
    const canvas = await openScan(canvasElement);
    await addByHand(canvas, EVERY_KIND);
    const act = () => canvas.getByTestId("transfer-scan-act-outgoing-created");

    await expect(act()).toHaveAttribute("target", "_blank");
    await expect(hrefOf(act())).toBe("/inventories/transfer/pick?ids=601,609");
    // A click anywhere on the row lets it go.
    await userEvent.click(canvas.getByTestId("transfer-scan-row-601"));
    await waitFor(() => expect(hrefOf(act())).toBe("/inventories/transfer/pick?ids=609"));
    // The status's own box takes them all, then lets them all go.
    await userEvent.click(canvas.getByTestId("transfer-scan-all-outgoing-created"));
    await waitFor(() => expect(hrefOf(act())).toBe("/inventories/transfer/pick?ids=601,609"));
    await userEvent.click(canvas.getByTestId("transfer-scan-all-outgoing-created"));
    await waitFor(() => expect(act()).toBeDisabled());
  },
};

const threeToShip = () => {
  WAREHOUSE_META.beforeEach();
  transferProcessedForStory(601n);
  transferProcessedForStory(609n);
};

async function openShip(canvasElement: HTMLElement) {
  const canvas = await openScan(canvasElement);
  await addByHand(canvas, "601\n602\n609");
  await userEvent.click(canvas.getByTestId("transfer-scan-act-outgoing-process"));
  await screen.findByTestId("scanned-boxes");
  return canvas;
}

const step = (id: string) => screen.getByTestId(`scanned-box-step-${id}`);

/**
 * SHIP TOGETHER — a number per box, the first field ready for the gun, whose Enter goes to the next; one number twice is refused.
 * Acceptance: docs/acceptances/inventory/warehouse_transfer.md given 38 — *each scan fills the next transfer with no number*
 * and *same label scanned twice refused on the second transfer*.
 */
export const ShipTogether: Story = {
  name: "Ship together",
  beforeEach: threeToShip,
  play: async ({ canvasElement }) => {
    const canvas = await openShip(canvasElement);

    await layerHasTheFocus(screen.getByTestId("ship-scan-number-601"));
    await userEvent.keyboard("JNE0001{Enter}", { delay: null });
    await waitFor(() => expect(screen.getByTestId("ship-scan-number-602")).toHaveFocus());
    await userEvent.keyboard("JNE0001", { delay: null });
    await expect(await screen.findByTestId("ship-scan-same-602")).toHaveTextContent("The same number as #601.");
    await expect(screen.getByTestId("confirm-action")).toBeDisabled();

    await userEvent.clear(screen.getByTestId("ship-scan-number-602"));
    await userEvent.type(screen.getByTestId("ship-scan-number-602"), "JNE0002", { delay: null });
    await waitFor(() => expect(screen.getByTestId("confirm-action")).toBeEnabled());
    await expect(step("609")).toHaveTextContent("Waiting");
    await userEvent.click(screen.getByTestId("confirm-action"));

    await toastSays("3 transfers shipped");
    await expect(transferWire(601n).receipt).toBe("JNE0001");
    await expect(transferWire(602n).receipt).toBe("JNE0002");
    // The number is optional, as on one transfer.
    await expect(transferWire(609n).status).toBe(WarehouseTransferStatus.SHIPPED);
    await waitFor(() => expect(screen.queryByTestId("scanned-boxes")).toBeNull(), { timeout: 5000 });
    await waitFor(() => expect(groupsShown(canvasElement)).toEqual(["outgoing-shipped"]));
    await expect(canvas.queryByTestId("transfer-scan-filter")).toBeNull();
  },
};

/**
 * NO LABEL YET, SO A BOX IS SCANNED BY ITS OWN NUMBER — three processed ones, each found and ticked under Outgoing -
 * Processed, so Ship takes all three (its circle counts them); the same one again is said and added once. Ship then
 * opens with the first box's field ready for the gun.
 * Acceptance: docs/acceptances/inventory/warehouse_transfer.md given 38 — *transfer's own number scanned adds it, ticked,
 * under Outgoing - Processed*.
 */
export const ScannedByTheirOwnNumbers: Story = {
  name: "Scanned by their own numbers, to ship",
  beforeEach: threeToShip,
  play: async ({ canvasElement }) => {
    const canvas = await openScan(canvasElement);

    await scan("601");
    await canvas.findByTestId("transfer-scan-row-601");
    await scan("#602");
    await canvas.findByTestId("transfer-scan-row-602");
    await scan("609");
    await canvas.findByTestId("transfer-scan-row-609");
    await scan("#602");
    await toastSays("#602 already in the list.");

    await expect(groupsShown(canvasElement)).toEqual(["outgoing-process"]);
    await expect(canvas.getByTestId("transfer-scan-total")).toHaveTextContent("3");
    for (const id of ["601", "602", "609"]) {
      await expect(canvas.getByTestId(`transfer-scan-row-${id}`)).toHaveAttribute("data-ticked");
    }
    await expect(canvas.getByTestId("transfer-scan-act-outgoing-process-count")).toHaveTextContent("3");

    await userEvent.click(canvas.getByTestId("transfer-scan-act-outgoing-process"));
    await layerHasTheFocus(await screen.findByTestId("ship-scan-number-601"));
    await expect(screen.getByTestId("scanned-boxes").querySelectorAll("[data-testid^='ship-scan-number-']")).toHaveLength(3);
  },
};

/** ONE REFUSED: the others left, the dialog stays with the reason on its card, and the same button tries it again. */
let refusing = true;
export const OneRefused: Story = {
  name: "One refused, then tried again",
  beforeEach: () => {
    threeToShip();
    refusing = true;
    const real = warehouseTransferClient.warehouseTransferShip;
    const spy = spyOn(warehouseTransferClient, "warehouseTransferShip").mockImplementation(async (req, options) => {
      if (refusing && req.transferId === 602n) throw new ConnectError("already shipped by a colleague", Code.FailedPrecondition);
      return real(req, options);
    });
    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    await openShip(canvasElement);
    await layerHasTheFocus(screen.getByTestId("ship-scan-number-601"));

    await userEvent.click(screen.getByTestId("confirm-action"));
    await waitFor(() => expect(screen.getByTestId("scanned-box-failed-602")).toHaveTextContent("already shipped by a colleague"));
    await waitFor(() => expect(step("609")).toHaveTextContent("Done"));
    await expect(step("602")).toHaveTextContent("Failed");
    await toastSays("2 transfers shipped");
    await toastSays("Could not ship the transfer");
    await expect(screen.getByTestId("scanned-boxes")).toBeVisible();

    refusing = false;
    await waitFor(() => expect(screen.getByTestId("confirm-action")).toBeEnabled());
    await userEvent.click(screen.getByTestId("confirm-action"));
    await toastSays("1 transfer shipped");
    await waitFor(() => expect(screen.queryByTestId("scanned-boxes")).toBeNull(), { timeout: 5000 });
    await expect(transferWire(602n).status).toBe(WarehouseTransferStatus.SHIPPED);
  },
};

/** SET ARRIVED — each box named by who sent it and its number, then signed for; its transfer moves to the next status by itself. */
export const SetArrived: Story = {
  name: "Set arrived",
  play: async ({ canvasElement }) => {
    const canvas = await openScan(canvasElement);
    await scan("SCP9988776655");
    await userEvent.click(await canvas.findByTestId("transfer-scan-act-incoming-shipped"));

    const box = await screen.findByTestId("scanned-box-608");
    await waitFor(() => expect(box).toHaveTextContent("From Gudang Cabang"));
    await expect(within(box).getByTestId("scanned-box-receipt-608")).toHaveTextContent("SCP9988776655");
    await waitFor(() => expect(screen.getByTestId("confirm-action")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(screen.getByTestId("confirm-action"));
    await toastSays("1 transfer set arrived");
    await expect(transferWire(608n).status).toBe(WarehouseTransferStatus.ARRIVED);
    await waitFor(() => expect(groupsShown(canvasElement)).toEqual(["incoming-arrived"]), { timeout: 5000 });
  },
};

/**
 * ACCEPT IS EACH BOX'S OWN FORM — every line is counted and put on a rack, so several open one by one from a list, each in a
 * new tab; a single one opens straight away. Their labels print together.
 */
export const AcceptOneByOne: Story = {
  name: "Accept, each in its tab",
  beforeEach: () => {
    WAREHOUSE_META.beforeEach();
    asTeam(14n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await openScan(canvasElement, "transfer-direction-scan");
    await addByHand(canvas, "604\n605");

    await expect(hrefOf(canvas.getByTestId("transfer-scan-act-incoming-arrived"))).toBe("/inventories/transfer/604/accept");
    await expect(hrefOf(canvas.getByTestId("transfer-scan-print-incoming-arrived"))).toBe("/inventories/transfer/labels?ids=604");
    // Counted in: only its labels are left.
    await expect(hrefOf(canvas.getByTestId("transfer-scan-act-incoming-accepted"))).toBe("/inventories/transfer/labels?ids=605");

    await scan("JNE7788990011");
    await userEvent.click(await canvas.findByTestId("transfer-scan-act-incoming-shipped"));
    await waitFor(() => expect(screen.getByTestId("confirm-action")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(screen.getByTestId("confirm-action"));
    await waitFor(() => expect(canvas.getByTestId("transfer-scan-act-incoming-arrived")).toHaveTextContent("Accept 2"), { timeout: 5000 });
    await waitFor(() => expect(screen.queryByTestId("scanned-boxes")).toBeNull(), { timeout: 5000 });
    await userEvent.click(canvas.getByTestId("transfer-scan-act-incoming-arrived"));
    const dialog = await screen.findByTestId("transfer-scan-accept");
    await expect(dialog).toHaveTextContent("Accept 2 Transfers");
    await expect(hrefOf(within(dialog).getByTestId("transfer-scan-accept-603"))).toBe("/inventories/transfer/603/accept");
    await expect(within(dialog).getByTestId("transfer-scan-accept-604")).toHaveAttribute("target", "_blank");
  },
};
