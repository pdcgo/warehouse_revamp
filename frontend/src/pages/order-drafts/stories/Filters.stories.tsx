import { Text } from "@chakra-ui/react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam, LocationProbe, routedPage } from "../../../../.storybook/pageStory";
import type { StoryEntry } from "../../../../.storybook/pageStory";
import { orderDrafts, teams } from "../../../../.storybook/fixtures";
import { orderDraftListScenario } from "../../../../.storybook/sessionScenario";
import { OrderDraftsPage } from "../index";

// THE DRAFTS LIST'S SEARCH AND SHOP FILTER (the-drafts-list-searches-and-filters-by-shop, owner B 2026-12-11) — the order
// list's own search box and shop picker, between the title and the summary cards, kept in the address as `q` / `shop`.
// The search matches the marketplace's order number, the buyer's name, phone and username, the resi AND the titles on the
// draft's lines — case-insensitive, a substring, trimmed; a draft matching on several lines is listed once. The shop: the
// team's shops, all by default. The summary cards follow both; nothing found shows the list's no-match state, whose Clear
// Filters brings the rows back. The stub answers as the server does (.storybook/stubTransport.ts `orderDraftList`) and
// records every request (`orderDraftListScenario`), so each story pins what the screen SENDS as well as what it draws.
//
//   | story                          | the rule it pins                                                       |
//   | ------------------------------ | ---------------------------------------------------------------------- |
//   | ByOrderNumber … ByProductTitle | one per field the search reads — a title matches though no row shows it |
//   | ALineMatchIsListedOnce         | a draft matching on two lines is one row                               |
//   | TheTermIsInTheAddressTrimmed   | `q=` in the address; the request carries the term trimmed              |
//   | AShopNarrowsTheList            | `shopId` in the request, `shop=` in the address, the shop's rows only  |
//   | TheAddressOpensNarrowed        | a refresh / Back opens the same narrowed list                          |
//   | AChangeGoesBackToPageOne       | a search, a shop and the bar's Clear each restart at page 1            |
//   | NothingMatches                 | SearchX, the drafts' own no-match title, Clear Filters restores        |
//   | TheSummaryFollowsTheFilters    | Draft, Tertua and Siap are the filtered set's                          |
//   | AWarehouseGetsNoBar            | no bar — and an address's `q` / `shop` narrow nothing unseen           |
//   | OnAPhone                       | the search in the row, the shop in the bar's sheet                     |

const SELLER = teams[1]!; // Toko Melati (12) — the only team with drafts
const WAREHOUSE = teams[0]!; // Gudang Pusat (11)

const ALL = orderDrafts.filter((d) => d.teamId === SELLER.id).map((d) => d.id);

const at = (entry: StoryEntry) =>
  routedPage(
    [
      {
        path: "/outbound/order-drafts",
        element: (
          <>
            <OrderDraftsPage />
            <LocationProbe />
          </>
        ),
      },
      { path: "/outbound/orders/new", element: <Text data-testid="at-order-form">order form</Text> },
    ],
    entry,
  );

const AtTheList = at("/outbound/order-drafts");

const meta = {
  title: "Pages/Selling/Outbound/Order Drafts/Filters",
  component: OrderDraftsPage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen" },
  beforeEach: asTeam(SELLER.id),
  render: () => <AtTheList />,
} satisfies Meta<typeof OrderDraftsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

// ── What the stories share ──────────────────────────────────────────────────────────────────────

/** The drafts the table draws, in its order — read off the rows' test ids. */
function rowsShown(canvasElement: HTMLElement): bigint[] {
  return [...canvasElement.querySelectorAll('[data-testid^="draft-row-"]')].map((row) =>
    BigInt(row.getAttribute("data-testid")!.slice("draft-row-".length)),
  );
}

/** Waits for the table to draw exactly `ids` (newest first, as the list sorts). */
async function expectRows(canvasElement: HTMLElement, ids: bigint[]) {
  await waitFor(() => expect(rowsShown(canvasElement)).toEqual([...ids].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))), {
    timeout: 5000,
  });
}

/** The page has drawn its first answer: every one of the seller's drafts. */
async function loaded(canvasElement: HTMLElement) {
  await expectRows(canvasElement, ALL);

  return within(canvasElement);
}

/** Types a whole term into the search at once — the box is debounced, so a pasted term is one read, not one per letter. */
async function search(canvasElement: HTMLElement, term: string) {
  const box = within(canvasElement).getByTestId("order-drafts-search");
  await userEvent.click(box);
  await userEvent.paste(term);
}

