import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, userEvent, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, marker, routedPage } from "../../../.storybook/pageStory";
import { orders, teams } from "../../../.storybook/fixtures";
import { withReturnWarehouse } from "../../../.storybook/returnConfigurationStub";
import {
  asAdminTeam,
  labelScanScenario,
  orderExportScenario,
  orderLabelScenario,
  orderPrintScenario,
  returnAcceptScenario,
  statusChangeScenario,
  withOrderStatus,
  withOrdersInReturn,
  withSharedLabel,
} from "../../../.storybook/sessionScenario";

import { OrderExportView, OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { deadlineUrgency, hoursFromNow, orderDeadline } from "../../features/orders/deadline";
import { PrintReceiptsPage } from "../print-receipts/index";
import { on110AsJnt } from "../print-receipts/stories/kit";
import { PickQueuePage } from "./index";
import { openRowMenu, openRowSheet } from "../../components/chrome/rowMenuStory";

// THE WAREHOUSE'S ORDER LIST — /warehouse-orders, the old system's columns (`the-warehouse-row-is-the-old-systems-columns`),
// live since its gaps were closed (`the-warehouse-order-list-is-accepted`).
//
//   | story                              | the rule it pins                                           |
//   | ---------------------------------- | ---------------------------------------------------------- |
//   | Default / Mobile / WithoutTheMarks | the row, the phone's blocks, the layout without scaffolding |
//   | EveryColumnSaysItsFact             | person + team, shop + ref, courier + resi, qty, dates       |
//   | AnOverdueOrderTintsItsRow          | the deadline replaces the MP date's "ago", and late is loud |
//   | TheTabsAreTheWarehousesSteps       | to confirm + confirmed + packed + handed over + all, counted |
//   | CopyingDoesNotOpenTheOrder         | the ref and the resi copy without leaving the list          |
//   | TheFiltersAreTheCrews              | search, date, team, marketplace, courier                    |
//   | TheSellerFilterNarrowsTheRows      | picking a seller team leaves that team's orders only        |
//   | FiltersLiveInTheUrl                | the tab and filters are read from, and written to, the URL  |
//   | TheMenuNeverOffersPacked           | Dikonfirmasi only goes back — packed is the pick page's scan |
//   | ChangeStepOffersPackedOnlyForced   | the bulk Change Step: no plain Dikemas, only Paksa Dikemas   |
//   | GoingBackAsksForAReason            | the warning dialog, and its button waits for a reason        |
//   | AForwardStepRunsForReal            | Perlu konfirmasi → Dikonfirmasi calls OrderStatusChange      |
//   | HandoverScanCollectsAndChecks      | mass: a packed parcel is ready, a rescan does not double,    |
//   |                                    | another step is an error, the button hands over the ready    |
//   | HandoverOneByOne                   | mass off: a good scan is handed over at once                 |
//   | HandoverCountsPerCourier           | Per kurir: the good parcels per courier, most first; a wrong |
//   |                                    | step or a rescan is no extra parcel                          |
//   | HandoverCountsStayAfterHandOver    | handed over, the counts stay                                 |
//   | HandoverCountsOneByOne             | mass off: each parcel handed over at once is counted too     |
//   | FindParcelSoundsAMatch             | a wrong label is not it; the right one is a match            |
//   | TheActionsAreThereFromTheStart     | the bar is always there; tick-only actions wait for a tick   |
//   | HandOverSkipsWhatIsNotPacked       | the bar's Hand Over skips what is not packed, and says so    |
//   | NothingMatchesSaysSoAndClears      | the empty hint, its Clear Filters, the pager still on screen |
//   | ARowOpensThePickList               | the row's way in                                            |
//   | ASellingTeamIsTurnedAway           | a seller has no shelves                                     |
//   | NoMarkIsLeft                       | every gap is closed — no ⚠ anywhere on the list             |
//   | CetakResiOpensThePrintPage         | the ticked rows land on the print page, in the list's order, |
//   |                                    | read in one call; nothing printed or moved by the click      |
//   | PrintLabelOpensThePrintPage…       | a row's Print Label: the print page with that one order      |
//   | ScanLabelOpensItsPickPage …        | Scan Label (a monitor's door since #182): one live order     |
//   |                                    | opens its pick page (resi, ref)                              |
//   | ScanLabelListsSeveralAndOpensNone  | two live orders on one label: both listed, none opened      |
//   | ScanLabelSkipsACancelledTwin       | one live + one cancelled: the live one opens                |
//   | ScanLabelNone… / …OnlyCancelled…   | the wrong sound's sentences; nothing opens                  |
//   | HandoverShowsSeveralAndHandsNone   | the handover's server lookup: several shown, none moved     |
//   | HandoverSkipsACancelledTwin        | …a cancelled twin is skipped, the live one handed over      |
//   | TheReturnsTabListsBoth             | Retur = return + return_completed, counted, in the URL      |
//   | TheReturnWarehouseLists… / Another… | the configured return warehouse's returns, and only those   |
//   | Receive…                           | Receive a Return: accept page, force then it, done, not found |
//   | AMonitorSeesNoWrites               | a monitoring team reads, prints and exports — never moves    |
//   | Phone                              | the one-row header: Kemas Pesanan pinned, two fold into ⋯     |

const WAREHOUSE = teams[0]!; // Gudang Pusat (11)
const SELLER = teams[1]!; // Toko Melati (12)

const HERE = orders.filter((o) => o.warehouseId === WAREHOUSE.id);
const NEW_HERE = HERE.filter((o) => o.status === OrderStatus.PENDING);
const OVERDUE = NEW_HERE.find((o) => {
  const deadline = orderDeadline(o);
  return deadline !== undefined && deadlineUrgency(hoursFromNow(deadline)) === "overdue";
});
const WITH_REF = NEW_HERE.find((o) => (o.orderExternalRefId ?? "") !== "")!;
const PACKED_HERE = HERE.find((o) => o.status === OrderStatus.PACKED)!;
const PROCESSED_HERE = HERE.find((o) => o.status === OrderStatus.PROCESSED)!;
const resiOf = (o: { receiptCode: string }) => o.receiptCode;
const REF = WITH_REF.orderExternalRefId ?? "";

const Routed = routedPage(
  [
    { path: "/warehouse-orders", element: <PickQueuePage /> },
    // Cetak Resi and a row's Print Label open the print page (Pages/Warehouse/PrintReceipts) — mounted for real, so a story
    // shows the way in lands.
    { path: "/warehouse-orders/print", element: <PrintReceiptsPage /> },
    marker("/warehouse-orders/:orderId", "at-pick-order"),
    // Receive a Return's Accept opens the accept page (the-return-accept-page-is-accepted) — its own stories are
    // Pages/Warehouse/OrderReturnAccept.
    marker("/warehouse-orders/:orderId/accept-return", "at-return-accept"),
  ],
  "/warehouse-orders",
);

const meta = {
  title: "Pages/Warehouse/PickQueuePage",
  component: PickQueuePage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen" },
  beforeEach: asTeam(WAREHOUSE.id),
  render: () => <Routed />,
} satisfies Meta<typeof PickQueuePage>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * WHERE THE FILTER CONTROLS ARE. On a phone every control but the search sits in a bottom sheet behind
 * the Filter button, and the runner's canvas is phone-width — so open it when it is there.
 */
async function filterControls(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const open = canvas.queryByTestId("warehouse-orders-filters-open");

  if (!open) return canvas;

  await userEvent.click(open);
  const sheet = await screen.findByTestId("warehouse-orders-filters-sheet");
  await waitFor(() => expect(sheet).toBeVisible());

  return within(sheet);
}

/** The row's own element — a table row on a desktop canvas, a block on a phone (the runner is one). */
async function rowOf(canvasElement: HTMLElement, id: bigint) {
  const canvas = within(canvasElement);
  return waitFor(() => canvas.queryByTestId(`pick-queue-row-${id}`) ?? canvas.getByTestId(`pick-queue-block-${id}`));
}

/** No row of this order on screen — neither a table row nor a phone block. */
async function noRowOf(canvasElement: HTMLElement, id: bigint) {
  const canvas = within(canvasElement);
  await waitFor(() =>
    expect(canvas.queryByTestId(`pick-queue-row-${id}`) ?? canvas.queryByTestId(`pick-queue-block-${id}`)).toBeNull(),
  );
}

/**
 * A ROW'S MENU (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click) — the ⋯ at the desktop row's end (a
 * right-click opens nothing of ours), or a phone block's ⋯ (the same items as a bottom sheet). Returns the open menu.
 */
async function openMenuOf(canvasElement: HTMLElement, id: bigint): Promise<HTMLElement> {
  const row = await rowOf(canvasElement, id);
  if (row.dataset.testid === `pick-queue-block-${id}`) {
    return openRowSheet(within(row).getByTestId(`pick-queue-actions-${id}`), `pick-queue-row-menu-${id}`);
  }

  return (await openRowMenu(row, `pick-queue-row-menu-${id}`)).menu;
}

/**
 * A HEADER ACTION — its labelled button on a desktop, its icon on a phone, or, past two of them, a line of the ⋯ menu
 * (a-phone-header-action-is-an-icon). The menu's lines are portalled, so the header's own is looked for in the canvas.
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

export const Default: Story = {
  play: async ({ canvasElement }) => {
    for (const o of NEW_HERE) {
      await rowOf(canvasElement, o.id);
    }
    // The growing pager, on screen on one page too (every-list-pages-with-the-growing-pager).
    await expect(within(canvasElement).getByTestId("pick-queue-pager")).toBeInTheDocument();
  },
};

// ⚠ No `play()`: the `viewport` global resizes the WORKBENCH canvas only.
export const Mobile: Story = {
  globals: { viewport: { value: "mobile2" } },
};

export const WithoutTheMarks: Story = {
  globals: { pendingMarks: "off" },
};

/** Every column the owner named says its fact — the team is real, the marketplace ref is real. */
export const EveryColumnSaysItsFact: Story = {
  play: async ({ canvasElement }) => {
    const row = await rowOf(canvasElement, WITH_REF.id);
    const seller = teams.find((team) => team.id === WITH_REF.teamId)!;

    await waitFor(() => expect(row).toHaveTextContent(seller.name));
    await expect(row).toHaveTextContent(REF);
  },
};

/**
 * LATE IS LOUD — the deadline takes the MP date's second line when the order has one, and an overdue
 * order tints its whole row (or block), as on the seller's list.
 */
export const AnOverdueOrderTintsItsRow: Story = {
  play: async ({ canvasElement }) => {
    if (!OVERDUE) return; // the fixtures always carry one; the guard keeps a changed fixture honest
    const row = await rowOf(canvasElement, OVERDUE.id);

    await expect(row).toHaveAttribute("data-overdue", "true");
    await expect(within(row).getByTestId("order-deadline")).toHaveAttribute("data-urgency", "overdue");
  },
};

/**
 * THE TABS ARE THE WAREHOUSE'S STEPS (owner — `the-warehouse-tabs-are-the-processed-steps`): it opens
 * on Perlu konfirmasi with its count, Dikonfirmasi narrows to processed only, and Sudah diserahkan — a
 * status of its own now (shipping) — is a real tab with its count.
 */
export const TheTabsAreTheWarehousesSteps: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() =>
      expect(canvas.getByTestId("pick-tab-count-toConfirm")).toHaveTextContent(String(NEW_HERE.length)),
    );
    await expect(canvas.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getByTestId("pick-tab-handover")).toBeEnabled();
    await expect(canvas.getByTestId("pick-tab-count-handover")).toBeInTheDocument();

    // …and a row says what its tab says — "To confirm", not the status's own "Pending".
    const row = await rowOf(canvasElement, NEW_HERE[0]!.id);
    await expect(within(row).getByTestId(`order-status-${OrderStatus.PENDING}`)).toHaveTextContent("To confirm");

    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    for (const o of NEW_HERE) {
      await waitFor(() =>
        expect(canvas.queryByTestId(`pick-queue-row-${o.id}`) ?? canvas.queryByTestId(`pick-queue-block-${o.id}`)).toBeNull(),
      );
    }
  },
};

