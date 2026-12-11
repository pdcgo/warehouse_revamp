import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, userEvent, waitFor, within } from "storybook/test";

import { productHistoryForStory, productPlacesForStory } from "../../../.storybook/batchStub";
import { asTeam, inTabTitleFrame, marker, routedPage, tabTitleIs } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { type HeldRpc, callsOf, holdRpc } from "../../../.storybook/holdRpc";
import { inventoryClient, productClient, rackClient, teamClient } from "../../api/clients";
import { MovementKind } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { formatRupiah } from "../../lib/money";
import { WarehouseProductPage } from "./index";

// ONE PRODUCT AS A WAREHOUSE HOLDS IT (#198) — Gudang Pusat's (11) Beras Pandan Wangi 5kg (74, Toko Melati's), read by
// its crew: what it is, where it sits, Move and Adjust. Beras holds 5 on A-01-1 and 2 on B-02-1 now (batchStub's
// `productPlacesForStory`). The tabs past Info read what the stub does not serve (cost layers, the stock summary) —
// these stories are about the page's head and its racks, and (#142/#143) its Stock History, whose rows a story gives
// through batchStub's `productHistoryForStory`.

const Routed = routedPage(
  [{ path: "/inventories/products/:productId", element: <WarehouseProductPage /> }, marker("/inventories/products", "at-products")],
  "/inventories/products/74",
);

const meta = {
  title: "Pages/Warehouse/Inventories/Products/Detail",
  component: Routed,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
    productPlacesForStory({ "74": [[41n, 5n], [43n, 2n]] });
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("warehouse-product-page", {}, { timeout: 5000 });
  return canvas;
}

/** The product, and the two things a person at the shelf can do to it. The browser tab names the product by its name
 * (the-browser-tab-names-the-page-and-its-record). */
export const Default: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("warehouse-product-page")).toHaveTextContent("Beras Pandan Wangi 5kg");
    await tabTitleIs("Beras Pandan Wangi 5kg · PDC Warehouse");
    await expect(canvas.getByTestId("warehouse-product-page")).toHaveTextContent("SKU-BERAS-5K");
    await expect(canvas.getByTestId("wp-action-move")).toBeVisible();
    await expect(canvas.getByTestId("wp-action-adjust")).toBeVisible();
  },
};

// A PHONE (every-page-has-a-mobile-story).
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("wp-action-adjust")).toBeVisible();
  },
};

