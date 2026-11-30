import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import { orders } from "../../../../.storybook/fixtures";
import { labelScanScenario, statusChangeScenario, withOrderStatus, withSharedLabel } from "../../../../.storybook/sessionScenario";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { on110AsJnt } from "../../print-receipts/stories/kit";
import { LIST_META, NEW_HERE, PICKED_HERE, PROCESSED_HERE, WAREHOUSE, headerAction, resiOf, rowOf } from "./kit";

// THE WAREHOUSE'S ORDER LIST — Scan Handover, the header's dialog that hands parcels to the courier — one by one or in
// a mass, counted per courier.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse Order/List/Handover",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THE HANDOVER SCAN, MASS MODE — a picked parcel is ready, the same label again does not double, a parcel
 * at another step is an error, and the button hands over what is ready (off while nothing is).
 */
export const HandoverScanCollectsAndChecks: Story = {
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await headerAction(canvasElement, "warehouse-orders-handover");
    const dialog = await screen.findByTestId("handover-dialog");
    await userEvent.click(within(dialog).getByText("Mass pickup"));

    const submit = await within(dialog).findByTestId("handover-submit");
    await expect(submit).toBeDisabled();

    const scan = within(dialog).getByTestId("handover-scan");
    await userEvent.type(scan, `${resiOf(PICKED_HERE)}{Enter}`, { delay: 10 });
    await waitFor(() =>
      expect(within(dialog).getByTestId(`handover-entry-${resiOf(PICKED_HERE)}`)).toHaveAttribute("data-state", "ready"),
    );

    // The same label again — still one row.
    await userEvent.type(scan, `${resiOf(PICKED_HERE)}{Enter}`, { delay: 10 });
    await expect(within(dialog).getAllByTestId(`handover-entry-${resiOf(PICKED_HERE)}`)).toHaveLength(1);

    // A parcel still being picked (processed) — an error.
    await userEvent.type(scan, `${resiOf(PROCESSED_HERE)}{Enter}`, { delay: 10 });
    await waitFor(() =>
      expect(within(dialog).getByTestId(`handover-entry-${resiOf(PROCESSED_HERE)}`)).toHaveAttribute("data-state", "wrongStep"),
    );

    await expect(submit).toBeEnabled();
    await userEvent.click(submit);
    await waitFor(() =>
      expect(within(dialog).getByTestId(`handover-entry-${resiOf(PICKED_HERE)}`)).toHaveAttribute("data-state", "handedOver"),
    );
  },
};

/** Mass off: a good scan is handed over at once, one by one — the label asked of the SERVER, not of the loaded rows. */
export const HandoverOneByOne: Story = {
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await headerAction(canvasElement, "warehouse-orders-handover");
    const dialog = await screen.findByTestId("handover-dialog");

    await userEvent.type(within(dialog).getByTestId("handover-scan"), `${resiOf(PICKED_HERE)}{Enter}`, { delay: 10 });
    await waitFor(() =>
      expect(within(dialog).getByTestId(`handover-entry-${resiOf(PICKED_HERE)}`)).toHaveAttribute("data-state", "handedOver"),
    );
    await expect(within(dialog).queryByTestId("handover-submit")).toBeNull();
    await expect(labelScanScenario.searches).toContain(resiOf(PICKED_HERE));
    await expect(statusChangeScenario.calls.at(-1)).toEqual({
      teamId: WAREHOUSE.id,
      orderIds: [PICKED_HERE.id],
      to: OrderStatus.SHIPPING,
    });
  },
};

// ── Per kurir (the-print-page-and-the-courier-count-prototype-is-accepted) ──────────────────────────────────────────
//
// The parcels: 105 and 111 are Sudah diambil with JNE (91); 102 (SiCepat, 93) and 110 (J&T, 92 — on110AsJnt) are read
// Sudah diambil for these stories; 103 is Dikonfirmasi — a wrong step at the handover.

const resiOfId = (id: bigint) => orders.find((o) => o.id === id)!.receiptCode;

/** Opens the handover dialog, mass pickup on or off. */
async function openHandover(canvasElement: HTMLElement, mass: boolean) {
  await rowOf(canvasElement, NEW_HERE[0]!.id);
  await headerAction(canvasElement, "warehouse-orders-handover");
  const dialog = await screen.findByTestId("handover-dialog");
  if (mass) await userEvent.click(within(dialog).getByText("Mass pickup"));
  return within(dialog);
}