/** The ref and the resi are carried elsewhere — copying them must not open the order. */
export const CopyingDoesNotOpenTheOrder: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = await rowOf(canvasElement, WITH_REF.id);

    const copy = within(row).queryAllByRole("button").find((b) => b.textContent?.includes(REF));
    await expect(copy).toBeDefined();
    await userEvent.click(copy!);
    await expect(canvas.queryByTestId("at-pick-order")).toBeNull();
  },
};

/** The crew's filters — search, date, team, marketplace, courier. No "filter type", no second status. */
export const TheFiltersAreTheCrews: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await expect(canvas.getByTestId("warehouse-orders-search")).toBeInTheDocument();
    const controls = await filterControls(canvasElement);
    await expect(controls.getByTestId("warehouse-orders-date")).toBeInTheDocument();
    await expect(controls.getByTestId("warehouse-orders-team-filter")).toBeInTheDocument();
    await expect(controls.getByTestId("warehouse-orders-marketplace-filter")).toBeInTheDocument();
    await expect(controls.getByTestId("warehouse-orders-courier-filter")).toBeInTheDocument();
  },
};

/**
 * THE ROW NAMES ITS REAL SHOP AND COUNTS ITS UNITS (the-warehouse-row-fills-from-shop-and-user-by-ids): the shop comes
 * from one ShopByIds read for the page, the count from the list's `item_quantity` — order 101 is Melati Official, and
 * its three lines hold 2 + 1 + 1 units.
 */
