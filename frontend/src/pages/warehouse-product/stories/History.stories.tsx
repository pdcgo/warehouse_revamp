import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { productHistoryForStory, productPlacesForStory } from "../../../../.storybook/batchStub";
import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { inventoryClient } from "../../../api/clients";
import { MovementKind } from "../../../gen/warehouse/inventory/v1/inventory_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { formatRupiah } from "../../../lib/money";
import { userEvent } from "../../../lib/userEventStory";
import { AtBeras, BERAS, besideTheSidebarOnADesktop, loaded, tr } from "./kit";
import { testsAt } from "../../../../.storybook/testViewport";

// THE TWO LEDGERS — Riwayat Stok and Riwayat Penempatan, sections of the page since #446 (they were tabs): every movement
// here, filterable by batch; the put-aways and the moves between racks, filterable by rack and batch — over the loaded
// rows, as the tabs did. docs/acceptances/inventory/transaction.md's `frontend` givens 2, 4 and 7, as the given's
// `warehouse:owner` (backlog #196), and the ledgers' own rules (#142/#143/#157/#158). Gudang Pusat's (11) Beras (74)
// stands for the seed's `Product 1`; A-01-1 (41) and A-01-2 (42) for `Rack 1` and `Rack 2`; its batches 7 and 9
// (restocks #1007 and #1009). The rows are what the server's StockHistory answers (batchStub's `productHistoryForStory`),
// newest first.

const meta = {
  title: "Pages/Warehouse/Products/Detail/History",
  component: AtBeras,
  parameters: { signedIn: true, dataRouter: true },
  decorators: [besideTheSidebarOnADesktop],
  globals: testsAt("desktop1440"),
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_OWNER)();
    productPlacesForStory({ "74": [[41n, 5n], [42n, 2n]] });
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const BATCH = 7n;
const OTHER_BATCH = 9n;

const row = (id: bigint, kind: MovementKind, delta: bigint, balance: bigint, rackId: bigint, minutesAgo: number, batchId = BATCH) => ({
  id,
  kind,
  delta,
  balance,
  rackId,
  batchId,
  actorUserId: 61n,
  minutesAgo,
});

/** The page, its Stock History section drawn down to the given row. */
async function stockHistory(canvasElement: HTMLElement, waitRow: bigint) {
  const canvas = await loaded(canvasElement);
  await waitFor(() => expect(canvas.getByTestId(`wp-history-row-${waitRow}`)).toBeVisible(), { timeout: 5000 });
  return canvas;
}

/** A Stock History row's cell — When · What · By · Batch · Place · Change · After. */
function cell(canvas: ReturnType<typeof within>, id: bigint, i: number) {
  return canvas.getByTestId(`wp-history-row-${id}`).querySelectorAll(":scope > td")[i]!;
}

/**
 * transaction.md 2 — `warehouse:owner` wants to know what happened to a product's stock (Product 1 10 on Rack 1 · 3
 * taken for an order · the order then cancelled) → the cancelled order's units shown coming back, as a cancel.
 */
export const Transaction2ACancelComesBack: Story = {
  name: "transaction.md 2 — a cancel comes back",
  beforeEach: () => {
    productHistoryForStory(BERAS, [
      row(943n, MovementKind.CANCEL, 3n, 10n, 41n, 1),
      row(942n, MovementKind.PICK, -3n, 7n, 41n, 2),
      row(941n, MovementKind.RECEIVE, 10n, 10n, 41n, 3),
    ]);
  },
  play: async ({ canvasElement }) => {
    const canvas = await stockHistory(canvasElement, 943n);

    await expect(cell(canvas, 943n, 1)).toHaveTextContent("Cancelled");
    await expect(cell(canvas, 943n, 5)).toHaveTextContent("+3");
    await expect(cell(canvas, 942n, 1)).toHaveTextContent("Picked");
  },
};