async function scanParcel(dialog: ReturnType<typeof within>, code: string) {
  await userEvent.type(dialog.getByTestId("handover-scan"), `${code}{Enter}`, { delay: 10 });
}

/** The per-courier counts, as drawn: channel id → count, in the strip's order. */
function countsOf(dialog: ReturnType<typeof within>): [string, string][] {
  return [...dialog.getByTestId("handover-courier-counts").querySelectorAll("[data-testid^='handover-courier-count-']")]
    .filter((el) => el.hasAttribute("data-count"))
    .map((el) => [el.getAttribute("data-testid")!.replace("handover-courier-count-", ""), el.getAttribute("data-count")!]);
}

/** Mass pickup on, the four Sudah diambil parcels scanned, then 103 (a wrong step) and 105 again. */
async function scanTheFour(canvasElement: HTMLElement) {
  const dialog = await openHandover(canvasElement, true);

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

const THE_FOUR_PICKED = () => {
  withOrderStatus(102n, OrderStatus.PICKED)();
  withOrderStatus(110n, OrderStatus.PICKED)();
  return on110AsJnt();
};

/**
 * PER KURIR (acceptance order.md:207): mass pickup on, the good parcels counted by courier, most first and a tie in id
 * order — JNE 2 (105, 111), J&T 1 (110), SiCepat 1 (102), 4 parcels. 103 is Dikonfirmasi, an error with the wrong sound,
 * and no parcel for a courier; 105 scanned again is not a second one. A count on screen, no manifest
 * (scanning-is-the-crews-hands).
 */
export const HandoverCountsPerCourier: Story = {
  beforeEach: THE_FOUR_PICKED,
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
  beforeEach: THE_FOUR_PICKED,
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

/** Mass pickup off: each good scan is handed over at once, and counted as it goes. */
export const HandoverCountsOneByOne: Story = {
  beforeEach: withOrderStatus(102n, OrderStatus.PICKED),
  play: async ({ canvasElement }) => {
    const dialog = await openHandover(canvasElement, false);

    for (const id of [105n, 102n]) {
      await scanParcel(dialog, resiOfId(id));
      await waitFor(() =>
        expect(dialog.getByTestId(`handover-entry-${resiOfId(id)}`)).toHaveAttribute("data-state", "handedOver"),
      );
    }

    await expect(countsOf(dialog)).toEqual([
      ["91", "1"],
      ["93", "1"],
    ]);
    await expect(dialog.getByTestId("handover-courier-total")).toHaveTextContent("2 parcels");
  },
};

// ── The handover's server lookup (two-orders-on-one-label-are-shown-not-chosen) ────────────────────────────────────

/** SEVERAL PICKED ORDERS ON ONE LABEL: the entry names every one, and NONE is handed over. */
export const HandoverShowsSeveralAndHandsNone: Story = {
  beforeEach: withSharedLabel("SPX-TWIN-3", 105n, 111n),
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    await headerAction(canvasElement, "warehouse-orders-handover");
    const dialog = await screen.findByTestId("handover-dialog");

    await userEvent.type(within(dialog).getByTestId("handover-scan"), "SPX-TWIN-3{Enter}", { delay: 10 });
    await waitFor(() => expect(within(dialog).getByTestId("handover-entry-SPX-TWIN-3")).toHaveAttribute("data-state", "several"));
    await expect(within(dialog).getByTestId("handover-several-SPX-TWIN-3")).toHaveTextContent("#111, #105");
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/** …and a CANCELLED twin is skipped: the one live, picked order is handed over. */
export const HandoverSkipsACancelledTwin: Story = {
  beforeEach: [withSharedLabel("SPX-TWIN-4", 105n, 104n), withOrderStatus(104n, OrderStatus.CANCEL)],
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    await headerAction(canvasElement, "warehouse-orders-handover");
    const dialog = await screen.findByTestId("handover-dialog");

    await userEvent.type(within(dialog).getByTestId("handover-scan"), "SPX-TWIN-4{Enter}", { delay: 10 });
    await waitFor(() =>
      expect(within(dialog).getByTestId("handover-entry-SPX-TWIN-4")).toHaveAttribute("data-state", "handedOver"),
    );
    await expect(statusChangeScenario.calls.at(-1)?.orderIds).toEqual([105n]);
  },
};