export const TheRowNamesItsShopAndCountsItsUnits: Story = {
  play: async ({ canvasElement }) => {
    const row = await rowOf(canvasElement, 101n);

    await waitFor(() => expect(row).toHaveTextContent("Melati Official"));

    // Its own column on a desktop row; "Qty 4" on a phone block.
    const qtyCell = within(canvasElement).queryByTestId("pick-queue-qty-101");
    if (qtyCell) {
      await expect(qtyCell).toHaveTextContent(/^4$/);
    } else {
      await expect(row).toHaveTextContent(/Qty\s*4/);
    }
  },
};

// THE STEP AND THE FILTERS LIVE IN THE URL (a-lists-filters-live-in-the-url) — opened at a URL, the tab and the search
// are its; another tab is written back beside the search.
const AtFilteredUrl = routedPage(
  [{ path: "/warehouse-orders", element: <><PickQueuePage /><LocationProbe /></> }],
  "/warehouse-orders?step=all&q=melati",
);

export const FiltersLiveInTheUrl: Story = {
  render: () => <AtFilteredUrl />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const search = await canvas.findByTestId("warehouse-orders-search", {}, { timeout: 4000 });
    const location = canvas.getByTestId("location-search");

    await expect(search).toHaveValue("melati");
    await expect(canvas.getByTestId("pick-tab-all")).toHaveAttribute("aria-selected", "true");

    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    await waitFor(() => expect(location).toHaveTextContent("step=confirm"));
    await expect(location).toHaveTextContent("q=melati");
  },
};

/**
 * THE SELLER FILTER NARROWS THE ROWS (the-filter-gains-seller-marketplace-and-courier). Gudang Pusat ships for Toko
 * Melati and Toko Kenanga; picking Kenanga leaves Kenanga's order and drops Melati's.
 */
export const TheSellerFilterNarrowsTheRows: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const kenanga = teams.find((t) => t.teamCode === "SL-02")!;
    const kenangaOrder = HERE.find((o) => o.teamId === kenanga.id)!;

    await userEvent.click(canvas.getByTestId("pick-tab-all"));
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    const controls = await filterControls(canvasElement);
    await userEvent.click(within(controls.getByTestId("warehouse-orders-team-filter")).getByRole("combobox"));

    const option = await screen.findByTestId(`team-select-option-${kenanga.teamCode}`);
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() =>
      expect(
        canvas.queryByTestId(`pick-queue-row-${NEW_HERE[0]!.id}`) ?? canvas.queryByTestId(`pick-queue-block-${NEW_HERE[0]!.id}`),
      ).toBeNull(),
    );
    await rowOf(canvasElement, kenangaOrder.id);
    // Every option is a selling team, so the pick reads as its name alone (a-one-type-picker-shows-the-name-alone).
    await expect(
      within(controls.getByTestId("warehouse-orders-team-filter")).queryByTestId(`team-type-badge-${kenanga.type}`),
    ).toBeNull();
  },
};

/**
 * THE MENU NEVER OFFERS DIKEMAS (the-item-scans-live-on-the-page): a Dikonfirmasi order only goes back to the
 * queue from here — it is packed on its pick page, after every line is scanned exact, and the row's own click is the way
 * there (Open Pick List left the menu with #208). No skip to the handover either, and no scan of its own on the list any
 * more.
 */
export const TheMenuNeverOffersPacked: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    await rowOf(canvasElement, PROCESSED_HERE.id);
    await openMenuOf(canvasElement, PROCESSED_HERE.id);

    const id = PROCESSED_HERE.id;
    await waitFor(() => expect(screen.getByTestId(`pick-queue-move-${id}-toConfirm`)).toBeVisible());
    await expect(screen.getByTestId(`pick-queue-print-${id}`)).toBeVisible();
    await expect(screen.queryByTestId(`pick-queue-open-${id}`)).toBeNull();
    await expect(screen.queryByTestId(`pick-queue-move-${id}-packed`)).toBeNull();
    await expect(screen.queryByTestId(`pick-queue-move-${id}-handover`)).toBeNull();
    await expect(screen.queryByTestId(`pick-queue-validate-${id}`)).toBeNull();
  },
};

