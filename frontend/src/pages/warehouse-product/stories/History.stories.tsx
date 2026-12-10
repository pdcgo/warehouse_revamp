import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { productHistoryForStory, productPlacesForStory } from "../../../../.storybook/batchStub";
import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { MovementKind } from "../../../gen/warehouse/inventory/v1/inventory_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { formatRupiah } from "../../../lib/money";
import { WarehouseProductPage } from "../index";

// STOCK HISTORY AND PLACEMENT HISTORY — docs/acceptances/inventory/transaction.md's `frontend` givens 2, 4 and 7, as the
// given's `warehouse:owner` (backlog #196). Gudang Pusat's (11) Beras (74) stands for the seed's `Product 1`; A-01-1
// (41) and A-01-2 (42) for `Rack 1` and `Rack 2`; its batch 7 for the batch of the case. The rows are what the server's
// StockHistory answers for each case (batchStub's `productHistoryForStory`), newest first.

const Routed = routedPage(
  [{ path: "/inventories/products/:productId", element: <WarehouseProductPage /> }, marker("/inventories/products", "at-products")],
  "/inventories/products/74",
);

const meta = {
  title: "Pages/Warehouse/Inventories/Products/Detail/History",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_OWNER)();
    productPlacesForStory({ "74": [[41n, 5n], [42n, 2n]] });
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const BATCH = 7n;

const row = (id: bigint, kind: MovementKind, delta: bigint, balance: bigint, rackId: bigint, minutesAgo: number) => ({
  id,
  kind,
  delta,
  balance,
  rackId,
  batchId: BATCH,
  actorUserId: 61n,
  minutesAgo,
});

/** The page, its Stock History tab open on the given row. */
async function stockHistory(canvasElement: HTMLElement, waitRow: bigint) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("warehouse-product-page", {}, { timeout: 5000 });
  await userEvent.click(canvas.getByTestId("wp-tab-history"));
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
    productHistoryForStory(74n, [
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
    productHistoryForStory(74n, [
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
    productHistoryForStory(74n, [
      row(965n, MovementKind.MOVE, 1n, 6n, 41n, 1),
      row(964n, MovementKind.MOVE, -1n, 2n, 42n, 1),
      row(963n, MovementKind.MOVE, 3n, 3n, 42n, 2),
      row(962n, MovementKind.MOVE, -3n, 5n, 41n, 2),
      row(961n, MovementKind.RECEIVE, 8n, 8n, 41n, 3),
    ]);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("warehouse-product-page", {}, { timeout: 5000 });
    await userEvent.click(canvas.getByTestId("wp-tab-placement-history"));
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
