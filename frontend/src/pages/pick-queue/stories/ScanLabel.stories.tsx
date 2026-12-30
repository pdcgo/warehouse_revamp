import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";
import { orders } from "../../../../.storybook/fixtures";
import { moveTheClock } from "../../../../.storybook/heldClock";
import { asAdminTeam, labelScanScenario, withOrderStatus, withSharedLabel } from "../../../../.storybook/sessionScenario";
import { asTeam } from "../../../../.storybook/pageStory";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { buttonDialogGivesTheFocusBack } from "../../../components/chrome/rowMenuStory";
import { formatUnixDateTime } from "../../../lib/datetime";
import { drawn } from "../../../lib/drawnStory";
import { userEvent } from "../../../lib/userEventStory";
import { LIST_META, NEW_HERE, PROCESSED_HERE, WAREHOUSE, headerAction, resiOf, rowOf, scan } from "./kit";
import { testsAt } from "../../../../.storybook/testViewport";

// THE WAREHOUSE'S ORDER LIST — Scan Label, the header's dialog that opens a parcel's pick over the list.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/List/Scan Label",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const SENT_REF = PROCESSED_HERE.orderExternalRefId ?? "";

// ── Scan Label (scan-label-opens-the-pick-page) ───────────────────────────────────────────────────────────────────
//
// The crew scans a parcel's label from the list's header; the code is asked of the server among this warehouse's
// orders.

/**
 * SCAN LABEL IS A MONITORING TEAM'S DOOR since #182 (the-pick-station-prototype-is-accepted: a writer's is Pindai untuk
 * Kemas, ./PickStation.stories.tsx) — so these stories stand in front of the list as one: it opens an order's pick to
 * read.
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

/** The order's pick, open over the list — the dialog holding this order alone. */
async function itsPick(id: bigint) {
  const pick = await screen.findByTestId("order-pick-dialog", {}, { timeout: 5000 });
  await drawn(pick, `pick-order-row-${id}`);
  await expect(pick.querySelectorAll('[data-testid^="pick-order-row-"]')).toHaveLength(1);
}

/** Nothing opened. */
const noPick = () => expect(screen.queryByTestId("order-pick-dialog")).toBeNull();

/** ONE LIVE ORDER OPENS ITS PICK — by its tracking number, asked of the server. */
export const ScanLabelOpensItsPick: Story = {
  beforeEach: asMonitorHere,
  play: async ({ canvasElement }) => {
    const input = await openScanLabel(canvasElement);
    await scan(input, resiOf(PROCESSED_HERE));

    await itsPick(PROCESSED_HERE.id);
    await expect(labelScanScenario.searches).toContain(resiOf(PROCESSED_HERE));
    await waitFor(() => expect(screen.queryByTestId("scan-label-dialog")).toBeNull());
  },
};

/** …and by the label's other barcode, the marketplace ref (a-label-scan-reads-the-ref-or-the-receipt), in any case. */
export const ScanLabelOpensItsPickByTheRef: Story = {
  beforeEach: asMonitorHere,
  play: async ({ canvasElement }) => {
    const input = await openScanLabel(canvasElement);
    await scan(input, SENT_REF.toLowerCase());

    await itsPick(PROCESSED_HERE.id);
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
    await noPick();

    await userEvent.click(screen.getByTestId("scan-label-open-104"));
    await itsPick(104n);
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
    asMonitorHere,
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
    const input = await openScanLabel(canvasElement);
    await scan(input, "SPX-TWIN-1");

    // The line holds the shop and the units too — the date between them.
    const old = within(await screen.findByTestId("scan-label-match-103")).getByText(/ · 14 Jun 2026 · /);
    await expect(old).toHaveAttribute("title", formatUnixDateTime(WRITTEN_OLD));
    await expect(formatUnixDateTime(WRITTEN_OLD)).toMatch(/09:10/);
    await expect(within(screen.getByTestId("scan-label-match-104")).getByText(/ · 30 Dec 10:00 · /)).not.toHaveAttribute("title");
  },
};

/** ONE LIVE AND ONE CANCELLED: the cancelled twin is skipped, so the live order opens straight away. */
export const ScanLabelSkipsACancelledTwin: Story = {
  beforeEach: [asMonitorHere, withSharedLabel("SPX-TWIN-2", 103n, 104n), withOrderStatus(104n, OrderStatus.CANCEL)],
  play: async ({ canvasElement }) => {
    const input = await openScanLabel(canvasElement);
    await scan(input, "SPX-TWIN-2");

    await itsPick(103n);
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
    await noPick();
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
    await noPick();
  },
};

/**
 * SCAN LABEL GIVES THE FOCUS BACK TO ITS BUTTON — every time (#246): a monitor's header *Scan Label*, its field holding the
 * focus while the dialog is open, closed by its × — the only way out of it — three times over; the focus is back on the
 * button each time, never on the page. (The field's own `autoFocus` took the focus before the dialog recorded where it was
 * opened from.)
 */
export const ScanLabelGivesTheFocusBack: Story = {
  name: "Desktop — Scan Label gives the focus back to its button",
  beforeEach: asMonitorHere,
  globals: testsAt("desktop1440"),
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    const button = within(canvasElement).getByTestId("warehouse-orders-scan-label");
    await buttonDialogGivesTheFocusBack(button, {
      close: async (dialog) => {
        await waitFor(() => expect(within(dialog).getByTestId("scan-label-input")).toHaveFocus(), { timeout: 3000 });
        await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
      },
    });
  },
};