/**
 * …and the bulk Change Step offers Dikemas only as PAKSA DIKEMAS (a-warehouse-may-force-an-order-to-picked-without-
 * scanning): a ticked Dikonfirmasi order goes back, or is forced — never the plain move, which is the scan's.
 */
export const ChangeStepOffersPackedOnlyForced: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    await tick(canvasElement, PROCESSED_HERE.id);
    await userEvent.click(canvas.getByTestId("pick-queue-bulk-move"));

    await waitFor(() => expect(screen.getByTestId("pick-queue-bulk-move-toConfirm")).toBeVisible());
    await expect(screen.getByTestId("pick-queue-bulk-force")).toBeVisible();
    await expect(screen.queryByTestId("pick-queue-bulk-move-packed")).toBeNull();
  },
};

/** Going back to the queue is a warning with a reason — the button waits until one is written. */
export const GoingBackAsksForAReason: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    await rowOf(canvasElement, PROCESSED_HERE.id);
    await openMenuOf(canvasElement, PROCESSED_HERE.id);

    const back = await screen.findByTestId(`pick-queue-move-${PROCESSED_HERE.id}-toConfirm`);
    await waitFor(() => expect(back).toBeVisible());
    await userEvent.click(back);

    const confirm = await screen.findByTestId("step-back-confirm", {}, { timeout: 5000 });
    // Back goes to the queue — pending, Perlu konfirmasi (the-status-move-is-the-only-journey).
    await expect(within(await screen.findByTestId("step-back-dialog")).getByText("Back to To Confirm")).toBeInTheDocument();
    await expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByTestId("step-back-reason"), "Not on the shelf", { delay: 20 });
    await expect(confirm).toBeEnabled();
  },
};

/** A move runs for real, through OrderStatusChange: Perlu konfirmasi → Dikonfirmasi. */
export const AForwardStepRunsForReal: Story = {
  play: async ({ canvasElement }) => {
    const order = NEW_HERE[0]!;
    await rowOf(canvasElement, order.id);

    await openMenuOf(canvasElement, order.id);
    const item = await screen.findByTestId(`pick-queue-move-${order.id}-confirm`);
    await waitFor(() => expect(item).toBeVisible());
    await userEvent.click(item);

    await expect(await screen.findByText(/Moved to Confirmed/)).toBeInTheDocument();
  },
};

/**
 * THE HANDOVER SCAN, MASS MODE — a packed parcel is ready, the same label again does not double, a parcel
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
    await userEvent.type(scan, `${resiOf(PACKED_HERE)}{Enter}`, { delay: 10 });
    await waitFor(() =>
      expect(within(dialog).getByTestId(`handover-entry-${resiOf(PACKED_HERE)}`)).toHaveAttribute("data-state", "ready"),
    );

    // The same label again — still one row.
    await userEvent.type(scan, `${resiOf(PACKED_HERE)}{Enter}`, { delay: 10 });
    await expect(within(dialog).getAllByTestId(`handover-entry-${resiOf(PACKED_HERE)}`)).toHaveLength(1);

    // A parcel still being picked (processed) — an error.
    await userEvent.type(scan, `${resiOf(PROCESSED_HERE)}{Enter}`, { delay: 10 });
    await waitFor(() =>
      expect(within(dialog).getByTestId(`handover-entry-${resiOf(PROCESSED_HERE)}`)).toHaveAttribute("data-state", "wrongStep"),
    );

    await expect(submit).toBeEnabled();
    await userEvent.click(submit);
    await waitFor(() =>
      expect(within(dialog).getByTestId(`handover-entry-${resiOf(PACKED_HERE)}`)).toHaveAttribute("data-state", "handedOver"),
    );
  },
};

/** Mass off: a good scan is handed over at once, one by one — the label asked of the SERVER, not of the loaded rows. */
export const HandoverOneByOne: Story = {
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await headerAction(canvasElement, "warehouse-orders-handover");
    const dialog = await screen.findByTestId("handover-dialog");

    await userEvent.type(within(dialog).getByTestId("handover-scan"), `${resiOf(PACKED_HERE)}{Enter}`, { delay: 10 });
    await waitFor(() =>
      expect(within(dialog).getByTestId(`handover-entry-${resiOf(PACKED_HERE)}`)).toHaveAttribute("data-state", "handedOver"),
    );
    await expect(within(dialog).queryByTestId("handover-submit")).toBeNull();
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

/** Mass pickup on, the four Dikemas parcels scanned, then 103 (a wrong step) and 105 again. */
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

const THE_FOUR_PACKED = () => {
  withOrderStatus(102n, OrderStatus.PACKED)();
  withOrderStatus(110n, OrderStatus.PACKED)();
  return on110AsJnt();
};

/**
 * PER KURIR (acceptance order.md:207): mass pickup on, the good parcels counted by courier, most first and a tie in id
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

/** Mass pickup off: each good scan is handed over at once, and counted as it goes. */
export const HandoverCountsOneByOne: Story = {
  beforeEach: withOrderStatus(102n, OrderStatus.PACKED),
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

/** Finding a parcel in a sack: a wrong label is not it, the right one sounds a match — no server asked. */
export const FindParcelSoundsAMatch: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await userEvent.click(canvas.getByTestId("pick-tab-packed"));
    await rowOf(canvasElement, PACKED_HERE.id);
    await openMenuOf(canvasElement, PACKED_HERE.id);

    const item = await screen.findByTestId(`pick-queue-find-${PACKED_HERE.id}`);
    await waitFor(() => expect(item).toBeVisible());
    await userEvent.click(item);

    const dialog = await screen.findByTestId("find-parcel-dialog", {}, { timeout: 5000 });
    const scan = within(dialog).getByTestId("find-parcel-scan");

    await userEvent.type(scan, "NOT-THIS-ONE{Enter}", { delay: 10 });
    await waitFor(() => expect(within(dialog).getByTestId("find-parcel-result")).toHaveAttribute("data-match", "false"));

    await userEvent.type(scan, `${resiOf(PACKED_HERE)}{Enter}`, { delay: 10 });
    await waitFor(() => expect(within(dialog).getByTestId("find-parcel-result")).toHaveAttribute("data-match", "true"));
  },
};

