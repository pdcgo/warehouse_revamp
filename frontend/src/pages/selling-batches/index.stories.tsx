import type { Meta, StoryObj } from "@storybook/react-vite";
import { Text } from "@chakra-ui/react";
import { useLocation, useParams } from "react-router-dom";
import { expect, screen, waitFor, within } from "storybook/test";

import { emptyBatchForStory } from "../../../.storybook/batchPriceStub";
import { LocationProbe, asTeam, pickTeam, routedPage } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { layerHears } from "../../components/chrome/layerStory";
import { marksIn } from "../../components/chrome/searchMarkStory";
import { fillIn } from "../../components/inputs/fillInStory";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { cameFrom } from "../../lib/cameFrom";
import { holdForActs } from "../../lib/holdStory";
import { userEvent } from "../../lib/userEventStory";
import { SellingBatchesPage } from "./index";

// A SELLING TEAM'S BATCH LIST (the-selling-team-has-a-batch-list) — Toko Anggrek's (team 15) batches, read by its Owner
// (productStub.ts): 82 deliveries of its goods, Rp 59.576.190 ready, in Gudang Pusat (11) and Gudang Cabang (14) — 30 of
// them, Rp 17.039.920, in Gudang Cabang. Minyak Goreng's three (700): 7003 Gudang Pusat 24 @ Rp 46.500, 7002 Gudang Cabang
// 25 @ Rp 47.200, 7001 Gudang Pusat 30 @ Rp 45.700 — the first two on page 1.

/** The batch's own page, saying which batch, the product it was read through, and where it was opened from (its Back). */
function AtBatch() {
  const { batchId } = useParams();
  const location = useLocation();
  const from = cameFrom(location);

  return (
    <Text data-testid="at-batch" data-batch-id={batchId} data-search={location.search} data-from={from ?? ""}>
      at-batch
    </Text>
  );
}

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
const Routed = routedPage(
  [
    {
      path: "/products/batches",
      element: (
        <>
          <SellingBatchesPage />
          <LocationProbe hidden />
        </>
      ),
    },
    { path: "/products/batches/:batchId", element: <AtBatch /> },
    { path: "/inventories/restock/:requestId", element: <Text data-testid="at-restock-detail">at-restock-detail</Text> },
  ],
  "/products/batches",
);

const meta = {
  title: "Pages/Selling/Products/Batches/List",
  component: Routed,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(15n)();
    asRole(Role.SELLING_OWNER)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("selling-batches-row-7003", {}, { timeout: 5000 });
  return canvas;
}

/**
 * THE WAREHOUSE'S BATCH LIST, FOR THE TEAM THAT OWNS THE GOODS — the title with the ?, a line on what a batch is here, the
 * card strip over the whole set, the filter strip, a row per batch: its number, where it came from, the WAREHOUSE holding it
 * (no Tim, no Rak), the product, when it arrived with its expiry, what is left, its cost and value.
 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("selling-batches-subtitle")).toHaveTextContent("in any warehouse");
    await expect(canvas.getByTestId("selling-batches-stat-count")).toHaveTextContent("82");
    await expect(canvas.getByTestId("selling-batches-stat-value")).toHaveTextContent("Rp 59.576.190");

    const row = canvas.getByTestId("selling-batches-row-7003");
    await expect(row).toHaveTextContent("#7003");
    await expect(canvas.getByTestId("selling-batches-source-7003")).toHaveTextContent(/^Restock #7003$/);
    await expect(row).toHaveTextContent("Minyak Goreng Sawit 2L — Satuan");
    await expect(canvas.getByTestId("selling-batches-sku-7003")).toHaveTextContent("SL-03-ANG-001");
    await expect(row).toHaveTextContent("Rp 46.500");
    await expect(row).toHaveTextContent("Rp 1.116.000");
    await expect(canvas.getByTestId("selling-batches-available-7003")).toHaveTextContent("Available");
    await waitFor(() => expect(canvas.getByTestId("selling-batches-warehouse-7003")).toHaveTextContent("Gudang Pusat"));
    await expect(canvas.getByTestId("selling-batches-warehouse-7002")).toHaveTextContent("Gudang Cabang");

    // Whose goods is always this team, and the racks are the warehouse's: neither is a column.
    const headers = canvas.getAllByRole("columnheader").map((h) => h.textContent);
    await expect(headers).toContain("Warehouse");
    await expect(headers).not.toContain("Team");
    await expect(headers).not.toContain("Racks");
    await expect(canvas.getByTestId("selling-batches-pager")).toBeVisible();
  },
};

// A PHONE (a-phones-batch-card-is-held-for-its-acts) — each batch a card: its number and date, the product, its warehouse and
// the money, where it came from, how long is left and *Ready 24*; no SKU, no price × count, no ⋯; the filters in a sheet;
// nothing runs past the screen's edge.
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryAllByRole("columnheader")).toHaveLength(0);
    const block = canvas.getByTestId("selling-batches-row-7003");
    await expect(canvas.getByTestId("selling-batches-ready-value-7003")).toHaveTextContent(/^Rp 1\.116\.000$/);
    await expect(canvas.getByTestId("selling-batches-ready-7003")).toHaveTextContent(/^Ready 24$/);
    await expect(canvas.queryByTestId("selling-batches-actions-7003")).toBeNull();
    await expect(canvas.getByTestId("selling-batches-what-7003")).toHaveTextContent("Minyak Goreng Sawit 2L — Satuan");
    await waitFor(() => expect(within(block).getByTestId("selling-batches-warehouse-7003")).toHaveTextContent("Gudang Pusat"));
    await expect(within(block).queryByTestId("selling-batches-sku-7003")).toBeNull();
    await expect(block).not.toHaveTextContent("Rp 46.500");
    await expect(within(block).getByTestId("selling-batches-source-7003")).toBeVisible();
    await expect(within(block).getByTestId("selling-batches-expiry-7003-line")).toBeVisible();
    await expect(canvas.getByTestId("selling-batches-filter-open")).toBeVisible();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/** WHICH WAREHOUSE — the one filter the list's read answers: the rows, the count and the value are that warehouse's, and the pick is in the address. */
