import type { Meta, StoryObj } from "@storybook/react-vite";
import { create } from "@bufbuild/protobuf";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { productFiguresForStory, productPlacesForStory } from "../../../../.storybook/batchStub";
import { type HeldRpc, holdRpc } from "../../../../.storybook/holdRpc";
import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { inventoryClient } from "../../../api/clients";
import { BatchListResponseSchema } from "../../../gen/warehouse/inventory/v1/inventory_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { formatRupiah } from "../../../lib/money";
import { AtBeras, BERAS, berasAsDrawn, besideTheSidebarOnADesktop, loaded, routedAt, settled, tr } from "./kit";
import { testsAt } from "../../../../.storybook/testViewport";

// THE FOUR FIGURES (the-figure-sought-leads-and-each-says-what-it-counts; #446 README ⚠9, ⚠11) — Tersedia (lit), Nilai
// stok, Rak, Terakhir dihitung — each saying what it counts. The stock value is the SERVER's figure — ProductStockSummary's
// (the old *Nilai siap*, the list's *Nilai stok* rule), the same number Harga Modal's footer reads — never the loaded
// layers re-added; the last count is the summary's too (the list's *Terakhir dihitung*).

const meta = {
  title: "Pages/Warehouse/Products/Detail/Figures",
  component: AtBeras,
  parameters: { signedIn: true, dataRouter: true },
  decorators: [besideTheSidebarOnADesktop],
  globals: testsAt("desktop1440"),
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
    berasAsDrawn();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const DAY = 86_400n;
const daysAgo = (n: number) => BigInt(Math.floor(Date.now() / 1000)) - BigInt(n) * DAY;

/**
 * What each counts: on hand is every rack's units AND the unplaced pile's (5 + 2 + 1); the racks are those holding it,
 * the pile said under them; the last count says how long ago, its full time on hover.
 */
export const EachSaysWhatItCounts: Story = {
  name: "Each figure says what it counts",
  play: async ({ canvasElement }) => {
    const canvas = await settled(canvasElement);

    await expect(canvas.getByTestId("warehouse-product-onhand")).toHaveTextContent(/^8$/);
    await expect(canvas.getByTestId("wp-figure-onhand-note")).toHaveTextContent(tr("warehouseProduct.figure.onHandNote"));
    await expect(canvas.getByTestId("warehouse-product-ready-value")).toHaveTextContent(formatRupiah(83_000));
    await expect(canvas.getByTestId("wp-figure-value-note")).toHaveTextContent(tr("warehouseProduct.figure.valueNote"));
    await expect(canvas.getByTestId("warehouse-product-racks")).toHaveTextContent(/^2$/);
    await expect(canvas.getByTestId("wp-figure-racks")).toHaveTextContent(tr("warehouseProduct.figure.unplaced", { n: "1" }));
    await expect(canvas.getByTestId("wp-figure-racks-note")).toHaveTextContent(tr("warehouseProduct.figure.racksNote"));
    const counted = canvas.getByTestId("warehouse-product-last-opname");
    await expect(counted).toHaveAttribute("data-state", "fresh");
    await expect(counted).toHaveAttribute("title");
    await expect(canvas.getByTestId("wp-figure-counted")).toHaveTextContent(tr("warehouseProduct.figure.daysAgo", { count: 3 }));
    await expect(canvas.getByTestId("wp-figure-counted-note")).toHaveTextContent(tr("warehouseProduct.figure.countedNote"));
  },
};

/**
 * THE VALUE IS THE SERVER'S: the summary's value (Rp 83.250 — say a correction's rupiah dust) is what the strip AND Harga
 * Modal's footer read, though the two layers drawn above the footer add up to Rp 83.000. One figure (README ⚠11).
 */
export const TheValueIsTheServers: Story = {
  name: "The value is the server's figure",
  beforeEach: () => {
    productFiguresForStory(BERAS, { layers: [[11_000, 3n], [10_000, 5n]], readyValue: 83_250 });
  },
  play: async ({ canvasElement }) => {
    const canvas = await settled(canvasElement);

    await expect(canvas.getByTestId("warehouse-product-ready-value")).toHaveTextContent(formatRupiah(83_250));
    await expect(canvas.getByTestId("warehouse-product-valuation")).toHaveTextContent(formatRupiah(83_250));
    await expect(canvas.getByTestId("wp-prices-table")).toHaveTextContent(formatRupiah(50_000));
    await expect(canvas.getByTestId("wp-prices-table")).toHaveTextContent(formatRupiah(33_000));
  },
};

let held: HeldRpc[] = [];

/** While neither the summary nor the cost layers have answered, the value reads a dash — never Rp 0. */
export const TheValueWaitsForItsRead: Story = {
  name: "The value waits for its read",
  beforeEach: () => {
    held = [holdRpc(inventoryClient, "productStockSummary"), holdRpc(inventoryClient, "costLayerList")];

    return () => {
      for (const h of held) h.restore();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("warehouse-product-ready-value")).toHaveTextContent(/^—$/);
    for (const h of held) h.release();
    await waitFor(() => expect(canvas.getByTestId("warehouse-product-ready-value")).toHaveTextContent(formatRupiah(83_000)), {
      timeout: 5000,
    });
  },
};

/** NEVER COUNTED HERE — the figure says so in grey (*Belum pernah dihitung*), and so does Info's full line. */
export const NeverCounted: Story = {
  name: "Never counted — grey",
  beforeEach: () => {
    productFiguresForStory(BERAS, { layers: [[11_000, 3n], [10_000, 5n]], lastCountedUnix: 0n });
  },
  play: async ({ canvasElement }) => {
    const canvas = await settled(canvasElement);

    const counted = canvas.getByTestId("warehouse-product-last-opname");
    await waitFor(() => expect(counted).toHaveAttribute("data-state", "never"));
    await expect(counted).toHaveTextContent(tr("warehouseProduct.neverCounted"));
    await expect(canvas.getByTestId("warehouse-product-last-opname-full")).toHaveTextContent(tr("warehouseProduct.neverCounted"));
  },
};

/** A COUNT PAST TWO WEEKS — the figure reads amber (overdue for a re-count), the days said under it. */
export const OverdueCount: Story = {
  name: "Overdue count — amber",
  beforeEach: () => {
    productFiguresForStory(BERAS, { layers: [[11_000, 3n], [10_000, 5n]], lastCountedUnix: daysAgo(20) });
  },
  play: async ({ canvasElement }) => {
    const canvas = await settled(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("warehouse-product-last-opname")).toHaveAttribute("data-state", "overdue"));
    await expect(canvas.getByTestId("wp-figure-counted")).toHaveTextContent(tr("warehouseProduct.figure.daysAgo", { count: 20 }));
  },
};