/**
 * THE ACTIONS ARE ON SCREEN FROM THE START (owner). With nothing ticked the bar says to tick, the actions
 * that need a selection are off, and Export is on (the whole filtered list); a tick turns them on.
 */
export const TheActionsAreThereFromTheStart: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const order = NEW_HERE[0]!;
    await rowOf(canvasElement, order.id);

    await expect(canvas.getByTestId("pick-queue-bulk-hint")).toBeInTheDocument();
    await expect(canvas.getByTestId("pick-queue-bulk-move")).toBeDisabled();
    await expect(canvas.getByTestId("pick-queue-bulk-print")).toBeDisabled();
    await expect(canvas.getByTestId("pick-queue-bulk-handover")).toBeDisabled();
    await expect(canvas.getByTestId("pick-queue-bulk-export")).toBeEnabled();

    await userEvent.click(within(canvas.getByTestId(`pick-queue-select-${order.id}`)).getByRole("checkbox", { hidden: true }));
    await waitFor(() => expect(canvas.getByTestId("pick-queue-bulk-count")).toHaveTextContent("1 selected"));
    await expect(canvas.getByTestId("pick-queue-bulk-print")).toBeEnabled();
    await expect(canvas.getByTestId("pick-queue-bulk-handover")).toBeEnabled();

    await userEvent.click(canvas.getByTestId("pick-queue-bulk-clear"));
    await waitFor(() => expect(canvas.getByTestId("pick-queue-bulk-hint")).toBeInTheDocument());
  },
};

/**
 * HAND OVER TAKES THE PACKED ONLY — a ticked order still waiting to be confirmed is skipped, and the toast says it is
 * not packed yet (the handover is packed → shipping, one-status-change-for-every-plain-move).
 */
export const HandOverSkipsWhatIsNotPacked: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await tick(canvasElement, NEW_HERE[0]!.id);

    await userEvent.click(canvas.getByTestId("pick-queue-bulk-handover"));
    await expect((await screen.findAllByText("1 not packed yet — skipped")).length).toBeGreaterThan(0);
  },
};

// NOTHING MATCHES (an-empty-list-shows-a-hint) — opened at a search no order has.
const AtNoMatch = routedPage(
  [{ path: "/warehouse-orders", element: <PickQueuePage /> }],
  "/warehouse-orders?step=all&q=zzz-no-such-order",
);

/**
 * AN EMPTY LIST SAYS WHY AND WHAT NEXT (an-empty-list-shows-a-hint): a search that matches nothing shows the hint with
 * its own Clear Filters, the pager stays on screen, and clearing brings the rows back.
 */
export const NothingMatchesSaysSoAndClears: Story = {
  render: () => <AtNoMatch />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByTestId("pick-queue-empty", {}, { timeout: 4000 });

    await expect(empty).toHaveTextContent("No orders match these filters.");
    await expect(canvas.getByTestId("pick-queue-pager")).toBeInTheDocument();

    await userEvent.click(within(empty).getByTestId("pick-queue-empty-clear"));
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    await expect(canvas.getByTestId("warehouse-orders-search")).toHaveValue("");
  },
};

export const ARowOpensThePickList: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = await rowOf(canvasElement, NEW_HERE[0]!.id);

    const seller = teams.find((team) => team.id === NEW_HERE[0]!.teamId)!;
    await userEvent.click(await within(row).findByText(seller.name, { exact: false }));
    await waitFor(() => expect(canvas.getByTestId("at-pick-order")).toBeInTheDocument());
  },
};

export const ASellingTeamIsTurnedAway: Story = {
  beforeEach: asTeam(SELLER.id),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("pick-queue-not-warehouse")).toBeInTheDocument());
  },
};

/**
 * EVERY GAP IS CLOSED — the list carries no ⚠ any more: the label lookup is the server's (`resiLookup` gone), and the one
 * mark left, the barcode, lives on the pick page's item scan.
 */
export const NoMarkIsLeft: Story = {
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    await expect(screen.queryAllByTestId(/^not-implemented-/)).toHaveLength(0);

    await headerAction(canvasElement, "warehouse-orders-handover");
    await screen.findByTestId("handover-dialog");
    await expect(screen.queryAllByTestId(/^not-implemented-/)).toHaveLength(0);
  },
};

/**
 * THE BAR EXPORTS THE SELECTION WHEN THERE IS ONE (the-bulk-actions-are-always-on-screen) — in the warehouse's
 * columns, only the ticked order.
 */
export const ExportTakesTheTickedRows: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const order = NEW_HERE[0]!;

    await rowOf(canvasElement, order.id);
    await userEvent.click(within(canvas.getByTestId(`pick-queue-select-${order.id}`)).getByRole("checkbox", { hidden: true }));
    await userEvent.click(canvas.getByTestId("pick-queue-bulk-export"));

    await expect(await screen.findByText("Export ready — the file is downloading")).toBeInTheDocument();

    const asked = orderExportScenario.last!;
    await expect(asked.view).toBe(OrderExportView.WAREHOUSE);
    await expect(asked.orderIds).toEqual([order.id]);
  },
};


/** The ticked rows' ids in the order the screen lists them — the order the labels are printed in. */
function listedOrder(canvasElement: HTMLElement, ids: bigint[]): bigint[] {
  const wanted = new Set(ids.map(String));
  const listed = [...canvasElement.querySelectorAll("[data-testid^='pick-queue-select-']")]
    .map((el) => el.getAttribute("data-testid")!.replace("pick-queue-select-", ""))
    .filter((id) => wanted.has(id));

  return [...new Set(listed)].map((id) => BigInt(id));
}

async function tick(canvasElement: HTMLElement, id: bigint) {
  const canvas = within(canvasElement);
  await rowOf(canvasElement, id);
  await userEvent.click(within(canvas.getByTestId(`pick-queue-select-${id}`)).getByRole("checkbox", { hidden: true }));
}

