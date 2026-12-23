import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { longShopEntriesBook, shopEntriesCalls, withShopEntriesBook } from "../../../../.storybook/shopEntriesStub";
import { SHOP_ENTRIES_PATH } from "../../../features/settlement/shopEntries";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { formatRupiah, formatSignedRupiah } from "../../../lib/money";
import { userEvent } from "../../../lib/userEventStory";
import { SettlementShopEntriesPage } from "../index";

// THE SEARCH OVER THE REFERENCE COLUMN (shop-entries-search-the-reference, backlog #286) — what that column shows is what
// it finds: a hand row's note, an imported row's statement description, and the order ref a statement line carried
// (*Ref … · no order found*, *… several orders*). The order settlement list's own search box, first in the filter row,
// debounced; it narrows the rows, the cards and the pager, lives in the URL, and counts in the filter bar's clear.
//
// The stub's book (.storybook/shopEntriesStub.ts), in the last month: 7101 / 7108 withdrawals *Penarikan dana ke rekening
// BCA*, 7102 a payout whose ref 241101ABCD found no order, 7103 one whose ref 241102DUPE found two live orders (no
// description), 7104 *TikTok Ads — top up saldo iklan*, 7105 *Biaya layanan transaksi*, 7106 a hand adjustment *Perbaikan
// laporan — ongkir 3 pesanan tercatat dua kali*, 7107 a reimbursement whose ref 241020WXYZ found no order (no
// description). Made-up data.

const norm = (s: string) => s.replace(/\s/g, " ");

const at = (search = "") =>
  routedPage(
    [
      {
        path: SHOP_ENTRIES_PATH,
        element: (
          <>
            <SettlementShopEntriesPage />
            <LocationProbe />
          </>
        ),
      },
      marker("/settlement/imports/:fileId", "at-import-file"),
    ],
    `${SHOP_ENTRIES_PATH}${search}`,
  );

const meta = {
  title: "Pages/Selling/Settlement/Shop Entries/Search",
  component: SettlementShopEntriesPage,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: [asTeam(12n), asRole(Role.SELLING_OWNER)],
  render: at(),
} satisfies Meta<typeof SettlementShopEntriesPage>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement, count = 8) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent(String(count)), { timeout: 4000 });
  return canvas;
}

/** Types a term the way a person pastes it — one change, so the debounce answers once. */
async function search(canvas: ReturnType<typeof within>, term: string) {
  const field = canvas.getByTestId("shop-entries-search");
  await userEvent.click(field);
  await userEvent.paste(term);
}

/** The listed rows' ids, in order. */
function listed(canvas: ReturnType<typeof within>): (string | null)[] {
  return within(canvas.getByTestId("shop-entries-table"))
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.getAttribute("data-testid"));
}

/** A LINE'S ORDER REF NARROWS THE ROWS AND THE CARDS — 241020WXYZ is on no description, only on its statement line. */
export const ARefNarrowsTheRowsAndTheCards: Story = {
  name: "An order ref narrows the rows and the cards",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("shop-entries-search")).toHaveAttribute("placeholder", "Search reference, order ref or description");

    await search(canvas, "wxyz");

    await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent("1"));
    await expect(listed(canvas)).toEqual(["shop-entry-7107"]);
    await expect(canvas.getByTestId("shop-entry-ref-7107")).toHaveTextContent("Ref 241020WXYZ · no order found");
    await expect(canvas.getByTestId("shop-entries-received")).toHaveTextContent(norm(formatSignedRupiah(8_000)));
    await expect(canvas.getByTestId("shop-entries-withdrawn")).toHaveTextContent(norm(formatRupiah(0)));
    // The server is asked with the text; the URL keeps it; the filter bar offers its clear.
    await expect(shopEntriesCalls.at(-1)?.filter?.q).toBe("wxyz");
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("q=wxyz"));
    await expect(canvas.getByTestId("shop-entries-filters-clear")).toBeInTheDocument();

    // A several-orders line's ref, any case — its row names both orders.
    await userEvent.click(canvas.getByTestId("shop-entries-search-clear"));
    await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent("8"));
    await search(canvas, "241102dupe");
    await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent("1"));
    await expect(listed(canvas)).toEqual(["shop-entry-7103"]);
    await expect(canvas.getByTestId("shop-entry-ref-7103")).toHaveTextContent("#5001, #5002");
    await expect(canvas.getByTestId("shop-entries-received")).toHaveTextContent(norm(formatSignedRupiah(64_000)));
  },
};