/** The list reads (not the summary's oldest-first one), in the order they were sent. */
const listReads = () => orderDraftListScenario.requests.filter((r) => !r.oldest);

/** Picks one shop in the bar's shop picker (inline, so it is found inside the field — CLAUDE.md *Storybook*). */
async function pickShop(scope: ReturnType<typeof within>, shopId: bigint) {
  const field = scope.getByTestId("order-drafts-shop-filter");
  await userEvent.click(within(field).getByTestId("shop-select"));
  const option = await within(field).findByTestId(`shop-select-option-${shopId}`, {}, { timeout: 4000 });
  await waitFor(() => expect(option).toBeVisible(), { timeout: 5000 });
  await userEvent.click(option);
}

/**
 * One search story's play: the term narrows the list to `ids`, and the request carried the term. Each story is still an
 * object literal with its own `name` — Storybook reads a story's name STATICALLY, so a name a helper returns is lost.
 */
function searchPlay(term: string, ids: bigint[]): Story["play"] {
  return async ({ canvasElement }) => {
    await loaded(canvasElement);
    await search(canvasElement, term);

    await expectRows(canvasElement, ids);
    await expect(listReads().at(-1)?.search).toBe(term.trim());
  };
}

// ── One story per field the search reads ────────────────────────────────────────────────────────

/** The marketplace's order number (`external_id`) — in lower case, since the match ignores letter case. */
export const ByOrderNumber: Story = {
  name: "Search — the marketplace's order number",
  play: searchPlay("mel-9004", [204n]),
};

/** The buyer's name, part of it, in another case. */
export const ByBuyerName: Story = {
  name: "Search — the buyer's name",
  play: searchPlay("bu rina", [203n]),
};

/** The buyer's phone — a part of the number. */
export const ByPhone: Story = {
  name: "Search — the buyer's phone",
  play: searchPlay("3456-0104", [204n]),
};

/** The buyer's marketplace username — 201's `lestari.shop`, typed in capitals. */
export const ByUsername: Story = {
  name: "Search — the buyer's username",
  play: searchPlay("LESTARI.SHOP", [201n]),
};

/** The resi (`receipt_code`) — 202's, the start of it. */
export const ByResi: Story = {
  name: "Search — the resi",
  play: searchPlay("jx0123", [202n]),
};

/**
 * A PRODUCT TITLE ON THE DRAFT'S LINES — the owner's B: *Mug Keramik* is one of 201's lines, a thing no row shows. 201 is
 * listed, and its row shows nothing extra: it matched on what the buyer bought, which the row does not list.
 */
export const ByProductTitle: Story = {
  name: "Search — a product title no row shows",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("draft-row-201")).not.toHaveTextContent("Mug Keramik");

    await search(canvasElement, "mug keramik");

    await expectRows(canvasElement, [201n]);
    await expect(canvas.getByTestId("draft-row-201")).not.toHaveTextContent("Mug");
    await expect(listReads().at(-1)?.search).toBe("mug keramik");
  },
};

/**
 * A DRAFT MATCHING ON SEVERAL LINES IS LISTED ONCE: "gr" is in two of 201's lines (*250gr*, *100 gram*) and in one of
 * 202's (*100gr*) — two rows, 201 once, and the total counts two drafts, not three lines.
 */
export const ALineMatchIsListedOnce: Story = {
  name: "Search — a draft matching on two lines is one row",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await search(canvasElement, "gr");

    await expectRows(canvasElement, [201n, 202n]);
    await expect(canvas.getAllByTestId("draft-row-201")).toHaveLength(1);
    await waitFor(() => expect(canvas.getByTestId("draft-summary-total-value")).toHaveTextContent("2"), { timeout: 5000 });
  },
};

// ── The address and the request ─────────────────────────────────────────────────────────────────

/**
 * THE TERM LANDS IN THE ADDRESS AS `q=` (a-lists-filters-live-in-the-url), and the request carries it TRIMMED: the spaces
 * a paste brings along are no part of the search.
 */
export const TheTermIsInTheAddressTrimmed: Story = {
  name: "Search — `q=` in the address, the request trimmed",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await search(canvasElement, "  MEL-9002  ");

    await expectRows(canvasElement, [202n]);
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent(/q=.*MEL-9002/), { timeout: 5000 });
    await expect(listReads().at(-1)?.search).toBe("MEL-9002");
    // The bar says it is narrowing the list, and offers its Clear — which fades in, so it is read until it is in.
    await expect(canvas.getByTestId("order-drafts-filters")).toHaveAttribute("data-filtering", "true");
    await waitFor(() => expect(canvas.getByTestId("order-drafts-filters-clear")).toBeVisible(), { timeout: 5000 });
  },
};