export const AWarehouseNarrowsTheList: Story = {
  name: "Filter · a warehouse narrows the list",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await pickTeam(canvas.getByTestId("selling-batches-warehouse-filter"), "WH-02");

    await waitFor(() => expect(canvas.getByTestId("selling-batches-stat-count")).toHaveTextContent("30"));
    await expect(canvas.getByTestId("selling-batches-stat-value")).toHaveTextContent("Rp 17.039.920");
    await waitFor(() => expect(canvas.queryByTestId("selling-batches-row-7003")).toBeNull());
    await expect(canvas.getByTestId("selling-batches-warehouse-7002")).toHaveTextContent("Gudang Cabang");
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("warehouse=14"));
  },
};

/**
 * WHAT IT CANNOT DO YET — the search, the expiry and the dates are the warehouse list's, held in the address and MARKED
 * (./pending.ts): typed or picked, they narrow nothing. The strip at the top names all four, the expiring count with them —
 * its card shows 0 standing in, the ⚠ on the card.
 */
export const TheHeldFiltersAreMarked: Story = {
  name: "Filter · the search, expiry and dates are marked",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("not-implemented-summary")).toBeVisible();
    await expect(canvas.getByTestId("not-implemented-search")).toHaveTextContent("1");
    await expect(canvas.getByTestId("not-implemented-expiry")).toHaveTextContent("2");
    await expect(canvas.getByTestId("not-implemented-dateRange")).toHaveTextContent("3");
    // The warehouse list's third card, a 0 standing in — marked on the card itself.
    const expiring = canvas.getByTestId("selling-batches-stat-expiring-card");
    await expect(canvas.getByTestId("selling-batches-stat-expiring")).toHaveTextContent("0");
    await expect(within(expiring).getByTestId("not-implemented-expiringCount")).toHaveTextContent("4");

    // The word in one input event (`fillIn`, #482): every typed key drew the page again, near the 15 s on a busy run.
    await fillIn(canvas.getByTestId("selling-batches-search"), "Kacang");
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("q=Kacang"));
    // Held and marked — the list is the same 82.
    await expect(canvas.getByTestId("selling-batches-stat-count")).toHaveTextContent("82");
    await expect(canvas.getByTestId("selling-batches-row-7003")).toBeVisible();
    // Nothing was found, so nothing is marked as found (a-search-marks-what-it-found).
    await fillIn(canvas.getByTestId("selling-batches-search"), "goreng");
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("q=goreng"));
    await expect(marksIn(canvas.getByTestId("selling-batches-row-7003"))).toEqual([]);
  },
};

/** THE SOURCE OPENS ITS RESTOCK (a-batch-opens-where-it-came-from) — never the row's own way. */
export const TheSourceOpensItsRestock: Story = {
  name: "Rows · the source opens its restock",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("selling-batches-source-7002"));
    await canvas.findByTestId("at-restock-detail");
    await expect(canvas.queryByTestId("at-batch")).toBeNull();
  },
};