/**
 * transaction.md 4 — `warehouse:owner` wants to know what happened to a product's stock (Product 1 10 on Rack 1, its
 * batch at Rp 10.000 · 3 transferred out to Warehouse 2 · 2 transferred in from Warehouse 2 · 2 returned by a buyer ·
 * recounted 1 short · price corrected to Rp 11.000) → each shown with its own kind: transferred out, transferred in,
 * returned, counted, price corrected.
 */
export const Transaction4EachByItsOwnKind: Story = {
  name: "transaction.md 4 — each by its own kind",
  beforeEach: () => {
    productHistoryForStory(BERAS, [
      {
        ...row((1n << 47n) | 956n, MovementKind.REVALUATION, 0n, 10n, 0n, 1),
        reason: "harga supplier naik",
        priceUnitBefore: 10_000,
        priceUnitAfter: 11_000,
        valueChange: 10_000,
      },
      row(955n, MovementKind.ADJUST, -1n, 10n, 41n, 2),
      row(954n, MovementKind.RETURN, 2n, 11n, 41n, 3),
      row(953n, MovementKind.TRANSFER_IN, 2n, 9n, 41n, 4),
      row(952n, MovementKind.TRANSFER_OUT, -3n, 7n, 41n, 5),
      row(951n, MovementKind.RECEIVE, 10n, 10n, 41n, 6),
    ]);
  },
  play: async ({ canvasElement }) => {
    const canvas = await stockHistory(canvasElement, 952n);

    await expect(cell(canvas, 952n, 1)).toHaveTextContent("Transferred out");
    await expect(cell(canvas, 953n, 1)).toHaveTextContent("Transferred in");
    await expect(cell(canvas, 954n, 1)).toHaveTextContent("Returned");
    await expect(cell(canvas, 955n, 1)).toHaveTextContent("Counted");
    const price = (1n << 47n) | 956n;
    await expect(cell(canvas, price, 1)).toHaveTextContent("Price corrected");
    await expect(cell(canvas, price, 1)).toHaveTextContent(`${formatRupiah(10_000)} → ${formatRupiah(11_000)}`);
  },
};

/**
 * transaction.md 7 — `warehouse:owner` wants to know what happened to a product's stock (Product 1 moved on Rack 1 and
 * on Rack 2 · filter rack: Rack 2) → only Rack 2's movements.
 */
export const Transaction7OnlyTheRacksMovements: Story = {
  name: "transaction.md 7 — filter rack",
  beforeEach: () => {
    productHistoryForStory(BERAS, [
      row(965n, MovementKind.MOVE, 1n, 6n, 41n, 1),
      row(964n, MovementKind.MOVE, -1n, 2n, 42n, 1),
      row(963n, MovementKind.MOVE, 3n, 3n, 42n, 2),
      row(962n, MovementKind.MOVE, -3n, 5n, 41n, 2),
      row(961n, MovementKind.RECEIVE, 8n, 8n, 41n, 3),
    ]);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("wp-placement-history-row-961")).toBeVisible(), { timeout: 5000 });

    const racks = canvas.getByTestId("wp-ph-rack-filter") as HTMLSelectElement;
    const rack2 = [...racks.options].find((o) => o.text.trim() === "A-01-2");
    await userEvent.selectOptions(racks, rack2!);

    // Only A-01-2's two legs are left — none of A-01-1's.
    await waitFor(() => expect(canvas.queryByTestId("wp-placement-history-row-961")).toBeNull());
    const ids = [...canvas.getByTestId("wp-placement-history-table").querySelectorAll("tbody > tr")].map((tr) =>
      tr.getAttribute("data-testid"),
    );
    await expect(ids).toEqual(["wp-placement-history-row-964", "wp-placement-history-row-963"]);
  },
};

