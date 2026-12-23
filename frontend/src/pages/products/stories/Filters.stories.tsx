import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { pickTeam } from "../../../../.storybook/pageStory";
import { withProductState } from "../../../../.storybook/productScenario";
import { productListCalls } from "../../../../.storybook/productListScenario";
import { fillIn } from "../../../components/inputs/fillInStory";
import { ProductLockFilter } from "../../../gen/warehouse/product/v1/product_pb";
import { drawn } from "../../../lib/drawnStory";
import { userEvent } from "../../../lib/userEventStory";
import { At, PRODUCTS_META, loaded } from "./kit";
import { aWordIsOneRead } from "../../../components/chrome/settledSearchStory";
import { productClient } from "../../../api/clients";

// PRODUCTS — the filter strip: the warehouse lens, the search, the lock and the stock's age (narrowed on the server), the
// empty hint, and the filters read back from the URL. The page's stories are grouped by the part of the screen they are
// about (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Products/My Product/List/Filters",
  ...PRODUCTS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The warehouse lens restates every stock figure for that one building — the catalogue itself does not shrink. */
export const TheWarehouseLensRestatesTheStock: Story = {
  name: "Warehouse lens",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("product-row-SL-03-ANG-001")).toHaveTextContent("79 pcs"));

    await pickTeam(canvas.getByTestId("product-warehouse-filter"), "WH-02");
    await waitFor(() => expect(canvas.getByTestId("product-row-SL-03-ANG-001")).toHaveTextContent("25 pcs"));
    await expect(canvas.getByTestId("products-total-value")).toHaveTextContent(/^44$/);
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("warehouse=14"));
  },
};

/** The search reads the name and the SKU, on the live tab. */
export const SearchesByNameOrProductCode: Story = {
  name: "Search, name or code",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // A search word — its keys are not the point: given in one go (fillIn, #481/#482). The list narrows once the word has
    // gone to the address, the server and back — seconds on a slow CPU (#486): the wait is a page's draw's, as `drawn`'s.
    await fillIn(canvas.getByTestId("product-search"), "lada");
    await waitFor(() => expect(canvas.queryByTestId("product-row-SL-03-ANG-001")).toBeNull(), { timeout: 8000 });
    await expect(canvas.getByTestId("product-row-SL-03-ANG-010")).toHaveTextContent("Lada Bubuk");
  },
};

/** A search that finds nothing says so (an-empty-list-shows-a-hint). */
export const NothingMatches: Story = {
  name: "Nothing matches",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await fillIn(canvas.getByTestId("product-search"), "zzz");
    const empty = await drawn(canvasElement, "products-empty");
    await expect(empty).toHaveTextContent("No products found.");
  },
};

/** The empty hint's Hapus Filter is the strip's — one function, two buttons (an-empty-list-shows-a-hint). The list is
 * opened on the search that finds nothing (its address), so the story pays one full draw, Hapus Filter's. */
const AtSearchedForNothing = At("/products?q=zzz");
export const NothingMatchesAndClears: Story = {
  name: "Nothing matches, cleared",
  render: () => <AtSearchedForNothing />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await drawn(canvasElement, "products-empty");
    await expect(empty).toHaveTextContent("No products found.");

    await userEvent.click(within(empty).getByRole("button", { name: "Clear Filters" }));
    await waitFor(() => expect(canvas.getByTestId("product-row-SL-03-ANG-001")).toBeVisible());
    await expect(canvas.getByTestId("product-search")).toHaveValue("");
  },
};

/**
 * A FORMER CODE FINDS ITS PRODUCT (backlog #152 — a-team-code-change-recomposes-its-product-codes, its 🔄 *an old sticker
 * scanned before the reprint*, owner Q1 "A"): Minyak was TA-ANG-001 before Toko Anggrek's code became SL-03 (its Riwayat
 * Produk line) — the old code typed whole, in any case, finds it. The term goes to the server as typed; the stub matches a
 * former code as the server does (product_term_clause.go).
 */
