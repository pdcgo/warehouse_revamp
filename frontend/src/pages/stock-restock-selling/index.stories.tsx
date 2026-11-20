import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import {
  STOCK_OTHER_WAREHOUSE,
  STOCK_TEAM,
} from "../../../.storybook/stockFixtures";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { StockRestockSellingPage } from "./index";

// ⚠ stock_thoni — a selling team's restocks (docs/business/stock_thoni/restock_flow.md), in the look of the restock list
// (tampilan-ikut-layar-yang-ada). Toko Anggrek (15): 601 ongoing, 602 arrived, 603 received, 604 cancelled, 605 ongoing
// to Gudang Cabang. 606 is Toko Melati's, to the same warehouse — never here.

const ROUTES = [
  { path: "/stock/restock", element: <StockRestockSellingPage /> },
  marker("/stock/restock/new", "at-restock-new"),
  marker("/stock/restock/:txId", "at-restock-detail"),
];
const Routed = routedPage(ROUTES, "/stock/restock");

// The list opened on a filtered URL (a-lists-filters-live-in-the-url) — the filters are read from it, sent to the server.
function openedAt(search: string) {
  const Page = routedPage(ROUTES, `/stock/restock?${search}`);
  return () => <Page />;
}

const meta = {
  title: "Pages/Stock/Restock Selling",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(STOCK_TEAM)();
    asRole(Role.SELLING_CS)();
  },
} satisfies Meta<typeof Routed>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("restock-row-601", {}, { timeout: 4000 });
  return canvas;
}

const rowIds = (canvas: ReturnType<typeof within>) =>
  canvas
    .getAllByTestId(/^restock-row-\d+$/)
    .map((el: HTMLElement) => el.dataset.testid!.replace("restock-row-", ""));

const digits = (el: HTMLElement) =>
  Number((el.textContent ?? "").replace(/\D/g, ""));

// ── The screen ──────────────────────────────────────────────────────────────────────────────────

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    // The team's own five, newest first — another team's restock is never on this list.
    await expect(rowIds(canvas).sort()).toEqual([
      "601",
      "602",
      "603",
      "604",
      "605",
    ]);
    await expect(canvas.queryByTestId("restock-row-606")).toBeNull();
  },
};

// A phone reads each restock as a block; the page never runs past the screen's edge.
export const Mobile: Story = {
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(
      within(canvas.getByTestId("restock-list-table")).queryAllByRole(
        "columnheader",
      ),
    ).toHaveLength(0);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
      window.innerWidth,
    );
  },
};

// ── The rules ───────────────────────────────────────────────────────────────────────────────────

// The value is goods + shipping (Σ total + shipping_fee): 1.500.000 + 900.000 + 60.000.
export const ValueIsGoodsPlusShipping: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(digits(canvas.getByTestId("restock-value-601"))).toBe(
      2_460_000,
    );
  },
};

// The status tab is the server's filter — Arrived holds the one arrived restock.
export const StatusTabFilters: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("restock-tab-arrived"));
    await waitFor(() => expect(rowIds(canvas)).toEqual(["602"]));
  },
};

// Catat Pembatalan: only an ongoing restock can be cancelled — 601 offers it, 602 (arrived) offers nothing.
export const CancelOnlyWhileOngoing: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("restock-actions-601")).toBeVisible();
    await expect(canvas.queryByTestId("restock-actions-602")).toBeNull();
    await expect(canvas.queryByTestId("restock-actions-603")).toBeNull();
  },
};

export const CancelsAnOngoingRestock: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("restock-actions-601"));
    const item = await screen.findByTestId("restock-action-cancel-601");
    await waitFor(() => expect(item).toBeVisible());
    await userEvent.click(item);

    const confirm = await screen.findByRole("button", {
      name: "Cancel Restock",
    });
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);

    await waitFor(() =>
      expect(canvas.getByTestId("restock-status-601")).toHaveTextContent(
        "Cancelled",
      ),
    );
    // Cancelling is not opening: the list stays.
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
  },
};

// A row opens its restock; New Restock opens the form.
export const RowOpensTheRestock: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("restock-reference-603"));
    await canvas.findByTestId("at-restock-detail");
  },
};

export const NewRestockOpensTheForm: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("open-create-restock"));
    await canvas.findByTestId("at-restock-new");
  },
};

// ── The filters (restock_flow.md "Cari restock") ───────────────────────────────────────────────

// The Created heading sorts on the server: newest first, then a click flips to oldest first.
export const CreatedHeadingFlipsToOldestFirst: Story = {
  name: "Created Heading Flips to Oldest First",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(rowIds(canvas)).toEqual(["601", "605", "602", "603", "604"]);
    await userEvent.click(canvas.getByTestId("restock-sort-created"));
    await waitFor(() =>
      expect(rowIds(canvas)).toEqual(["604", "603", "602", "605", "601"]),
    );
  },
};