/** A ROW OPENS ITS BATCH'S PAGE — read through its product, so the address carries `?product=` — with this list as its Back. */
export const ARowOpensItsBatch: Story = {
  name: "Rows · a row opens its batch",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("selling-batches-number-7003"));
    const at = await canvas.findByTestId("at-batch");
    await expect(at).toHaveAttribute("data-batch-id", "7003");
    await expect(at).toHaveAttribute("data-search", "?product=700");
    await expect(at.getAttribute("data-from")).toContain("/products/batches");
  },
};

/** KOREKSI HARGA, IN THE ROW'S ⋯ — the owner's act on a batch, as on its product's page: the dialog on THIS batch and its warehouse. */
export const CorrectPriceFromTheRow: Story = {
  name: "Row Menu · Correct Price",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("selling-batches-actions-7002"));
    const item = await screen.findByTestId("selling-batches-correct-7002");
    await waitFor(() => expect(item).toBeVisible());
    await userEvent.click(item);

    const form = within(await screen.findByTestId("correct-price-dialog"));
    await waitFor(() => expect(form.getByTestId("correct-price-batch")).toHaveTextContent("Batch #7002 · Gudang Cabang"));
  },
};

/** ON A PHONE the card is held for it — the same act, from the bottom. */
export const CorrectPriceFromAHeldCard: Story = {
  name: "Row Menu · Correct Price, phone",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("selling-batches-hold-hint")).toBeVisible();

    const sheet = await holdForActs(canvas.getByTestId("selling-batches-row-7002"), "selling-batches-row-menu-7002");
    await userEvent.click(within(sheet).getByTestId("selling-batches-correct-7002"));

    const form = within(await screen.findByTestId("correct-price-dialog"));
    await waitFor(() => expect(form.getByTestId("correct-price-batch")).toHaveTextContent("Batch #7002 · Gudang Cabang"));
  },
};

/**
 * A CS reads the rows only — no ⋯, no Koreksi Harga (the-owning-team-revalues-with-a-reason). Acceptance:
 * docs/acceptances/inventory/batch.md given 22.
 */
export const ACsReadsOnly: Story = {
  name: "Row Menu · a CS reads only",
  beforeEach: asRole(Role.SELLING_CS),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("selling-batches-actions-7003")).toBeNull();
    await expect(canvas.queryByRole("columnheader", { name: "Batch actions" })).toBeNull();
  },
};

/**
 * A BATCH WITH NOTHING LEFT KEEPS ITS ROW, marked Depleted in red (habis-is-red-and-tersedia-green) — 7003's last
 * units went; the batch beside it still reads Available. Acceptance: docs/acceptances/inventory/batch.md given 27.
 */
export const ADepletedBatchKeepsItsRow: Story = {
  name: "Rows · a batch with nothing left is depleted",
  beforeEach: () => emptyBatchForStory(7003n),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("selling-batches-depleted-7003")).toHaveTextContent("Depleted");
    await expect(canvas.queryByTestId("selling-batches-available-7003")).toBeNull();
    await expect(canvas.getByTestId("selling-batches-available-7002")).toHaveTextContent("Available");
  },
};

/** NO BATCHES YET — a team whose goods no warehouse has accepted: where a batch comes from. */
export const NoBatchesYet: Story = {
  name: "States · no batches yet",
  beforeEach: asTeam(12n),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const empty = await canvas.findByTestId("selling-batches-empty", {}, { timeout: 5000 });
    await expect(empty).toHaveTextContent("No batches yet");
    await expect(empty).toHaveTextContent("accepts your restock");
  },
};

/**
 * ON A PHONE THE DATES OPEN IN A DRAWER (a-phones-date-filter-is-a-drawer) — from the filter sheet, over it, at the screen's
 * foot and its width; a quick window picked closes it.
 */
export const OnAPhoneTheDatesAreADrawer: Story = {
  name: "Filter · on a phone the dates are a drawer",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("selling-batches-filter-open"));
    const trigger = await screen.findByTestId("selling-batches-date-range");
    await layerHears(trigger);
    await userEvent.click(trigger);
    const panel = await screen.findByTestId("selling-batches-date-range-panel");
    await waitFor(() => expect(panel).toBeVisible());
    await expect(panel).toHaveAttribute("role", "dialog");
    await waitFor(() => expect(Math.round(panel.getBoundingClientRect().bottom)).toBe(window.innerHeight));
    await expect(Math.round(panel.getBoundingClientRect().width)).toBe(window.innerWidth);

    await userEvent.click(screen.getByTestId("selling-batches-date-range-quick-7"));
    await waitFor(() => expect(screen.queryByTestId("selling-batches-date-range-panel")).toBeNull());
    await expect(screen.getByTestId("selling-batches-date-range")).toHaveTextContent("Last 7 days");
  },
};