/** The orders the print page lists, in its order — a table row on a desktop, a block on a phone. */
function printedRows(canvasElement: HTMLElement): string[] {
  return [...canvasElement.querySelectorAll("[data-testid^='print-receipts-row-'], [data-testid^='print-receipts-block-']")].map(
    (el) => el.getAttribute("data-testid")!.replace(/^print-receipts-(row|block)-/, ""),
  );
}

/**
 * CETAK RESI OPENS THE PRINT PAGE (the-print-page-and-the-courier-count-prototype-is-accepted): the ticked rows land on
 * the print page in the list's order, read there in ONE OrderPrintByIds for all of them; the click prints nothing and
 * moves nothing — the page's Print does. Back returns to the list. The page itself: Pages/Warehouse/PrintReceipts.
 */
export const CetakResiOpensThePrintPage: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [a, b, c] = [NEW_HERE[0]!, NEW_HERE[1]!, NEW_HERE[2]!];
    const open = spyOn(window, "open").mockReturnValue(null);

    for (const order of [a, b, c]) await tick(canvasElement, order.id);
    await waitFor(() => expect(canvas.getByTestId("pick-queue-bulk-count")).toHaveTextContent("3 selected"));
    const sent = listedOrder(canvasElement, [a.id, b.id, c.id]);

    await userEvent.click(canvas.getByTestId("pick-queue-bulk-print"));

    await waitFor(() => expect(canvas.getByTestId("print-receipts-heading")).toHaveTextContent("Print Labels · 3 Orders"), {
      timeout: 4000,
    });
    await waitFor(() => expect(printedRows(canvasElement)).toEqual(sent.map(String)));
    await expect(orderPrintScenario.calls.at(-1)).toEqual({ teamId: WAREHOUSE.id, orderIds: sent });
    await expect(orderPrintScenario.calls.every((call) => call.orderIds.length === 3)).toBe(true);
    await expect(orderLabelScenario.last).toBeUndefined();
    await expect(open).not.toHaveBeenCalled();
    await expect(statusChangeScenario.calls).toHaveLength(0);

    await userEvent.click(canvas.getByTestId("print-receipts-back"));
    await expect(await canvas.findByTestId("pick-queue-bulk-bar", {}, { timeout: 4000 })).toBeInTheDocument();
    open.mockRestore();
  },
};

/**
 * A ROW'S PRINT LABEL OPENS THE PRINT PAGE WITH THAT ONE ORDER (a-rows-print-label-opens-the-print-page) — the same page and
 * rules as Cetak Resi: Konfirmasi setelah dicetak is on, nothing is printed by the click, and the page's Print sends the
 * one order to OrderLabels and then moves it, Perlu konfirmasi, to Dikonfirmasi.
 */
export const PrintLabelOpensThePrintPageWithItsOrder: Story = {
  beforeEach: () => {
    orderLabelScenario.labelled = [NEW_HERE[0]!.id];
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const order = NEW_HERE[0]!;
    const open = spyOn(window, "open").mockReturnValue(null);

    await rowOf(canvasElement, order.id);
    await openMenuOf(canvasElement, order.id);
    const item = await screen.findByTestId(`pick-queue-print-${order.id}`);
    await waitFor(() => expect(item).toBeVisible());
    await userEvent.click(item);

    await waitFor(() => expect(canvas.getByTestId("print-receipts-heading")).toHaveTextContent("Print Labels · 1 Order"), {
      timeout: 4000,
    });
    await waitFor(() => expect(printedRows(canvasElement)).toEqual([String(order.id)]));
    await waitFor(() =>
      expect(canvas.getByTestId(`print-receipts-label-${order.id}`)).toHaveAttribute("data-label", "attached"),
    );
    await expect(
      within(canvas.getByTestId("print-receipts-status-change")).getByRole("checkbox", { hidden: true }),
    ).toBeChecked();
    await expect(orderLabelScenario.last).toBeUndefined();
    await expect(open).not.toHaveBeenCalled();

    await userEvent.click(canvas.getByTestId("print-receipts-print"));
    await waitFor(() => expect(orderLabelScenario.last).toEqual({ teamId: WAREHOUSE.id, orderIds: [order.id] }));
    await waitFor(() => expect(statusChangeScenario.calls).toHaveLength(1));
    await expect(statusChangeScenario.calls[0]).toEqual({
      teamId: WAREHOUSE.id,
      orderIds: [order.id],
      to: OrderStatus.PROCESSED,
    });
    open.mockRestore();
  },
};

// ── Scan Label (scan-label-opens-the-pick-page) ───────────────────────────────────────────────────────────────────
//
// The crew scans a parcel's label from the list's header; the code is asked of the server among this warehouse's orders.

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