// STOCK HISTORY NAMES EACH MOVEMENT'S BATCH AND KIND (#142/#143 — transaction.md givens 1–4): every row names the batch
// its units came from, a cancel, a broken and a found unit say so, and a price correction is listed — *Price corrected ·
// from → to*, on no rack. A receipt onto the unplaced pile names the pile in words (#135).
const PRICE_ROW = (1n << 47n) | 900n;

export const StockHistoryNamesEachBatchAndKind: Story = {
  name: "Stock History · batch and kind",
  beforeEach: () => {
    productHistoryForStory(BERAS, [
      {
        ...row(PRICE_ROW, MovementKind.REVALUATION, 0n, 7n, 0n, 1),
        reason: "harga supplier naik",
        priceUnitBefore: 10_000,
        priceUnitAfter: 11_000,
        valueChange: 7_000,
      },
      row(908n, MovementKind.FOUND, 1n, 5n, 41n, 2),
      row(907n, MovementKind.BROKEN, -1n, 2n, 42n, 3, OTHER_BATCH),
      row(906n, MovementKind.CANCEL, 3n, 4n, 41n, 4),
      row(905n, MovementKind.PICK, -3n, 1n, 41n, 5),
      row(904n, MovementKind.MOVE, 2n, 3n, 42n, 6),
      row(903n, MovementKind.MOVE, -2n, 4n, 41n, 6),
      row(902n, MovementKind.RECEIVE, 6n, 6n, 41n, 7),
      row(901n, MovementKind.RECEIVE, 1n, 1n, 0n, 8),
    ]);
  },
  play: async ({ canvasElement }) => {
    const canvas = await stockHistory(canvasElement, 906n);

    await expect(cell(canvas, 906n, 1)).toHaveTextContent("Cancelled");
    await expect(cell(canvas, 907n, 1)).toHaveTextContent("Broken");
    await expect(cell(canvas, 908n, 1)).toHaveTextContent("Found");
    await expect(cell(canvas, 905n, 1)).toHaveTextContent("Picked");
    await expect(cell(canvas, 904n, 1)).toHaveTextContent("Moved");
    await expect(cell(canvas, 901n, 4)).toHaveTextContent(tr("racks.select.unplaced"));

    // The price correction, said as one: its price from → to and why, on no rack, its batch named.
    await expect(cell(canvas, PRICE_ROW, 1)).toHaveTextContent("Price corrected");
    await expect(cell(canvas, PRICE_ROW, 1)).toHaveTextContent(`${formatRupiah(10_000)} → ${formatRupiah(11_000)}`);
    await expect(canvas.getByTestId(`wp-history-row-${PRICE_ROW}-price`)).toHaveTextContent(`${formatRupiah(10_000)} → ${formatRupiah(11_000)}`);
    await expect(canvas.getByTestId(`wp-history-row-${PRICE_ROW}-reason`)).toHaveTextContent("harga supplier naik");
    await expect(cell(canvas, PRICE_ROW, 4)).toHaveTextContent("—");

    // Every row names its batch — the move's two legs too.
    for (const id of [PRICE_ROW, 908n, 906n, 905n, 904n, 903n, 902n]) {
      await expect(cell(canvas, id, 3)).toHaveTextContent(`#${BATCH}`);
    }
    await expect(cell(canvas, 907n, 3)).toHaveTextContent(`#${OTHER_BATCH}`);

    // The batch filter keeps that batch's movements only (given 5).
    await userEvent.selectOptions(canvas.getByTestId("wp-history-batch-filter"), BATCH.toString());
    await waitFor(() => expect(canvas.queryByTestId("wp-history-row-907")).toBeNull());
    await expect(canvas.getByTestId("wp-history-row-906")).toBeVisible();

    // Placement History is the put-aways and the moves — never the pick (givens 6–7, #158) — each naming its batch too.
    await expect(canvas.getByTestId("wp-placement-history-row-904")).toBeVisible();
    await expect(canvas.getByTestId("wp-placement-history-row-903")).toBeVisible();
    await expect(canvas.getByTestId("wp-placement-history-row-902")).toBeVisible();
    await expect(canvas.queryByTestId("wp-placement-history-row-905")).toBeNull();
    await expect(canvas.getByTestId("wp-placement-history-row-904")).toHaveTextContent(`#${BATCH}`);
  },
};