// THE PRODUCT'S RACKS ARE READ ONCE (#133, the-speed-audits-old-findings-are-fixed-smallest-first) — the page's own
// ProductPlaces gives Move and Adjust each rack's figure; the two dialogs, mounted closed beside the page, read the same
// ProductPlaces again on every load.
export const TheRacksAreReadOnce: Story = {
  name: "Racks read once",
  beforeEach: () => {
    const spy = spyOn(inventoryClient, "productPlaces");

    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("wp-action-adjust"));
    await waitFor(() => expect(screen.getByTestId("adjust-dialog")).toBeVisible());

    // A-01-1 reads the page's figure: a recount to 3 is 5 before, down 2 (the-adjust-preview-shows-its-working).
    const trigger = screen.getByTestId("rack-select");
    const root = trigger.closest<HTMLElement>('[data-scope="select"][data-part="root"]')!;
    await userEvent.click(trigger);
    await waitFor(() => expect(within(root).getByTestId("rack-select-option-41")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(within(root).getByTestId("rack-select-option-41"));
    await userEvent.clear(screen.getByTestId("adjust-amount"));
    await userEvent.type(screen.getByTestId("adjust-amount"), "3", { delay: 40 });
    await waitFor(() => expect(screen.getByTestId("adjust-delta-before")).toHaveTextContent(/^5$/));
    await expect(screen.getByTestId("adjust-delta-diff")).toHaveTextContent(/^Decreased\s*−2$/);

    await expect((inventoryClient.productPlaces as unknown as { mock: { calls: unknown[] } }).mock.calls).toHaveLength(1);
  },
};

// THE PRODUCT'S READS GO OUT SIDE BY SIDE (#134, the-speed-audits-old-findings-are-fixed-smallest-first) — where it sits,
// what it cost, its ledgers and the warehouse's rack codes need only the address, so they are asked with the product
// itself, not after it: five round trips were one after another. The owner's name still waits for the product (it is the
// product's team), and the page still draws once all of it is in.
let productHeld: HeldRpc | undefined;

export const ItsReadsGoOutSideBySide: Story = {
  name: "Reads side by side",
  beforeEach: () => {
    // The catalogue entry answers late — the reads that used to queue behind it go out meanwhile.
    productHeld = holdRpc(productClient, "productByIds");
    const spies = [
      spyOn(inventoryClient, "productPlaces"),
      spyOn(inventoryClient, "stockCost"),
      spyOn(inventoryClient, "stockHistory"),
      spyOn(rackClient, "rackList"),
      spyOn(teamClient, "teamByIds"),
    ];

    return () => {
      productHeld?.restore();
      for (const spy of spies) spy.mockRestore();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Held: the product. Asked all the same — its places, its cost, its last count and both ledgers, the rack codes.
    await waitFor(
      () => {
        expect(callsOf(inventoryClient.productPlaces).length).toBeGreaterThan(0);
        expect(callsOf(inventoryClient.stockCost).length).toBeGreaterThan(0);
        expect(callsOf(inventoryClient.stockHistory).length).toBeGreaterThanOrEqual(3);
        expect(callsOf(rackClient.rackList).length).toBeGreaterThan(0);
      },
      { timeout: 5000 },
    );
    // The owner is the PRODUCT's team: that one waits for it. And nothing is drawn by halves.
    await expect(callsOf(teamClient.teamByIds)).toHaveLength(0);
    await expect(canvas.queryByTestId("warehouse-product-page")).toBeNull();

    productHeld?.release();
    const page = await loaded(canvasElement);

    await expect(page.getByTestId("warehouse-product-page")).toHaveTextContent("Beras Pandan Wangi 5kg");
    await waitFor(() => expect(callsOf(teamClient.teamByIds).length).toBeGreaterThan(0));
  },
};

// STOCK HISTORY NAMES EACH MOVEMENT'S BATCH AND KIND (#142/#143 — docs/acceptances/inventory/transaction.md givens 1–4):
// every row names the batch its units came from (the Batch column read "—" on every one), a cancel, a broken and a
// found unit say so (they read Returned and Counted), and a price correction is listed — *Price corrected · from → to*,
// on no rack. Beras's batches here are 7 and 9 (deliveries #1007 and #1009 in the batch filter).
const BERAS_BATCH = 7n;
const OTHER_BATCH = 9n;
const PRICE_ROW = (1n << 47n) | 900n;

export const StockHistoryNamesEachBatchAndKind: Story = {
  name: "Stock History · batch and kind",
  beforeEach: () => {
    const row = (id: bigint, kind: MovementKind, delta: bigint, balance: bigint, rackId: bigint, minutesAgo: number, batchId = BERAS_BATCH) =>
      ({ id, kind, delta, balance, rackId, batchId, actorUserId: 61n, minutesAgo });
    productHistoryForStory(74n, [
      {
        ...row(PRICE_ROW, MovementKind.REVALUATION, 0n, 7n, 0n, 1),
        reason: "harga supplier naik",
        priceUnitBefore: 10_000,
        priceUnitAfter: 11_000,
        valueChange: 7_000,
      },
      row(908n, MovementKind.FOUND, 1n, 5n, 41n, 2),
      row(907n, MovementKind.BROKEN, -1n, 2n, 43n, 3, OTHER_BATCH),
      row(906n, MovementKind.CANCEL, 3n, 4n, 41n, 4),
      row(905n, MovementKind.PICK, -3n, 1n, 41n, 5),
      row(904n, MovementKind.MOVE, 2n, 3n, 43n, 6),
      row(903n, MovementKind.MOVE, -2n, 4n, 41n, 6),
      row(902n, MovementKind.RECEIVE, 6n, 6n, 41n, 7),
    ]);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("wp-tab-history"));
    await waitFor(() => expect(canvas.getByTestId("wp-history-row-906")).toBeVisible(), { timeout: 5000 });

    // When · What · By · Batch · Place · Change · After.
    const cell = (id: bigint, i: number) => canvas.getByTestId(`wp-history-row-${id}`).querySelectorAll(":scope > td")[i]!;

    await expect(cell(906n, 1)).toHaveTextContent("Cancelled");
    await expect(cell(907n, 1)).toHaveTextContent("Broken");
    await expect(cell(908n, 1)).toHaveTextContent("Found");
    await expect(cell(905n, 1)).toHaveTextContent("Picked");
    await expect(cell(904n, 1)).toHaveTextContent("Moved");

    // The price correction, said as one: its price from → to and why, on no rack, its batch named.
    await expect(cell(PRICE_ROW, 1)).toHaveTextContent("Price corrected");
    await expect(cell(PRICE_ROW, 1)).toHaveTextContent(`${formatRupiah(10_000)} → ${formatRupiah(11_000)}`);
    await expect(canvas.getByTestId(`wp-history-row-${PRICE_ROW}-price`)).toHaveTextContent(`${formatRupiah(10_000)} → ${formatRupiah(11_000)}`);
    await expect(canvas.getByTestId(`wp-history-row-${PRICE_ROW}-reason`)).toHaveTextContent("harga supplier naik");
    await expect(cell(PRICE_ROW, 4)).toHaveTextContent("—");

    // Every row names its batch — the move's two legs too.
    for (const id of [PRICE_ROW, 908n, 906n, 905n, 904n, 903n, 902n]) {
      await expect(cell(id, 3)).toHaveTextContent(`#${BERAS_BATCH}`);
    }
    await expect(cell(907n, 3)).toHaveTextContent(`#${OTHER_BATCH}`);

    // The batch filter keeps that batch's movements only (given 5).
    await userEvent.selectOptions(canvas.getByTestId("wp-history-batch-filter"), BERAS_BATCH.toString());
    await waitFor(() => expect(canvas.queryByTestId("wp-history-row-907")).toBeNull());
    await expect(canvas.getByTestId("wp-history-row-906")).toBeVisible();

    // Placement History is the put-aways and the moves — never the pick (givens 6–7, #158) — each naming its batch too.
    await userEvent.click(canvas.getByTestId("wp-tab-placement-history"));
    await waitFor(() => expect(canvas.getByTestId("wp-placement-history-row-904")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("wp-placement-history-row-903")).toBeVisible();
    await expect(canvas.getByTestId("wp-placement-history-row-902")).toBeVisible();
    await expect(canvas.queryByTestId("wp-placement-history-row-905")).toBeNull();
    await expect(canvas.getByTestId("wp-placement-history-row-904")).toHaveTextContent(`#${BERAS_BATCH}`);
  },
};

// THE BATCH FILTER NAMES A BATCH BY ITS OWN NUMBER (#157 — docs/acceptances/inventory/transaction.md given 5, *"filter:
// batch #12"*; Errors entry the-batch-filter-names-a-batch-by-its-restock): an option reads what the Batch column beside
// it and the batch's own page (*Batch #12*) call the batch — never its restock's number, which read one batch #9 in the
// column and #1009 in the filter. A person picks the option that reads what the column reads, and gets that batch's rows.
// Placement History's batch filter offers the same options. Beras's batches 7 and 9 are restocks #1007 and #1009 here.
export const TheBatchFilterNamesTheBatchByItsNumber: Story = {
  name: "Batch filter · the batch's own number",
  beforeEach: () => {
    const row = (id: bigint, kind: MovementKind, delta: bigint, balance: bigint, rackId: bigint, minutesAgo: number, batchId: bigint) =>
      ({ id, kind, delta, balance, rackId, batchId, actorUserId: 61n, minutesAgo });
    productHistoryForStory(74n, [
      row(913n, MovementKind.BROKEN, -1n, 1n, 43n, 1, OTHER_BATCH),
      row(912n, MovementKind.SAMPLE, -1n, 5n, 41n, 2, BERAS_BATCH),
      row(911n, MovementKind.RECEIVE, 2n, 2n, 43n, 3, OTHER_BATCH),
      row(910n, MovementKind.RECEIVE, 6n, 6n, 41n, 4, BERAS_BATCH),
    ]);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("wp-tab-history"));
    await waitFor(() => expect(canvas.getByTestId("wp-history-row-911")).toBeVisible(), { timeout: 5000 });

    // Every option but "All" reads its batch's own number — its value is that batch, as the filtering compares.
    const named = (select: HTMLSelectElement) =>
      [...select.options].filter((o) => o.value !== "").map((o) => [o.value, o.text.trim()]);
    const filter = canvas.getByTestId("wp-history-batch-filter") as HTMLSelectElement;
    await waitFor(() => expect(named(filter)).toEqual([["7", "#7"], ["9", "#9"]]));
    await expect(filter).not.toHaveTextContent("#1009");

    // What the Batch column calls batch 9 is an option's name — picking it leaves batch 9's rows only.
    const column = canvas.getByTestId("wp-history-row-911").querySelectorAll(":scope > td")[3]!.textContent?.trim();
    await expect(column).toBe(`#${OTHER_BATCH}`);
    const option = [...filter.options].find((o) => o.text.trim() === column);
    await expect(option?.value).toBe(OTHER_BATCH.toString());
    await userEvent.selectOptions(filter, option!);
    await waitFor(() => expect(canvas.queryByTestId("wp-history-row-912")).toBeNull());
    await expect(canvas.queryByTestId("wp-history-row-910")).toBeNull();
    await expect(canvas.getByTestId("wp-history-row-911")).toBeVisible();
    await expect(canvas.getByTestId("wp-history-row-913")).toBeVisible();

    // Placement History's batch filter: the same names.
    await userEvent.click(canvas.getByTestId("wp-tab-placement-history"));
    await waitFor(() => expect(canvas.getByTestId("wp-placement-history-row-910")).toBeVisible(), { timeout: 5000 });
    await expect(named(canvas.getByTestId("wp-ph-batch-filter") as HTMLSelectElement)).toEqual([["7", "#7"], ["9", "#9"]]);
  },
};

// PLACEMENT HISTORY IS THE PUT-AWAYS AND THE MOVES, IN ONE READ (#158 — transaction.md given 6, *"a row: received onto
// rack A, +10, with who and when"*; Errors entry placement-history-leaves-out-the-receipt): the tab asks StockHistory
// for RECEIVE + MOVE together (`kinds`, the rack page's placement lens) — one request, never the pick or a sample. A
// receipt reads there as the Stock History tab words it (what, by, batch, rack, units, the rack after, when), and a rack
// only received onto is offered by the Rack filter (given 7 relies on it).
export const PlacementHistoryListsThePutAwaysAndTheMoves: Story = {
  name: "Placement History · put-aways and moves",
  beforeEach: () => {
    const row = (id: bigint, kind: MovementKind, delta: bigint, balance: bigint, rackId: bigint, minutesAgo: number) =>
      ({ id, kind, delta, balance, rackId, batchId: BERAS_BATCH, actorUserId: 61n, minutesAgo });
    productHistoryForStory(74n, [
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
    const asked = callsOf(inventoryClient.stockHistory).map((c) => (c[0] as Req).filter ?? {});
    const placement = asked.filter((f) => (f.kinds ?? []).length > 0);
    const everything = asked.filter((f) => (f.kinds ?? []).length === 0 && (f.kind ?? MovementKind.UNSPECIFIED) === MovementKind.UNSPECIFIED);
    await expect(placement.length).toBeGreaterThan(0);
    await expect(placement).toHaveLength(everything.length);
    await expect(asked.filter((f) => f.kind === MovementKind.MOVE || f.kind === MovementKind.RECEIVE)).toHaveLength(0);
    for (const f of placement) {
      await expect(f.kinds).toEqual([MovementKind.RECEIVE, MovementKind.MOVE]);
      await expect(f.kind).toBeUndefined();
    }

    await userEvent.click(canvas.getByTestId("wp-tab-placement-history"));
    await waitFor(() => expect(canvas.getByTestId("wp-placement-history-row-921")).toBeVisible(), { timeout: 5000 });

    // The receipts and the move's two legs, newest first — no pick, no sample.
    const ids = [...canvas.getByTestId("wp-placement-history-table").querySelectorAll("tbody > tr")].map((tr) =>
      tr.getAttribute("data-testid"),
    );
    await expect(ids).toEqual([924n, 923n, 922n, 921n].map((id) => `wp-placement-history-row-${id}`));

    // A receipt reads as Stock History words it: When · What · By · Batch · Place · Change · After.
    const cells = (testId: string) =>
      [...canvas.getByTestId(testId).querySelectorAll(":scope > td")].map((td) => td.textContent?.trim() ?? "");
    const receipt = cells("wp-placement-history-row-921");
    await expect(receipt[1]).toBe("Received");
    await expect(receipt[4]).toBe("A-01-1");
    await expect(receipt[5]).toBe("+6");
    await expect(receipt[2]).not.toBe("");
    await expect(receipt[0]).not.toBe("");

    // The Rack filter offers the rack only received onto (A-01-2), and picking it leaves that receipt alone.
    const racks = canvas.getByTestId("wp-ph-rack-filter") as HTMLSelectElement;
    const a012 = [...racks.options].find((o) => o.text.trim() === "A-01-2");
    await expect(a012?.value).toBe("42");
    await userEvent.selectOptions(racks, a012!);
    await waitFor(() => expect(canvas.queryByTestId("wp-placement-history-row-921")).toBeNull());
    await expect(canvas.getByTestId("wp-placement-history-row-922")).toBeVisible();

    // The same receipt on Stock History reads the same, cell for cell — its When only as present: the stub stamps each
    // read at its own instant, and two reads may straddle a minute.
    await userEvent.click(canvas.getByTestId("wp-tab-history"));
    await waitFor(() => expect(canvas.getByTestId("wp-history-row-921")).toBeVisible(), { timeout: 5000 });
    const onHistory = cells("wp-history-row-921");
    await expect(onHistory.slice(1)).toEqual(receipt.slice(1));
    await expect(onHistory[0]).not.toBe("");
  },
};