// A supplier matches a restock when ANY line names it — 601 and 603 carry supplier 37 beside 36. Its stores then appear.
export const SupplierMatchesAnyLine: Story = {
  render: openedAt("supplier=37"),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() =>
      expect(rowIds(canvas).sort()).toEqual(["601", "603", "604"]),
    );
    // The supplier waits under More Filters, counted there; its stores appear beside it.
    await expect(
      canvas.getByTestId("restock-filter-more-count"),
    ).toHaveTextContent("1");
    await userEvent.click(canvas.getByTestId("restock-filter-more"));
    await waitFor(() =>
      expect(screen.getByTestId("restock-store-filter")).toBeVisible(),
    );
  },
};

// The strip keeps the search, the product, the courier and the date — one row; the other five wait under More Filters
// (owner: *"deretan filter … terlalu panjang sampai overflow ke bawah"*, then *"filter pilihan kurir jangan diletakkan di
// Filter lainnya"*).
export const RareFiltersWaitUnderMoreFilters: Story = {
  render: openedAt(""),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("restock-warehouse-filter")).toBeNull();
    // One row at any width — what has no room (the product, then the courier) folds under More Filters.
    const strip = canvas.getByTestId("restock-filter");
    const centres = [...strip.children]
      .map((c) => c.getBoundingClientRect())
      .filter((r) => r.width > 0)
      .map((r) => r.top + r.height / 2);
    await expect(Math.max(...centres) - Math.min(...centres)).toBeLessThan(8);
    await expect(canvas.queryByTestId("restock-filter-more-count")).toBeNull();
    await userEvent.click(canvas.getByTestId("restock-filter-more"));
    for (const id of [
      "warehouse",
      "supplier",
      "paid-from",
      "created-by",
      "product",
      "courier",
    ]) {
      await waitFor(() =>
        expect(screen.getByTestId(`restock-${id}-filter`)).toBeVisible(),
      );
      // Each says what it filters with its icon (owner: *"ada icon yang merepresentasikannya"*).
      await expect(
        screen.getByTestId(`restock-${id}-filter-icon`),
      ).toBeVisible();
    }
  },
};

// A store narrows to the restocks with a line bought there — 602 alone was bought at store 373.
export const StoreNarrowsToItsLines: Story = {
  render: openedAt("supplier=36&store=373"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("restock-row-602", {}, { timeout: 4000 });
    await expect(rowIds(canvas)).toEqual(["602"]);
  },
};

export const ProductMatchesAnyLine: Story = {
  render: openedAt("product=700"),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(rowIds(canvas)).toEqual(["601", "603"]));
  },
};

export const WarehouseNarrows: Story = {
  render: openedAt(`warehouse=${STOCK_OTHER_WAREHOUSE}`),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("restock-row-605", {}, { timeout: 4000 });
    await expect(rowIds(canvas)).toEqual(["605"]);
  },
};

export const PaidFromNarrows: Story = {
  render: openedAt("paidFrom=1502"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("restock-row-603", {}, { timeout: 4000 });
    await expect(rowIds(canvas)).toEqual(["603"]);
  },
};

export const CourierNarrows: Story = {
  render: openedAt("courier=91"),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(rowIds(canvas)).toEqual(["601", "604"]));
  },
};

// Nothing matches: the hint offers Clear Filters, and clearing brings the whole list back.
export const NoMatchOffersClear: Story = {
  render: openedAt("courier=99999"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByTestId(
      "restock-list-empty",
      {},
      { timeout: 4000 },
    );
    await userEvent.click(
      within(empty).getByRole("button", { name: "Clear Filters" }),
    );
    await waitFor(() => expect(rowIds(canvas)).toHaveLength(5));
  },
};

// The searched piece is marked in the receipt it was found in — case-blind, so "jne00" marks "JNE00".
export const SearchMarksTheMatch: Story = {
  render: openedAt("q=jne00"),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(rowIds(canvas)).toEqual(["601", "604"]));
    for (const id of ["601", "604"]) {
      await expect(
        canvas.getByTestId(`restock-receipt-${id}`).querySelector("mark")
          ?.textContent,
      ).toBe("JNE00");
    }
  },
};

// Tanggal diterima: the window reads when the restock was RECEIVED — 603, a week ago; the trigger names the date it reads.
export const ADateTypeReadsItsStep: Story = {
  render: openedAt("date=approved&range=1m"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(rowIds(canvas)).toEqual(["603"]), {
      timeout: 4000,
    });
    await expect(canvas.getByTestId("restock-date")).toHaveTextContent(
      "Date received",
    );
  },
};
