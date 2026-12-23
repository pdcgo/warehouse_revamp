import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";
import { orders } from "../../../../.storybook/fixtures";
import { labelScanScenario, statusChangeScenario, withOrderStatus, withSharedLabel } from "../../../../.storybook/sessionScenario";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../lib/userEventStory";
import { on110AsJnt } from "../../print-receipts/stories/kit";
import { headerAction, LIST_META, NEW_HERE, PACKED_HERE, PROCESSED_HERE, resiOf, rowOf, WAREHOUSE } from "./kit";

// THE WAREHOUSE'S ORDER LIST — Pindai untuk Diserahkan, the header's dialog that hands parcels to the courier — always
// in a mass (the-handover-scan-is-always-a-mass), counted per courier.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/List/Handover",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * PINDAI UNTUK DISERAHKAN HEARS THE SCANNER WITHOUT ITS FIELD (owner: *"kedua pindai ini ada icon scan dengan pulse, auto
 * detect transaksi dari scan resi — input manual masih ada di atas"*, both-scans-listen-with-a-pulse-under-the-manual-field):
 * the title is the header's words, the manual field on top, the pulsing hint under it — and with the field left (nothing
 * focused), a scanner's burst still lands as a parcel, ready to hand over. No Ambil massal switch: it is always a mass
 * (the-handover-scan-is-always-a-mass).
 */
export const TheScannerIsHeardWithoutTheField: Story = {
  name: "The scanner is heard without the field",
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await headerAction(canvasElement, "warehouse-orders-handover");
    const dialog = await screen.findByTestId("handover-dialog");
    await expect(within(dialog).getByRole("heading")).toHaveTextContent("Scan to Hand Over");
    const manual = within(dialog).getByTestId("handover-scan");
    await expect(manual).toHaveAttribute("placeholder", "Type the label's number and press Enter");
    await expect(within(dialog).getByText("Manual input")).toBeInTheDocument();
    const hint = within(dialog).getByTestId("handover-scan-hint");
    await expect(hint).toHaveTextContent("Scan a label — its parcel is found by itself, nothing to click first.");
    await expect(hint).toHaveAttribute("data-size", "stage");
    await expect(within(hint).getByTestId("handover-scan-hint-pulse")).toBeInTheDocument();
    await expect(manual.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await expect(within(dialog).queryByTestId("handover-mass")).toBeNull();
    manual.blur();
    await expect(manual).not.toHaveFocus();

    // A scanner's burst — no timer between keys (scanParcel's note, #402).
    await userEvent.keyboard(`${resiOf(PACKED_HERE)}{Enter}`, { delay: null });
    await waitFor(() =>
      expect(within(dialog).getByTestId(`handover-entry-${resiOf(PACKED_HERE)}`)).toHaveAttribute("data-state", "ready"),
    );
    await expect(manual).toHaveValue("");
    await expect(within(dialog).getByTestId("handover-submit")).toHaveTextContent("Hand Over 1");
    await expect(statusChangeScenario.calls).toHaveLength(0);
    // The list is the screen now — the big scan icon is gone (the-scan-icon-shows-only-before-a-list).
    await expect(within(dialog).queryByTestId("handover-scan-hint")).toBeNull();
  },
};

/**
 * THE HANDOVER SCAN — always a mass: a packed parcel is ready, the same label again does not double, a parcel at another
 * step is an error, and the button hands over what is ready (off while nothing is) — each label asked of the SERVER, not
 * of the loaded rows.
 */