/** THE SHOP: Melati Store (22) — the request carries `shopId`, the address `shop=22`, the rows are that shop's only. */
export const AShopNarrowsTheList: Story = {
  name: "Shop — the request, the address and the rows",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(listReads().at(-1)?.shopId).toBe(0n);

    await pickShop(canvas, 22n);

    await expectRows(canvasElement, [202n, 204n, 206n]);
    await expect(listReads().at(-1)?.shopId).toBe(22n);
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("shop=22"), { timeout: 5000 });
  },
};

const AtANarrowedAddress = at({ pathname: "/outbound/order-drafts", search: "?q=mel-9002&shop=22" });

/** A REFRESH, OR BACK FROM A DRAFT, OPENS THE SAME NARROWED LIST — both controls are read from the address. */
export const TheAddressOpensNarrowed: Story = {
  name: "Address — `q` and `shop` open the list narrowed",
  render: () => <AtANarrowedAddress />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expectRows(canvasElement, [202n]);
    await expect(canvas.getByTestId("order-drafts-search")).toHaveValue("mel-9002");
    await waitFor(
      () => expect(within(canvas.getByTestId("order-drafts-shop-filter")).getByTestId("shop-select")).toHaveValue("Melati Store"),
      { timeout: 5000 },
    );
    await expect(listReads().at(-1)).toEqual(expect.objectContaining({ search: "mel-9002", shopId: 22n }));
  },
};

// Twenty more of Toko Melati's drafts at Melati Store (22) — 25 in all, two pages at the list's 20 — taken out again after.
const EXTRA = Array.from({ length: 20 }, (_, i) => ({
  ...orderDrafts.find((d) => d.id === 204n)!,
  id: BigInt(1001 + i),
  externalId: `MEL-PG-${1001 + i}`,
}));

/**
 * ANY CHANGE GOES BACK TO PAGE 1 — the page number belongs to the old result set, and page 2 of a narrower one is usually
 * empty, which reads as "nothing matched". From page 2: a shop, then (on page 2 again) a search, then the bar's Clear —
 * each one's request asks for page 1.
 */
export const AChangeGoesBackToPageOne: Story = {
  name: "A search, a shop and Clear each go back to page 1",
  beforeEach: () => {
    orderDrafts.push(...EXTRA);

    return () => {
      orderDrafts.splice(orderDrafts.length - EXTRA.length, EXTRA.length);
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const nextPage = async () => {
      await userEvent.click(canvas.getByTestId("page-next"));
      await waitFor(() => expect(listReads().at(-1)?.page).toBe(2), { timeout: 5000 });
    };
    await waitFor(() => expect(canvas.getAllByTestId(/^draft-row-/)).toHaveLength(20), { timeout: 5000 });

    await nextPage();
    await pickShop(canvas, 22n);
    await waitFor(() => expect(listReads().at(-1)).toEqual(expect.objectContaining({ shopId: 22n, page: 1 })), {
      timeout: 5000,
    });

    await nextPage();
    await search(canvasElement, "mel");
    await waitFor(() => expect(listReads().at(-1)).toEqual(expect.objectContaining({ search: "mel", page: 1 })), {
      timeout: 5000,
    });

    await nextPage();
    await userEvent.click(canvas.getByTestId("order-drafts-filters-clear"));
    await waitFor(() => expect(listReads().at(-1)).toEqual(expect.objectContaining({ search: "", shopId: 0n, page: 1 })), {
      timeout: 5000,
    });
  },
};

// ── Nothing found, and the summary ──────────────────────────────────────────────────────────────

/**
 * NOTHING MATCHES: the list's no-match state — the search-off icon, the drafts' own title, *Try another word, or clear the
 * filters.* and its Clear Filters — not the "no drafts yet" hint. Clear Filters empties both controls and the rows come
 * back.
 */
export const NothingMatches: Story = {
  name: "No match — the empty state and its Clear Filters",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await pickShop(canvas, 21n);
    await expectRows(canvasElement, [201n, 203n]);
    await search(canvasElement, "tidak-ada-yang-cocok");

    const empty = await canvas.findByTestId("order-drafts-empty", {}, { timeout: 5000 });
    await waitFor(() => expect(empty).toHaveTextContent("No drafts match these filters."), { timeout: 5000 });
    await expect(empty).toHaveTextContent("Try another word, or clear the filters.");
    await expect(empty).not.toHaveTextContent("No order drafts.");
    await expect(rowsShown(canvasElement)).toEqual([]);

    await userEvent.click(within(empty).getByTestId("order-drafts-clear-filters"));

    await expectRows(canvasElement, ALL);
    await expect(canvas.getByTestId("order-drafts-search")).toHaveValue("");
    await expect(within(canvas.getByTestId("order-drafts-shop-filter")).getByTestId("shop-select")).toHaveValue("");
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent(/^$/), { timeout: 5000 });
    await expect(canvas.queryByTestId("order-drafts-empty")).toBeNull();
  },
};