export const AFormerCodeFindsItsProduct: Story = {
  name: "Search, a former code",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const search = canvas.getByTestId("product-search");

    await userEvent.click(search);
    await userEvent.paste("ta-ang-001");
    await waitFor(() => expect(canvas.queryByTestId("product-row-SL-03-ANG-010")).toBeNull(), { timeout: 8000 });
    await expect(canvas.getByTestId("product-row-SL-03-ANG-001")).toHaveTextContent("Minyak");
    await waitFor(() => expect(productListCalls.at(-1)?.q).toBe("ta-ang-001"), { timeout: 5000 });
  },
};

/** …and a piece of the old code is no former code: it finds nothing. */
export const APieceOfAFormerCodeFindsNothing: Story = {
  name: "Search, a piece of a former code",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await fillIn(canvas.getByTestId("product-search"), "ta-ang-00");
    await expect(await drawn(canvasElement, "products-empty")).toHaveTextContent("No products found.");
  },
};

// ── The lock and the stock's age (lock-and-stock-age-filter-ahead-of-the-contract) ─────────────────────────────────────
//
// Both are the SERVER's filters now — sent, and narrowed before the count and the page; the stub narrows as the server
// does (productStub.ts `inLockWay`, `agedAtLeast`) and records each request (productListScenario.ts). Toko Anggrek's
// lock, for these stories:
//
//   SL-03-ANG-001  Stok minimum 4     79 ready   — not under it
//   SL-03-ANG-002  Selalu dikunci     (keeps a minimum of 3 — Always wins)
//   SL-03-ANG-003  Stok minimum 1     nothing on a shelf — under any minimum, and no age
//   SL-03-ANG-004  Stok minimum 40    39 ready   — one under: Terkunci sekarang
//   SL-03-ANG-005  Terbuka
//   SL-03-ANG-006  Stok minimum 25    25 ready   — exactly at it: open (a-minimum-closes-only-under-it)

const LOCKS = [
  withProductState(701n, { crossLocked: true, reservedStock: 3 }),
  withProductState(702n, { reservedStock: 1 }),
  withProductState(703n, { reservedStock: 40 }),
  withProductState(705n, { reservedStock: 25 }),
];

const row = (canvas: ReturnType<typeof within>, n: string) => canvas.queryByTestId(`product-row-SL-03-ANG-${n}`);

/** The last request the TABLE sent — the headline's count asks ProductList for a single row beside it. */
const lastCall = () => productListCalls.filter((c) => c.limit > 1).at(-1)!;

async function pickLock(canvas: ReturnType<typeof within>, value: string) {
  await userEvent.click(canvas.getByTestId("product-lock-select"));
  const option = await canvas.findByTestId(`product-lock-select-option-${value}`);
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
}

async function pickAge(canvas: ReturnType<typeof within>, days: string) {
  await userEvent.click(canvas.getByTestId("product-age-select"));
  const option = await canvas.findByTestId(`product-age-select-option-${days}`);
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
}

/** Every row on screen reads an age of at least `days` — the Umur stok figure, desktop cell or phone block alike. */
function everyRowIsAtLeast(canvasElement: HTMLElement, days: number) {
  // The rows only — a row's Tag chips (`product-row-tags-…`, #148) share the prefix.
  const rows = [...canvasElement.querySelectorAll('[data-testid^="product-row-"]:not([data-testid^="product-row-tags-"])')];
  for (const r of rows) {
    const age = /(\d+) days(?! ago)/.exec(r.textContent ?? "");
    expect(age, `${r.getAttribute("data-testid")} shows no age`).not.toBeNull();
    expect(Number(age![1]), `${r.getAttribute("data-testid")}`).toBeGreaterThanOrEqual(days);
  }
}

/** Each way of the lock narrows the list on the server — one way a story, each from the whole list. No ⚠ marks are left.
 *  *Terbuka* keeps the open products only. */
export const TheLockNarrowsToOpen: Story = {
  name: "Lock, open",
  beforeEach: LOCKS,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("not-implemented-summary")).toBeNull();
    await expect(canvasElement.querySelector('[data-testid^="not-implemented-"]')).toBeNull();

    await pickLock(canvas, "open");
    await waitFor(() => expect(row(canvas, "001")).toBeNull());
    await expect(row(canvas, "005")).toBeVisible();
    await expect(row(canvas, "002")).toBeNull();
    await expect(lastCall().lock).toBe(ProductLockFilter.MODE_OPEN);
  },
};