export const HandoverScanCollectsAndChecks: Story = {
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await headerAction(canvasElement, "warehouse-orders-handover");
    const dialog = await screen.findByTestId("handover-dialog");

    const submit = await within(dialog).findByTestId("handover-submit");
    await expect(submit).toBeDisabled();

    const scan = within(dialog).getByTestId("handover-scan");
    // Each label a scanner's burst — no timer between keys (scanParcel's note, #402).
    await userEvent.type(scan, `${resiOf(PACKED_HERE)}{Enter}`, { delay: null });
    await waitFor(() =>
      expect(within(dialog).getByTestId(`handover-entry-${resiOf(PACKED_HERE)}`)).toHaveAttribute("data-state", "ready"),
    );

    // The same label again — still one row.
    await userEvent.type(scan, `${resiOf(PACKED_HERE)}{Enter}`, { delay: null });
    await expect(within(dialog).getAllByTestId(`handover-entry-${resiOf(PACKED_HERE)}`)).toHaveLength(1);

    // A parcel still being picked (processed) — an error.
    await userEvent.type(scan, `${resiOf(PROCESSED_HERE)}{Enter}`, { delay: null });
    await waitFor(() =>
      expect(within(dialog).getByTestId(`handover-entry-${resiOf(PROCESSED_HERE)}`)).toHaveAttribute("data-state", "wrongStep"),
    );

    await expect(submit).toBeEnabled();
    await userEvent.click(submit);
    await waitFor(() =>
      expect(within(dialog).getByTestId(`handover-entry-${resiOf(PACKED_HERE)}`)).toHaveAttribute("data-state", "handedOver"),
    );
    await expect(labelScanScenario.searches).toContain(resiOf(PACKED_HERE));
    await expect(statusChangeScenario.calls.at(-1)).toEqual({
      teamId: WAREHOUSE.id,
      orderIds: [PACKED_HERE.id],
      to: OrderStatus.SHIPPING,
    });
  },
};

// ── Per kurir (the-print-page-and-the-courier-count-prototype-is-accepted) ──────────────────────────────────────────
//
// The parcels: 105 and 111 are Dikemas with JNE (91); 102 (SiCepat, 93) and 110 (J&T, 92 — on110AsJnt) are read
// Dikemas for these stories; 103 is Dikonfirmasi — a wrong step at the handover.

const resiOfId = (id: bigint) => orders.find((o) => o.id === id)!.receiptCode;

/** Opens the handover dialog — always a mass. */
async function openHandover(canvasElement: HTMLElement) {
  await rowOf(canvasElement, NEW_HERE[0]!.id);
  await headerAction(canvasElement, "warehouse-orders-handover");
  const dialog = await screen.findByTestId("handover-dialog");
  return within(dialog);
}

/**
 * A label scanned into the handover — ONE BURST of keys and Enter, as the scanner sends it. `delay: null` — no timer
 * between keys: a timer per key waits behind the run's other story files on the test browser's one thread, which
 * pushed a story of scans past the 15 s story limit (#399, #402).
 */
async function scanParcel(dialog: ReturnType<typeof within>, code: string) {
  await userEvent.type(dialog.getByTestId("handover-scan"), `${code}{Enter}`, { delay: null });
}

/** The per-courier counts, as drawn: channel id → count, in the strip's order. */
function countsOf(dialog: ReturnType<typeof within>): [string, string][] {
  return [...dialog.getByTestId("handover-courier-counts").querySelectorAll("[data-testid^='handover-courier-count-']")]
    .filter((el) => el.hasAttribute("data-count"))
    .map((el) => [el.getAttribute("data-testid")!.replace("handover-courier-count-", ""), el.getAttribute("data-count")!]);
}

/** The four Selesai dikemas parcels scanned, then 103 (a wrong step) and 105 again. */
async function scanTheFour(canvasElement: HTMLElement) {
  const dialog = await openHandover(canvasElement);

  // Nothing scanned — nothing counted.
  await expect(dialog.queryByTestId("handover-courier-counts")).toBeNull();

  for (const id of [105n, 111n, 102n, 110n]) {
    await scanParcel(dialog, resiOfId(id));
    await waitFor(() => expect(dialog.getByTestId(`handover-entry-${resiOfId(id)}`)).toHaveAttribute("data-state", "ready"));
  }
  await scanParcel(dialog, resiOfId(103n));
  await waitFor(() =>
    expect(dialog.getByTestId(`handover-entry-${resiOfId(103n)}`)).toHaveAttribute("data-state", "wrongStep"),
  );
  await scanParcel(dialog, resiOfId(105n));

  return dialog;
}