/** A DESCRIPTION WORD FINDS ITS ROW — a statement's words (the row's note) and a hand row's own, case-folded. */
export const ADescriptionWordFindsItsRow: Story = {
  name: "A description word finds its row",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await search(canvas, "Rekening BCA");
    await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent("2"));
    await expect(listed(canvas)).toEqual(["shop-entry-7101", "shop-entry-7108"]);
    // The cards are the two withdrawals' alone.
    await expect(canvas.getByTestId("shop-entries-withdrawn")).toHaveTextContent(norm(formatRupiah(1_700_000)));
    await expect(canvas.getByTestId("shop-entries-received")).toHaveTextContent(norm(formatSignedRupiah(0)));

    await userEvent.click(canvas.getByTestId("shop-entries-search-clear"));
    await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent("8"));
    await search(canvas, "ONGKIR");
    await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent("1"));
    await expect(listed(canvas)).toEqual(["shop-entry-7106"]);
    await expect(canvas.getByTestId("shop-entry-ref-7106")).toHaveTextContent("Perbaikan laporan");
  },
};

/** NO MATCH SHOWS THE EMPTY STATE — the filtered one, whose Clear Filters empties the search too. */
export const NoMatchShowsTheEmptyState: Story = {
  name: "No match · the empty state",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await search(canvas, "tidak ada");
    await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent("0"));
    await expect(canvas.getByTestId("shop-entries-empty")).toHaveTextContent("No shop entries match these filters.");
    await expect(canvas.getByTestId("shop-entries-received")).toHaveTextContent(norm(formatSignedRupiah(0)));

    await userEvent.click(canvas.getByTestId("shop-entries-empty-clear"));
    await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent("8"));
    await expect(canvas.getByTestId("shop-entries-search")).toHaveValue("");
    await waitFor(() => expect(canvas.getByTestId("location-search").textContent ?? "").not.toContain("q="));
  },
};

/** THE SEARCH IS KEPT IN THE URL (acceptance shop_entry 6) — a link or a reload opens the same searched list, and the
 *  filter bar's Clear Filters takes the search with the other filters. */
export const TheSearchIsKeptInTheUrl: Story = {
  name: "Kept in the URL · cleared with the filters",
  render: at("?q=dupe&kind=fund"),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, 1);
    await expect(canvas.getByTestId("shop-entries-search")).toHaveValue("dupe");
    await expect(listed(canvas)).toEqual(["shop-entry-7103"]);
    await expect(shopEntriesCalls.at(-1)?.filter?.q).toBe("dupe");

    await userEvent.click(canvas.getByTestId("shop-entries-filters-clear"));
    await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent("8"));
    await expect(canvas.getByTestId("shop-entries-search")).toHaveValue("");
    await expect(shopEntriesCalls.at(-1)?.filter?.q).toBe("");
  },
};

/** TYPING ASKS ONCE PER PAUSE — a word typed key by key is one request with the whole word, never one per key. */
export const TypingAsksOncePerPause: Story = {
  name: "Typing is debounced",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const before = shopEntriesCalls.length;

    // KEY BY KEY, IN ONE BURST (#482): with a pause after each key, a busy run drew the page so slowly that the 250 ms
    // debounce ran out between two keys — a read per prefix that no person's pause made. The burst keeps every key
    // inside the pause, so the story asks exactly what it names.
    await userEvent.type(canvas.getByTestId("shop-entries-search"), "dupe", { delay: null });
    await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent("1"));

    const asked = shopEntriesCalls.slice(before).map((req) => req.filter?.q);
    await expect(asked).toEqual(["dupe"]);
  },
};