// THE BATCH FILTER NAMES A BATCH BY ITS OWN NUMBER (#157 — transaction.md given 5, *"filter: batch #12"*; Errors entry
// the-batch-filter-names-a-batch-by-its-restock): an option reads what the Batch column beside it and the batch's own
// page (*Batch #12*) call the batch — never its restock's number. Placement History's batch filter offers the same.
export const TheBatchFilterNamesTheBatchByItsNumber: Story = {
  name: "Batch filter · the batch's own number",
  beforeEach: () => {
    productHistoryForStory(BERAS, [
      row(913n, MovementKind.BROKEN, -1n, 1n, 42n, 1, OTHER_BATCH),
      row(912n, MovementKind.SAMPLE, -1n, 5n, 41n, 2, BATCH),
      row(911n, MovementKind.RECEIVE, 2n, 2n, 42n, 3, OTHER_BATCH),
      row(910n, MovementKind.RECEIVE, 6n, 6n, 41n, 4, BATCH),
    ]);
  },
  play: async ({ canvasElement }) => {
    const canvas = await stockHistory(canvasElement, 911n);

    // Every option but "All" reads its batch's own number — its value is that batch, as the filtering compares.
    const named = (select: HTMLSelectElement) => [...select.options].filter((o) => o.value !== "").map((o) => [o.value, o.text.trim()]);
    const filter = canvas.getByTestId("wp-history-batch-filter") as HTMLSelectElement;
    await waitFor(() => expect(named(filter)).toEqual([["7", "#7"], ["9", "#9"]]));
    await expect(filter).not.toHaveTextContent("#1009");

    // What the Batch column calls batch 9 is an option's name — picking it leaves batch 9's rows only.
    const column = cell(canvas, 911n, 3).textContent?.trim();
    await expect(column).toBe(`#${OTHER_BATCH}`);
    const option = [...filter.options].find((o) => o.text.trim() === column);
    await expect(option?.value).toBe(OTHER_BATCH.toString());
    await userEvent.selectOptions(filter, option!);
    await waitFor(() => expect(canvas.queryByTestId("wp-history-row-912")).toBeNull());
    await expect(canvas.queryByTestId("wp-history-row-910")).toBeNull();
    await expect(canvas.getByTestId("wp-history-row-911")).toBeVisible();
    await expect(canvas.getByTestId("wp-history-row-913")).toBeVisible();

    // Placement History's batch filter: the same names.
    await expect(named(canvas.getByTestId("wp-ph-batch-filter") as HTMLSelectElement)).toEqual([["7", "#7"], ["9", "#9"]]);
  },
};