const MINYAK_LAMA = 790n;
const AtMinyakLama = routedAt(MINYAK_LAMA);

/**
 * AN ARCHIVED PRODUCT AT 0 — still what the warehouse holds (a-warehouses-products-is-what-it-holds): labelled
 * *Diarsipkan*; nothing on a rack, no batch left, no cost — each section says so; its count two months old, amber.
 */
export const ArchivedAtZero: Story = {
  name: "Archived, at 0",
  render: () => <AtMinyakLama />,
  beforeEach: () => {
    productPlacesForStory({ "790": [] });
    productFiguresForStory(MINYAK_LAMA, { layers: [], lastCountedUnix: daysAgo(60) });
    // No batch of it left here — BatchList answers none (the page lists only batches still holding units).
    const spy = spyOn(inventoryClient, "batchList").mockResolvedValue(create(BatchListResponseSchema, {}));

    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await settled(canvasElement);

    await expect(canvas.getByTestId("warehouse-product-archived")).toBeVisible();
    await expect(canvas.getByTestId("warehouse-product-onhand")).toHaveTextContent(/^0$/);
    await expect(canvas.getByTestId("warehouse-product-ready-value")).toHaveTextContent(formatRupiah(0));
    await expect(canvas.getByTestId("warehouse-product-racks")).toHaveTextContent(/^0$/);
    await expect(canvas.getByTestId("warehouse-product-last-opname")).toHaveAttribute("data-state", "overdue");
    await expect(within(canvas.getByTestId("wp-section-racks")).getByTestId("wp-placement-empty")).toBeVisible();
    await expect(canvas.getByTestId("wp-batches-empty")).toBeVisible();
    await expect(canvas.getByTestId("wp-prices-empty")).toBeVisible();
  },
};