/** The reads asked since `before` — each one's search and kinds, the two a Clear Filters moves together. */
const readsSince = (before: number) =>
  shopEntriesCalls.slice(before).map((req) => ({ q: req.filter?.q ?? "", kinds: req.filter?.settlementTypes ?? [] }));

/** CLEAR FILTERS ASKS ONE READ (shop-entries-search-the-reference, its 2026-12-10 🔄 — backlog #350) — with a search and a
 *  kind set, Clear Filters empties both in one change, so the page asks once, for the cleared list: never the old search
 *  with the kind already cleared first. */
export const ClearFiltersAsksOneRead: Story = {
  name: "Clear Filters asks one read",
  render: at("?q=dupe&kind=fund"),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, 1);
    const before = shopEntriesCalls.length;

    await userEvent.click(canvas.getByTestId("shop-entries-filters-clear"));
    await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent("8"));
    // Past the search's debounce: a read it still had to ask would be in by now.
    await new Promise((r) => setTimeout(r, 400));

    await expect(readsSince(before)).toEqual([{ q: "", kinds: [] }]);
    await expect(canvas.getByTestId("shop-entries-search")).toHaveValue("");
  },
};

/** TYPING AFTER A CLEAR IS STILL DEBOUNCED — a word typed straight after Clear Filters, while the old search would still
 *  sit in the debounce, is one read with the whole word: never one per key, never the cleared word asked again. */
export const TypingAfterAClearIsStillDebounced: Story = {
  name: "Typing after a clear is still debounced",
  render: at("?q=dupe&kind=fund"),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, 1);
    const before = shopEntriesCalls.length;

    await userEvent.click(canvas.getByTestId("shop-entries-filters-clear"));
    // In one burst, as Typing is debounced types (#482).
    await userEvent.type(canvas.getByTestId("shop-entries-search"), "wxyz", { delay: null });
    await waitFor(() => expect(listed(canvas)).toEqual(["shop-entry-7107"]));
    await expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent("1");

    await expect(readsSince(before)).toEqual([
      { q: "", kinds: [] },
      { q: "wxyz", kinds: [] },
    ]);
  },
};

/** THE SEARCH STARTS THE PAGER OVER (every-list-pages-with-the-growing-pager) — page 2 of the whole list is not page 2 of
 *  the searched one. 25 withdrawals *Penarikan dana #1…#25*: "dana #1" is #1 and #10–#19, one page. */
export const TheSearchStartsThePagerOver: Story = {
  name: "The search starts the pager over",
  beforeEach: () => withShopEntriesBook(longShopEntriesBook(25)),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, 25);
    await userEvent.click(canvas.getByTestId("shop-entries-pager-next"));
    await waitFor(() => expect(shopEntriesCalls.at(-1)?.page?.page).toBe(2));

    await search(canvas, "dana #1");
    await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent("11"));
    await expect(shopEntriesCalls.at(-1)?.page?.page).toBe(1);
    await waitFor(() => expect(within(canvas.getByTestId("shop-entries-table")).getAllByRole("row")).toHaveLength(12));
  },
};

/** ON A PHONE THE SEARCH STAYS IN THE ROW — the other filters go in the sheet — and it counts on the Filters button. */
export const OnAPhoneTheSearchStaysInTheRow: Story = {
  name: "Phone · the search stays in the row",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("shop-entries-search")).toBeVisible();
    await expect(canvas.queryByTestId("shop-entries-kind")).toBeNull();

    await search(canvas, "layanan");
    await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent("1"));
    await expect(canvas.getByTestId("shop-entry-7105")).toBeInTheDocument();
    await expect(canvas.queryByTestId("shop-entry-7101")).toBeNull();
    await waitFor(() => expect(canvas.getByTestId("shop-entries-filters-count")).toHaveTextContent("1"));
  },
};
