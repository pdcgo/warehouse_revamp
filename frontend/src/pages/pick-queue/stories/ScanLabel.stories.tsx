import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";
import { orders } from "../../../../.storybook/fixtures";
import { asAdminTeam, labelScanScenario, withOrderStatus, withSharedLabel } from "../../../../.storybook/sessionScenario";
import { asTeam } from "../../../../.storybook/pageStory";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { buttonDialogGivesTheFocusBack, escapeFromItsField } from "../../../components/chrome/rowMenuStory";
import { userEvent } from "../../../lib/userEventStory";
import { LIST_META, NEW_HERE, PROCESSED_HERE, REF, WAREHOUSE, headerAction, resiOf, rowOf, scan } from "./kit";
import { testsAt } from "../../../../.storybook/testViewport";

// THE WAREHOUSE'S ORDER LIST — Scan Label, the header's dialog that opens a parcel's pick page.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/List/Scan Label",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// ── Scan Label (scan-label-opens-the-pick-page) ───────────────────────────────────────────────────────────────────
//
// The crew scans a parcel's label from the list's header; the code is asked of the server among this warehouse's
// orders.

/**
 * SCAN LABEL IS A MONITORING TEAM'S DOOR since #182 (the-pick-station-prototype-is-accepted: a writer's is Kemas Pesanan,
 * ./stories/PickStation.stories.tsx) — so these stories stand in front of the list as one: it opens an order's pick page
 * to read.
 */
const asMonitorHere = () => {
  asAdminTeam()();
  asTeam(WAREHOUSE.id)();
};

/** Opens Scan Label and answers its field — focused, as a scanner needs it. */
async function openScanLabel(canvasElement: HTMLElement) {
  await rowOf(canvasElement, NEW_HERE[0]!.id);
  await headerAction(canvasElement, "warehouse-orders-scan-label");

  const input = await screen.findByTestId("scan-label-input");
  await waitFor(() => expect(input).toBeVisible());
  await waitFor(() => expect(input).toHaveFocus());

  return input;
}



/** ONE LIVE ORDER OPENS ITS PICK PAGE — by its tracking number, asked of the server. */
export const ScanLabelOpensItsPickPage: Story = {
  beforeEach: asMonitorHere,
  play: async ({ canvasElement }) => {
    const input = await openScanLabel(canvasElement);
    await scan(input, resiOf(PROCESSED_HERE));

    await waitFor(() => expect(within(canvasElement).getByTestId("at-pick-order")).toBeInTheDocument());
    await expect(labelScanScenario.searches).toContain(resiOf(PROCESSED_HERE));
    await expect(screen.queryByTestId("scan-label-dialog")).toBeNull();
  },
};

/** …and by the label's other barcode, the marketplace ref (a-label-scan-reads-the-ref-or-the-receipt), in any case. */
export const ScanLabelOpensItsPickPageByTheRef: Story = {
  beforeEach: asMonitorHere,
  play: async ({ canvasElement }) => {
    const input = await openScanLabel(canvasElement);
    await scan(input, REF.toLowerCase());

    await waitFor(() => expect(within(canvasElement).getByTestId("at-pick-order")).toBeInTheDocument());
  },
};

/**
 * TWO LIVE ORDERS ON ONE LABEL ARE SHOWN, NOT CHOSEN (two-orders-on-one-label-are-shown-not-chosen): both are listed with
 * what tells them apart and a warning to ask, and nothing opens — until the crew opens the one it was told to.
 */
export const ScanLabelListsSeveralAndOpensNone: Story = {
  beforeEach: [asMonitorHere, withSharedLabel("SPX-TWIN-1", 103n, 104n)],
  play: async ({ canvasElement }) => {
    const input = await openScanLabel(canvasElement);
    await scan(input, "SPX-TWIN-1");

    const result = await screen.findByTestId("scan-label-result");
    await waitFor(() => expect(result).toHaveAttribute("data-state", "several"));
    await expect(screen.getByTestId("scan-label-several")).toHaveTextContent("ask the selling team or the warehouse admin");
    await expect(screen.getByTestId("scan-label-match-103")).toHaveTextContent("#103");
    await expect(screen.getByTestId("scan-label-match-104")).toHaveTextContent("#104");
    await expect(within(canvasElement).queryByTestId("at-pick-order")).toBeNull();

    await userEvent.click(screen.getByTestId("scan-label-open-104"));
    await waitFor(() => expect(within(canvasElement).getByTestId("at-pick-order")).toBeInTheDocument());
  },
};

/** ONE LIVE AND ONE CANCELLED: the cancelled twin is skipped, so the live order opens straight away. */
export const ScanLabelSkipsACancelledTwin: Story = {
  beforeEach: [asMonitorHere, withSharedLabel("SPX-TWIN-2", 103n, 104n), withOrderStatus(104n, OrderStatus.CANCEL)],
  play: async ({ canvasElement }) => {
    const input = await openScanLabel(canvasElement);
    await scan(input, "SPX-TWIN-2");

    await waitFor(() => expect(within(canvasElement).getByTestId("at-pick-order")).toBeInTheDocument());
  },
};

/** NONE — a label of no order of this warehouse (another building's included): the wrong sound and a sentence. */
export const ScanLabelNoneSaysSo: Story = {
  beforeEach: asMonitorHere,
  play: async ({ canvasElement }) => {
    const elsewhere = orders.find((o) => o.warehouseId !== WAREHOUSE.id)!;
    const input = await openScanLabel(canvasElement);

    await scan(input, "NO-SUCH-LABEL");
    const result = await screen.findByTestId("scan-label-result");
    await waitFor(() => expect(result).toHaveAttribute("data-state", "none"));
    await expect(result).toHaveTextContent("No order of this warehouse carries NO-SUCH-LABEL.");

    // The field emptied itself after Enter, so the next scan is one of its own.
    await scan(input, resiOf(elsewhere));
    await waitFor(() => expect(result).toHaveTextContent(`carries ${resiOf(elsewhere)}.`));
    await expect(within(canvasElement).queryByTestId("at-pick-order")).toBeNull();
  },
};

/** ONLY A CANCELLED ORDER carries it — nothing to pick, and nothing opens. */
export const ScanLabelOnlyCancelledSaysSo: Story = {
  beforeEach: [asMonitorHere, withSharedLabel("SPX-GONE-1", 104n), withOrderStatus(104n, OrderStatus.CANCEL)],
  play: async ({ canvasElement }) => {
    const input = await openScanLabel(canvasElement);
    await scan(input, "SPX-GONE-1");

    const result = await screen.findByTestId("scan-label-result");
    await waitFor(() => expect(result).toHaveAttribute("data-state", "cancelled"));
    await expect(result).toHaveTextContent("Only a cancelled order carries SPX-GONE-1 (#104)");
    await expect(within(canvasElement).queryByTestId("at-pick-order")).toBeNull();
  },
};

/**
 * SCAN LABEL GIVES THE FOCUS BACK TO ITS BUTTON — every time (#246): a monitor's header *Scan Label*, its field holding the
 * focus while the dialog is open, then Esc, three times over; the focus is back on the button each time, never on the
 * page. (The field's own `autoFocus` took the focus before the dialog recorded where it was opened from.)
 */
export const ScanLabelGivesTheFocusBack: Story = {
  name: "Desktop — Scan Label gives the focus back to its button",
  beforeEach: asMonitorHere,
  globals: testsAt("desktop1440"),
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    const button = within(canvasElement).getByTestId("warehouse-orders-scan-label");
    await buttonDialogGivesTheFocusBack(button, { close: escapeFromItsField("scan-label-input") });
  },
};