/** What a handheld scanner does: types the whole code, then presses Enter. */
async function scan(input: HTMLElement, code: string) {
  await userEvent.type(input, `${code}{Enter}`, { delay: 10 });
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

// ── The handover's server lookup (two-orders-on-one-label-are-shown-not-chosen) ────────────────────────────────────

/** SEVERAL PACKED ORDERS ON ONE LABEL: the entry names every one, and NONE is handed over. */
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

/** …and a CANCELLED twin is skipped: the one live, packed order is handed over. */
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

// ── Retur (the-warehouse-list-has-a-returns-tab) ───────────────────────────────────────────────────────────────────

const RETURNED_ROW = orders.find((o) => o.id === 110n)!;

const AtReturnsProbe = routedPage(
  [
    { path: "/warehouse-orders", element: <><PickQueuePage /><LocationProbe /></> },
    marker("/warehouse-orders/:orderId", "at-pick-order"),
  ],
  "/warehouse-orders",
);

/**
 * RETUR IS BOTH — the parcels on their way back (110, `return`) and the ones accepted (102, `return_completed`), counted
 * together, after Sudah diserahkan, and kept in the URL; a pending order is not on it. A row opens its pick page.
 */
export const TheReturnsTabListsBoth: Story = {
  beforeEach: () => {
    returnAcceptScenario.inReturn = [110n];
    returnAcceptScenario.accepted = [102n];
  },
  render: () => <AtReturnsProbe />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tab = await canvas.findByTestId("pick-tab-return", {}, { timeout: 4000 });

    // After Sudah diserahkan, before Semua.
    const order = [...canvasElement.querySelectorAll("[data-testid^='pick-tab-']:not([data-testid^='pick-tab-count-'])")].map(
      (el) => el.getAttribute("data-testid"),
    );
    await expect(order).toEqual([
      "pick-tab-toConfirm",
      "pick-tab-confirm",
      "pick-tab-packed",
      "pick-tab-handover",
      "pick-tab-return",
      "pick-tab-all",
    ]);
    await waitFor(() => expect(canvas.getByTestId("pick-tab-count-return")).toHaveTextContent("2"));

    await userEvent.click(tab);
    await rowOf(canvasElement, 110n);
    await rowOf(canvasElement, 102n);
    await noRowOf(canvasElement, 101n);
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("step=return"));

    const kenanga = teams.find((team) => team.id === RETURNED_ROW.teamId)!;
    await userEvent.click(await within(await rowOf(canvasElement, 110n)).findByText(kenanga.name, { exact: false }));
    await waitFor(() => expect(canvas.getByTestId("at-pick-order")).toBeInTheDocument());
  },
};

/**
 * THE CONFIGURED RETURN WAREHOUSE SEES WHAT IS COMING BACK TO IT (a-return-may-land-in-another-warehouse). Order 109 is
 * Toko Melati's and ships from Gudang Cabang — but Melati returns to Gudang Pusat, so once it is a return it is on Gudang
 * Pusat's Retur tab, beside its own. Before it is a return it is none of Gudang Pusat's business.
 */
export const TheReturnWarehouseListsReturnsItDidNotShip: Story = {
  beforeEach: withOrdersInReturn(109n),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("pick-tab-return", {}, { timeout: 4000 }));
    await rowOf(canvasElement, 109n);

    await userEvent.click(canvas.getByTestId("pick-tab-all"));
    await rowOf(canvasElement, 109n);
  },
};

/** …and not before: the same order, still processed at Gudang Cabang, is on none of Gudang Pusat's tabs. */
export const AnotherWarehousesLiveOrderIsNotListed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("pick-tab-all", {}, { timeout: 4000 }));
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    await noRowOf(canvasElement, 109n);
  },
};

// ── Receive a Return (a-return-is-received-by-search-then-forced, B) ───────────────────────────────────────────────
//
// The crew has a returned parcel in its hands: scan the label or type the ref, and the order is found among this
// warehouse's — then accepted, forced first, or refused in a sentence.

const RETURNED = orders.find((o) => o.id === 110n)!; // Kenanga's, ships from here — read in `return`
const SHIPPED_HERE = orders.find((o) => o.id === 106n)!; // Melati's, handed over here — read as `shipped`
const PENDING_HERE = orders.find((o) => o.id === 101n)!; // Melati's, never left the building
const SHIPS_ELSEWHERE = orders.find((o) => o.warehouseId !== WAREHOUSE.id)!; // 107, Gudang Cabang's

/** Opens Receive a Return from the header and answers its input, focused. */
async function openReceive(canvasElement: HTMLElement) {
  await headerAction(canvasElement, "pick-queue-receive");
  const input = await screen.findByTestId("receive-return-input");
  await waitFor(() => expect(input).toBeVisible());
  await waitFor(() => expect(input).toHaveFocus());

  return input;
}

/**
 * ALREADY IN RETURN — customer service claimed it first. The scanned tracking number finds it, with its shop and customer,
 * and — Kenanga returning to this warehouse — its one step is Accept Return, which opens the accept page.
 */
export const ReceiveFindsAnOrderAlreadyInReturn: Story = {
  beforeEach: [withOrdersInReturn(RETURNED.id), withReturnWarehouse(RETURNED.teamId, WAREHOUSE.id)],
  play: async ({ canvasElement }) => {
    const input = await openReceive(canvasElement);
    await scan(input, RETURNED.receiptCode);

    const row = await screen.findByTestId("receive-return-row-110");
    await expect(row).toHaveTextContent("#110");
    await expect(row).toHaveTextContent(RETURNED.orderExternalRefId!);
    await expect(row).toHaveTextContent(RETURNED.customerName);
    await expect(row).toHaveTextContent("Return");
    await waitFor(() => expect(screen.getByTestId("receive-return-shop-110")).toHaveTextContent("Kenanga Official"));
    await expect(screen.queryByTestId("receive-return-force-110")).toBeNull();

    await userEvent.click(screen.getByTestId("receive-return-accept-110"));
    await waitFor(() => expect(within(canvasElement).getByTestId("at-return-accept")).toBeInTheDocument());
    await expect(returnAcceptScenario.calls).toBe(0);
  },
};

/** …and once accepted, the parcel is received: saying so is all that is left. */
export const ReceiveSaysAnAcceptedReturnIsDone: Story = {
  beforeEach: () => {
    returnAcceptScenario.accepted = [RETURNED.id];
  },
  play: async ({ canvasElement }) => {
    const input = await openReceive(canvasElement);
    await scan(input, RETURNED.receiptCode);

    await waitFor(() => expect(screen.getByTestId("receive-return-reason-110")).toHaveTextContent("already accepted"));
    await expect(screen.queryByTestId("receive-return-accept-110")).toBeNull();
  },
};

/**
 * NOT A RETURN YET — the parcel beat customer service to it. A shipped order offers Force Return, which confirms in the
 * owner's words, moves the order to `return`, and goes straight on to the accept page.
 */