/**
 * THE SUMMARY CARDS FOLLOW THE FILTERS, as the order list's do: Melati Official (21) holds 201 and 203 — two drafts, none
 * ready, the oldest 201 (two days); Melati Store (22) holds 202, 204 and 206 — three, 202 ready, the oldest 202 (a day).
 * The oldest is read with the same filter as the list.
 */
export const TheSummaryFollowsTheFilters: Story = {
  name: "Summary — the three cards are the filtered set's",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const value = (card: string) => canvas.getByTestId(`draft-summary-${card}-value`);

    await pickShop(canvas, 21n);
    await waitFor(() => expect(value("total")).toHaveTextContent("2"), { timeout: 5000 });
    await expect(value("ready")).toHaveTextContent("0 of 2");
    await waitFor(() => expect(value("oldest")).toHaveTextContent("2 days"), { timeout: 5000 });

    await pickShop(canvas, 22n);
    await waitFor(() => expect(value("total")).toHaveTextContent("3"), { timeout: 5000 });
    await expect(value("ready")).toHaveTextContent("1 of 3");
    await waitFor(() => expect(value("oldest")).toHaveTextContent("1 day"), { timeout: 5000 });
    const oldestRead = orderDraftListScenario.requests.filter((r) => r.oldest).at(-1);
    await expect(oldestRead).toEqual(expect.objectContaining({ shopId: 22n, search: "" }));
  },
};

// ── Who gets the bar, and the phone ─────────────────────────────────────────────────────────────

const WarehouseAtANarrowedAddress = at({ pathname: "/outbound/order-drafts", search: "?q=MEL&shop=22" });

/**
 * A WAREHOUSE GETS NO BAR — it never has a draft, and already gets no summary. Nor may an address it was handed narrow
 * what it is shown unseen: every read it sends carries no search and no shop, and its empty list is the plain one.
 */
export const AWarehouseGetsNoBar: Story = {
  name: "Warehouse — no bar, and the address narrows nothing",
  beforeEach: asTeam(WAREHOUSE.id),
  render: () => <WarehouseAtANarrowedAddress />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const empty = await canvas.findByTestId("order-drafts-empty", {}, { timeout: 5000 });
    await expect(empty).toHaveTextContent("No order drafts.");
    await expect(canvas.queryByTestId("order-drafts-filters")).toBeNull();
    await expect(canvas.queryByTestId("order-drafts-search")).toBeNull();
    await expect(canvas.queryByTestId("order-drafts-clear-filters")).toBeNull();
    await expect(orderDraftListScenario.requests.length).toBeGreaterThan(0);
    for (const read of orderDraftListScenario.requests) {
      await expect(read).toEqual(expect.objectContaining({ search: "", shopId: 0n }));
    }
  },
};

/**
 * ON A PHONE the bar takes its phone form: the search stays in the row, the shop moves into the bar's sheet behind
 * Filter, full width; a shop picked there narrows the list and the Filter button counts it.
 */
export const OnAPhone: Story = {
  name: "Phone — the search in the row, the shop in the sheet",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const bar = canvas.getByTestId("order-drafts-filters");

    // The page fades in as it arrives (motion-is-small-quick-and-shared), so visibility is read until it holds.
    await waitFor(() => expect(within(bar).getByTestId("order-drafts-search")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("order-drafts-shop-filter")).toBeNull();

    await userEvent.click(within(bar).getByTestId("order-drafts-filters-open"));
    const sheet = await screen.findByTestId("order-drafts-filters-sheet");
    await waitFor(() => expect(sheet).toBeVisible(), { timeout: 5000 });
    await pickShop(within(sheet), 21n);
    await userEvent.click(within(sheet).getByTestId("order-drafts-filters-done"));
    await waitFor(() => expect(screen.queryByTestId("order-drafts-filters-sheet")).toBeNull(), { timeout: 5000 });

    await expectRows(canvasElement, [201n, 203n]);
    await waitFor(() => expect(within(bar).getByTestId("order-drafts-filters-count")).toHaveTextContent("1"), {
      timeout: 5000,
    });
  },
};