/** *Stok minimum* keeps every product kept by a minimum — under it or not — and never an *Always* one. */
export const TheLockNarrowsToAMinimum: Story = {
  name: "Lock, a minimum",
  beforeEach: LOCKS,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await pickLock(canvas, "min");
    await waitFor(() => expect(row(canvas, "005")).toBeNull());
    for (const n of ["001", "003", "004", "006"]) await expect(row(canvas, n)).toBeVisible();
    await expect(row(canvas, "002")).toBeNull();
  },
};

/** *Selalu dikunci* keeps the always-locked product alone. */
export const TheLockNarrowsToAlways: Story = {
  name: "Lock, always",
  beforeEach: LOCKS,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await pickLock(canvas, "always");
    // From the whole list -002 is drawn already: the narrowing is read off the rows that leave.
    await waitFor(() => expect(row(canvas, "001")).toBeNull());
    await waitFor(() => expect(row(canvas, "002")).toBeVisible());
    await expect(row(canvas, "001")).toBeNull();
  },
};

/** *Terkunci sekarang* keeps only the minimums the ready stock is UNDER: never one exactly at its minimum, and an empty
 *  shelf is under any. */
export const TheLockNarrowsToLockedNow: Story = {
  name: "Lock, locked now",
  beforeEach: LOCKS,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await pickLock(canvas, "lockedNow");
    // From the whole list -004 is drawn already: the narrowing is read off the rows that leave.
    await waitFor(() => expect(row(canvas, "001")).toBeNull());
    await waitFor(() => expect(row(canvas, "004")).toBeVisible());
    await expect(row(canvas, "003")).toBeVisible();
    await expect(row(canvas, "001")).toBeNull();
    await expect(row(canvas, "006")).toBeNull();
    await expect(row(canvas, "002")).toBeNull();
    await expect(lastCall().lock).toBe(ProductLockFilter.LOCKED_NOW);
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("lock=lockedNow"));
  },
};

/** The stock's age narrows on the server: 30 days or more drops what has nothing on a shelf (no age), and every row left
 * reads at least the picked age. */
export const TheAgeNarrows: Story = {
  name: "Stock age",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(row(canvas, "003")).toBeVisible();

    await pickAge(canvas, "30");
    await waitFor(() => expect(row(canvas, "003")).toBeNull());
    await expect(row(canvas, "001")).toBeVisible();
    await expect(lastCall().stockAgeMinDays).toBe(30);
    everyRowIsAtLeast(canvasElement, 30);
  },
};

/** 60 days or more — every row left reads at least 60 days, and the address keeps it. */
export const TheAgeNarrowsTo60: Story = {
  name: "Stock age, 60 days",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await pickAge(canvas, "60");
    await waitFor(() => expect(lastCall().stockAgeMinDays).toBe(60));
    await waitFor(() => everyRowIsAtLeast(canvasElement, 60));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("age=60"));
  },
};

/** The age is read in the warehouse lens when one is picked — Gudang Cabang alone. Opened on 60 days or more (its
 *  address), the lens is the story's one pick. */
const AtAged60 = At("/products?age=60");
export const TheAgeIsReadInTheLens: Story = {
  name: "Stock age, in the warehouse lens",
  render: () => <AtAged60 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The rows 60 days or older drawn — which of them lead the page is the stub's, so any of them.
    await waitFor(() => expect(canvasElement.querySelector('[data-testid^="product-row-SL-"]')).not.toBeNull(), { timeout: 8000 });

    await pickTeam(canvas.getByTestId("product-warehouse-filter"), "WH-02");
    await waitFor(() => expect(lastCall().stockWarehouseId).toBe(14n));
    await expect(lastCall().stockAgeMinDays).toBe(60);
    await waitFor(() => everyRowIsAtLeast(canvasElement, 60));
  },
};

/** With nothing in force, *Terkunci sekarang* is an empty list that says so — and its Hapus Filter brings everything
 * back. Opened on it (its address — the picker's own pick is *Lock, locked now*'s), so the story pays one full draw. */