// PLACEMENT HISTORY IS THE PUT-AWAYS AND THE MOVES, IN ONE READ (#158 — transaction.md given 6, *"a row: received onto
// rack A, +10, with who and when"*; Errors entry placement-history-leaves-out-the-receipt): the section asks StockHistory
// for RECEIVE + MOVE together (`kinds`) — one request, never the pick or a sample. A receipt reads there as Stock History
// words it, and a rack only received onto — one the product has since LEFT (A-01-2, not where it sits now) — is named by
// its code from the warehouse's rack list, and offered by the Rack filter (given 7 relies on it).
export const PlacementHistoryListsThePutAwaysAndTheMoves: Story = {
  name: "Placement History · put-aways and moves",
  beforeEach: () => {
    productPlacesForStory({ "74": [[41n, 5n], [43n, 2n]] });
    productHistoryForStory(BERAS, [
      row(926n, MovementKind.SAMPLE, -1n, 1n, 43n, 1),
      row(925n, MovementKind.PICK, -2n, 2n, 43n, 2),
      row(924n, MovementKind.MOVE, 4n, 4n, 43n, 3),
      row(923n, MovementKind.MOVE, -4n, 2n, 41n, 3),
      row(922n, MovementKind.RECEIVE, 3n, 3n, 42n, 4),
      row(921n, MovementKind.RECEIVE, 6n, 6n, 41n, 5),
    ]);
    const spy = spyOn(inventoryClient, "stockHistory");

    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // ONE read asks the put-aways and the moves — `kinds`, no single kind — beside the Stock History's own read (and the
    // last stock-take's): one placement request per load of the page, never a second one for the receipts.
    type Req = { filter?: { kind?: MovementKind; kinds?: MovementKind[] } };
    const asked = (inventoryClient.stockHistory as unknown as { mock: { calls: [Req][] } }).mock.calls.map((c) => c[0].filter ?? {});
    const placement = asked.filter((f) => (f.kinds ?? []).length > 0);
    const everything = asked.filter((f) => (f.kinds ?? []).length === 0 && (f.kind ?? MovementKind.UNSPECIFIED) === MovementKind.UNSPECIFIED);
    await expect(placement.length).toBeGreaterThan(0);
    await expect(placement).toHaveLength(everything.length);
    await expect(asked.filter((f) => f.kind === MovementKind.MOVE || f.kind === MovementKind.RECEIVE)).toHaveLength(0);
    for (const f of placement) {
      await expect(f.kinds).toEqual([MovementKind.RECEIVE, MovementKind.MOVE]);
      await expect(f.kind).toBeUndefined();
    }

    await waitFor(() => expect(canvas.getByTestId("wp-placement-history-row-921")).toBeVisible(), { timeout: 5000 });

    // The receipts and the move's two legs, newest first — no pick, no sample.
    const ids = [...canvas.getByTestId("wp-placement-history-table").querySelectorAll("tbody > tr")].map((tr) =>
      tr.getAttribute("data-testid"),
    );
    await expect(ids).toEqual([924n, 923n, 922n, 921n].map((id) => `wp-placement-history-row-${id}`));

    // A receipt reads as Stock History words it: When · What · By · Batch · Place · Change · After.
    const cells = (testId: string) => [...canvas.getByTestId(testId).querySelectorAll(":scope > td")].map((td) => td.textContent?.trim() ?? "");
    const receipt = cells("wp-placement-history-row-921");
    await expect(receipt[1]).toBe("Received");
    // The rack as a pill: its code, its name beside it (a-rack-is-a-pill-with-the-rack-icon).
    await expect(receipt[4]).toMatch(/^A-01-1\s*Aisle A bawah$/);
    await expect(receipt[5]).toBe("+6");
    await expect(receipt[2]).not.toBe("");
    await expect(receipt[0]).not.toBe("");
    // The rack it has left is named by its code and name too, never #42.
    await expect(cells("wp-placement-history-row-922")[4]).toMatch(/^A-01-2\s*Aisle A tengah$/);

    // The Rack filter offers the rack only received onto (A-01-2), and picking it leaves that receipt alone.
    const racks = canvas.getByTestId("wp-ph-rack-filter") as HTMLSelectElement;
    const a012 = [...racks.options].find((o) => o.text.trim() === "A-01-2");
    await expect(a012?.value).toBe("42");
    await userEvent.selectOptions(racks, a012!);
    await waitFor(() => expect(canvas.queryByTestId("wp-placement-history-row-921")).toBeNull());
    await expect(canvas.getByTestId("wp-placement-history-row-922")).toBeVisible();

    // The same receipt on Stock History reads the same, cell for cell — its When only as present: the stub stamps each
    // read at its own instant, and two reads may straddle a minute.
    const onHistory = cells("wp-history-row-921");
    await expect(onHistory.slice(1)).toEqual(receipt.slice(1));
    await expect(onHistory[0]).not.toBe("");
  },
};