export const ReceiveForcesAShippedOrderThenAccepts: Story = {
  beforeEach: withOrderStatus(SHIPPED_HERE.id, OrderStatus.SHIPPED),
  play: async ({ canvasElement }) => {
    const input = await openReceive(canvasElement);
    await scan(input, SHIPPED_HERE.orderExternalRefId!);

    const row = await screen.findByTestId("receive-return-row-106");
    await expect(row).toHaveTextContent("Shipped");
    await expect(screen.queryByTestId("receive-return-accept-106")).toBeNull();

    await userEvent.click(screen.getByTestId("receive-return-force-106"));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await expect(screen.getByText('Order #106 is "Shipped". Mark it as returned so you can accept it?')).toBeInTheDocument();
    await expect(confirm).toHaveTextContent("Force Return");
    await userEvent.click(confirm);

    // Straight on to the accept — no second search, no second press.
    await waitFor(() => expect(within(canvasElement).getByTestId("at-return-accept")).toBeInTheDocument());
    await expect(returnAcceptScenario.inReturn).toContain(106n);
  },
};

/**
 * NOT FOUND, SAID PLAINLY — a number nobody has, and a real tracking number of an order that ships from Gudang Cabang:
 * neither is this warehouse's, so neither is found.
 */
export const ReceiveNotFound: Story = {
  play: async ({ canvasElement }) => {
    const input = await openReceive(canvasElement);

    await scan(input, "JX9999999999");
    const empty = await screen.findByTestId("receive-return-empty");
    await expect(empty).toHaveTextContent("No order of this warehouse matches JX9999999999.");

    await scan(input, SHIPS_ELSEWHERE.receiptCode);
    await waitFor(() =>
      expect(screen.getByTestId("receive-return-empty")).toHaveTextContent(`matches ${SHIPS_ELSEWHERE.receiptCode}.`),
    );
    await expect(screen.queryByTestId(`receive-return-row-${SHIPS_ELSEWHERE.id}`)).toBeNull();
  },
};

/** A PENDING ORDER NEVER LEFT — found, and told why it cannot come back as a return: no Force, no Accept. */
export const ReceiveAnOrderThatCannotBeReturned: Story = {
  play: async ({ canvasElement }) => {
    const input = await openReceive(canvasElement);
    await scan(input, PENDING_HERE.orderExternalRefId!);

    const reason = await screen.findByTestId("receive-return-reason-101");
    await expect(reason).toHaveTextContent('Order #101 is still "Pending" — its goods never left the warehouse');
    await expect(screen.queryByTestId("receive-return-force-101")).toBeNull();
    await expect(screen.queryByTestId("receive-return-accept-101")).toBeNull();
  },
};

// ── Who may write (the-admin-team-monitors-read-only) ──────────────────────────────────────────────────────────────

/**
 * A MONITOR SEES NO WRITES. The admin team reading Gudang Pusat finds the rows, Scan Label (it only reads), Print Labels
 * and Export — and no Scan Handover, no Receive a Return, no Change Step, no Hand Over, and no move in a row's menu.
 */
export const AMonitorSeesNoWrites: Story = {
  beforeEach: () => {
    asAdminTeam()();
    asTeam(WAREHOUSE.id)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await expect(canvas.getByTestId("warehouse-orders-scan-label")).toBeInTheDocument();
    await expect(canvas.queryByTestId("warehouse-orders-actions")).toBeNull();
    await expect(canvas.queryByTestId("warehouse-orders-handover")).toBeNull();
    await expect(canvas.queryByTestId("pick-queue-receive")).toBeNull();

    await expect(canvas.queryByTestId("pick-queue-bulk-move")).toBeNull();
    await expect(canvas.queryByTestId("pick-queue-bulk-handover")).toBeNull();
    await expect(canvas.getByTestId("pick-queue-bulk-print")).toBeInTheDocument();
    await expect(canvas.getByTestId("pick-queue-bulk-export")).toBeEnabled();

    // A to-confirm row: no Konfirmasi button, and its menu has no Move to Confirmed — only what reads.
    const order = NEW_HERE[0]!;
    await expect(canvas.queryByTestId(`pick-queue-step-${order.id}`)).toBeNull();
    await openMenuOf(canvasElement, order.id);
    await waitFor(() => expect(screen.getByTestId(`pick-queue-print-${order.id}`)).toBeVisible());
    await expect(screen.queryByTestId(`pick-queue-move-${order.id}-confirm`)).toBeNull();
    await expect(screen.queryAllByTestId(new RegExp(`^pick-queue-move-${order.id}-`))).toHaveLength(0);
  },
};

/**
 * ON A PHONE the header stays one row: the title, the team, then Kemas Pesanan as its own icon — pinned, the crew's action
 * on almost every order (scan-label-stays-an-icon-on-a-phone, its 🔄: the pinned icon is Kemas Pesanan since #182) — and
 * one ⋯ holding Scan Handover and Receive a Return by name (a-phone-header-action-is-an-icon).
 */
export const Phone: Story = {
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    const menu = canvas.queryByTestId("warehouse-orders-actions");
    // The runner's canvas decides the shell: on a desktop-width canvas the header keeps its labelled buttons.
    if (!menu) {
      await expect(canvas.getByTestId("warehouse-orders-pick-station")).toHaveTextContent("Pack Orders");
      return;
    }

    const title = canvas.getByRole("heading", { name: "Orders" });
    const centre = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      return r.top + r.height / 2;
    };
    await expect(Math.abs(centre(title) - centre(menu))).toBeLessThan(8);

    // Kemas Pesanan is an icon on the title's row, named for a screen reader — not a line of the menu.
    const scan = canvas.getByTestId("warehouse-orders-pick-station");
    await expect(scan).toHaveAttribute("aria-label", "Pack Orders");
    await expect(Math.abs(centre(title) - centre(scan))).toBeLessThan(8);

    await userEvent.click(menu);
    for (const [id, name] of [
      ["warehouse-orders-handover", "Scan Handover"],
      ["pick-queue-receive", "Receive a Return"],
    ] as const) {
      const item = await screen.findByTestId(id);
      await waitFor(() => expect(item).toBeVisible());
      await expect(item).toHaveTextContent(name);
    }
  },
};