const AtLockedNow = At("/products?lock=lockedNow");
export const NothingLockedNowSaysSo: Story = {
  name: "Locked now, none",
  render: () => <AtLockedNow />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const empty = await drawn(canvasElement, "products-empty");
    await expect(empty).toHaveTextContent("No products found.");

    await userEvent.click(within(empty).getByRole("button", { name: "Clear Filters" }));
    await waitFor(() => expect(row(canvas, "001")).toBeVisible());
    await waitFor(() => expect(canvas.getByTestId("location-search")).not.toHaveTextContent("lock="));
  },
};

/** Hapus Filter clears the lock and the age with the rest — the list sends neither again. Opened on both (their address
 * — the pickers' own picks are the stories above), so the story pays one full draw, Hapus Filter's. */
const AtLockedNowAged30 = At("/products?lock=lockedNow&age=30");
export const ClearFiltersClearsTheLockAndTheAge: Story = {
  name: "Lock and age, cleared",
  beforeEach: LOCKS,
  render: () => <AtLockedNowAged30 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await drawn(canvasElement, "product-row-SL-03-ANG-004");
    await waitFor(() => expect(row(canvas, "003")).toBeNull());
    await expect(row(canvas, "004")).toBeVisible();
    await expect(row(canvas, "001")).toBeNull();

    await userEvent.click(within(canvas.getByTestId("products-filter")).getByRole("button", { name: "Clear Filters" }));
    await waitFor(() => expect(row(canvas, "001")).toBeVisible());
    await waitFor(() => expect(canvas.getByTestId("location-search")).not.toHaveTextContent("lock="));
    await expect(canvas.getByTestId("location-search")).not.toHaveTextContent("age=");
    await expect(lastCall().lock).toBe(ProductLockFilter.UNSPECIFIED);
    await expect(lastCall().stockAgeMinDays).toBe(0);
  },
};

/** Opened at a URL holding a lock and an age, the list is narrowed by both, and the two pickers show them
 * (a-lists-filters-live-in-the-url). */
const AtLockedAndAged = At("/products?lock=lockedNow&age=30");
export const TheLockAndAgeComeBackFromTheUrl: Story = {
  name: "Lock and age from the URL",
  beforeEach: LOCKS,
  render: () => <AtLockedAndAged />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("product-row-SL-03-ANG-004")).toBeVisible(), { timeout: 5000 });
    await expect(row(canvas, "003")).toBeNull(); // locked now, but nothing on a shelf has an age
    await expect(row(canvas, "001")).toBeNull();
    await expect(canvas.getByTestId("product-lock-select")).toHaveTextContent("Locked now");
    await expect(canvas.getByTestId("product-age-select")).toHaveTextContent("30 days or more");
    await expect(lastCall()).toMatchObject({ lock: ProductLockFilter.LOCKED_NOW, stockAgeMinDays: 30 });
  },
};

/** Opened at a URL holding a search, the list is narrowed by it (a-lists-filters-live-in-the-url). */
const AtSearched = At("/products?q=lada");
export const TheSearchComesBackFromTheUrl: Story = {
  name: "Search from the URL",
  render: () => <AtSearched />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("product-search", {}, { timeout: 5000 })).toHaveValue("lada");
    await waitFor(() => expect(canvas.getByTestId("product-row-SL-03-ANG-010")).toBeVisible());
    await expect(canvas.queryByTestId("product-row-SL-03-ANG-001")).toBeNull();
  },
};

// A TYPED WORD IS ONE READ, AND ITS KEYS DRAW THE SEARCH BOX ALONE (#501,
// the-list-searches-settle-in-their-box-warehouse-first): the box holds the word while it is typed (SettledSearch) and
// hands the list the word once typing pauses — no key draws the strip, so none draws the page or a row, and no prefix
// of the word is ever asked.
export const ATypedWordIsOneRead: Story = {
  name: "A typed word is one read",
  play: async ({ canvasElement }) => {
    await aWordIsOneRead(canvasElement, {
      search: "product-search",
      strip: "products-filter",
      word: "miny",
      reads: [[productClient, "productList"]],
    });
  },
};