const THE_FOUR_PACKED = () => {
  withOrderStatus(102n, OrderStatus.PACKED)();
  withOrderStatus(110n, OrderStatus.PACKED)();
  return on110AsJnt();
};

/**
 * PER KURIR (acceptance order.md:207): the good parcels counted by courier, most first and a tie in id
 * order — JNE 2 (105, 111), J&T 1 (110), SiCepat 1 (102), 4 parcels. 103 is Dikonfirmasi, an error with the wrong sound,
 * and no parcel for a courier; 105 scanned again is not a second one. A count on screen, no manifest
 * (scanning-is-the-crews-hands).
 */
export const HandoverCountsPerCourier: Story = {
  beforeEach: THE_FOUR_PACKED,
  play: async ({ canvasElement }) => {
    const dialog = await scanTheFour(canvasElement);

    await expect(countsOf(dialog)).toEqual([
      ["91", "2"],
      ["92", "1"],
      ["93", "1"],
    ]);
    await expect(dialog.getByTestId("handover-courier-total")).toHaveTextContent("4 parcels");
    await expect(within(dialog.getByTestId("handover-courier-count-91")).getByText("JNE")).toBeInTheDocument();
    await expect(dialog.getByTestId("handover-submit")).toHaveTextContent("Hand Over 4");
  },
};

/** Handed over, the counts stay — they are what the crew reads out to the drivers as the van fills. */
export const HandoverCountsStayAfterHandOver: Story = {
  beforeEach: THE_FOUR_PACKED,
  play: async ({ canvasElement }) => {
    const dialog = await scanTheFour(canvasElement);

    await userEvent.click(dialog.getByTestId("handover-submit"));
    await waitFor(() =>
      expect(dialog.getByTestId(`handover-entry-${resiOfId(110n)}`)).toHaveAttribute("data-state", "handedOver"),
    );
    await expect(statusChangeScenario.calls.at(-1)?.orderIds).toHaveLength(4);
    await expect(countsOf(dialog)).toEqual([
      ["91", "2"],
      ["92", "1"],
      ["93", "1"],
    ]);
  },
};

// ── The handover's server lookup (two-orders-on-one-label-are-shown-not-chosen) ────────────────────────────────────

/** SEVERAL PACKED ORDERS ON ONE LABEL: the entry names every one, and NONE is handed over. */
export const HandoverShowsSeveralAndHandsNone: Story = {
  beforeEach: withSharedLabel("SPX-TWIN-3", 105n, 111n),
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    await headerAction(canvasElement, "warehouse-orders-handover");
    const dialog = await screen.findByTestId("handover-dialog");

    await userEvent.type(within(dialog).getByTestId("handover-scan"), "SPX-TWIN-3{Enter}", { delay: null });
    await waitFor(() => expect(within(dialog).getByTestId("handover-entry-SPX-TWIN-3")).toHaveAttribute("data-state", "several"));
    await expect(within(dialog).getByTestId("handover-several-SPX-TWIN-3")).toHaveTextContent("#111, #105");
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/** …and a CANCELLED twin is skipped: the one live, packed order is handed over. */
export const HandoverSkipsACancelledTwin: Story = {
  beforeEach: [withSharedLabel("SPX-TWIN-4", 105n, 104n), withOrderStatus(104n, OrderStatus.CANCEL)],
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    await headerAction(canvasElement, "warehouse-orders-handover");
    const dialog = await screen.findByTestId("handover-dialog");

    await userEvent.type(within(dialog).getByTestId("handover-scan"), "SPX-TWIN-4{Enter}", { delay: null });
    await waitFor(() => expect(within(dialog).getByTestId("handover-entry-SPX-TWIN-4")).toHaveAttribute("data-state", "ready"));
    await userEvent.click(within(dialog).getByTestId("handover-submit"));
    await waitFor(() =>
      expect(within(dialog).getByTestId("handover-entry-SPX-TWIN-4")).toHaveAttribute("data-state", "handedOver"),
    );
    await expect(statusChangeScenario.calls.at(-1)?.orderIds).toEqual([105n]);
  },
};
