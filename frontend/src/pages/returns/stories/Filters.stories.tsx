import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { pickTeam } from "../../../../.storybook/pageStory";
import { fillIn } from "../../../components/inputs/fillInStory";
import { searchMarks } from "../../../components/chrome/searchMarkStory";
import { aWordIsOneRead } from "../../../components/chrome/settledSearchStory";
import { orderClient } from "../../../api/clients";
import { Marketplace } from "../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { userEvent } from "../../../lib/userEventStory";
import {
  ACCEPTED_HERE,
  ASKED_LONG_AGO,
  KENANGA,
  RETURNS_META,
  WAITING_HERE,
  counts,
  listedIds,
  noRowOf,
  orderById,
  routedAt,
  rowOf,
  withReturns,
} from "./kit";

// BARANG MASUK › RETUR — THE TABS AND THE FILTERS (the-retur-list-prototype-is-accepted: search, *Diminta* date, seller,
// marketplace, courier; tabs and filters kept in the URL, a-lists-filters-live-in-the-url). Each narrows the rows AND the
// tab counts — the list and the stat are sent one filter — and an address carrying them opens the same narrowed list: a
// reload, a bookmark, Back from a row. Laid out as the warehouse order list's (retur-filters-are-the-order-lists): the
// search fills the strip, marketplace and courier sit in the Filter panel after the date, Reset is there from the start.

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/List/Filters",
  ...RETURNS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The team filter's field, as the picker shows the picked seller. */
const teamFilterInput = (canvasElement: HTMLElement) =>
  within(within(canvasElement).getByTestId("return-list-team-filter")).getByRole("combobox");

/** THE TAB AND THE FILTERS ARE WRITTEN TO THE URL as they are picked. */
export const TheTabAndFiltersLiveInTheUrl: Story = {
  name: "The tab and filters live in the URL",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 101n);

    await userEvent.click(canvas.getByTestId("return-list-tab-accepted"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("state=accepted"));

    await fillIn(canvas.getByTestId("return-list-search"), "Citra");
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("q=Citra"));

    await pickTeam(canvas.getByTestId("return-list-team-filter"), "SL-01");
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("team=12"));
    await rowOf(canvasElement, 103n);
    await noRowOf(canvasElement, 104n);
  },
};

const KenangaAccepted = routedAt(`?state=accepted&team=${KENANGA}`);

/**
 * …AND AN ADDRESS WITH THEM OPENS THE SAME LIST — a reload: Kenanga's one accepted return on Sudah diterima, the seller in
 * its field, the counts Kenanga's own.
 */
export const AnAddressOpensTheSameList: Story = {
  name: "An address opens the same list",
  render: () => <KenangaAccepted />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 111n);

    await expect(canvas.getByTestId("return-list-tab-accepted")).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(listedIds(canvasElement)).toEqual(["111"]));
    await counts(canvasElement, 1, 1);
    await waitFor(() => expect(teamFilterInput(canvasElement)).toHaveValue("Toko Kenanga"));
  },
};

/**
 * BACK FROM A ROW COMES BACK FILTERED: the seller picked, Terima opens the accept page carrying the address, and its Back
 * lands on the same narrowed list — the filter still in its field and in the URL.
 */
export const TheFiltersComeBackFromTheAcceptPage: Story = {
  name: "The filters come back from the accept page",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 110n);

    await pickTeam(canvas.getByTestId("return-list-team-filter"), "SL-01");
    await noRowOf(canvasElement, 110n);
    // The filter's own URL write (a gathered `replace`) can land after the rows — wait for it, as a person's click would.
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("team=12"));
    await userEvent.click(canvas.getByTestId("return-list-accept-101"));
    await waitFor(() => expect(canvas.getByTestId("at-return-accept-from")).toHaveTextContent("/inventories/returns?team=12"));

    await userEvent.click(canvas.getByTestId("at-return-accept-back"));
    await rowOf(canvasElement, 101n);
    await expect(canvas.getByTestId("location-search")).toHaveTextContent("team=12");
    await noRowOf(canvasElement, 110n);
    await counts(canvasElement, WAITING_HERE.length - 1, ACCEPTED_HERE.length - 1);
    await waitFor(() => expect(teamFilterInput(canvasElement)).toHaveValue("Toko Melati"));
  },
};

/** THE CREW'S FILTERS narrow the rows and the tab counts alike — the seller here; a resi from a parcel's label below. */
export const TheFiltersNarrowRowsAndCounts: Story = {
  name: "The filters narrow rows and counts",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 101n);

    await pickTeam(canvas.getByTestId("return-list-team-filter"), "SL-02");
    await rowOf(canvasElement, 110n);
    await noRowOf(canvasElement, 101n);
    await counts(canvasElement, 1, 1);

    // A resi from a parcel's label finds its one return.
    await userEvent.click(canvas.getByTestId("return-list-filters-clear"));
    await rowOf(canvasElement, 101n);
    await fillIn(canvas.getByTestId("return-list-search"), orderById(102n).receiptCode);
    await noRowOf(canvasElement, 101n);
    await rowOf(canvasElement, 102n);
    await counts(canvasElement, 1, 0);
  },
};

/**
 * THE DATE WINDOW READS WHEN THE RETURN STARTED WAITING — the trigger says *Waiting* (Menunggu, named as the tab:
 * retur-dates-follow-the-tabs); the last month leaves out the return asked
 * 120 days ago, in the rows and the counts, and is kept in the URL. (Waiting returns only: the stub dates a fixture's
 * claim six days after it was placed, which for an accepted fixture order is still ahead.)
 */
export const TheAskedWindowNarrowsRowsAndCounts: Story = {
  name: "The asked window narrows rows and counts",
  beforeEach: withReturns({ accepted: [] }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, ASKED_LONG_AGO);
    await expect(canvas.getByTestId("return-list-date-field-label")).toHaveTextContent("Waiting");

    await userEvent.click(canvas.getByTestId("return-list-date"));
    const lastMonth = await screen.findByTestId("return-list-date-quick-1m");
    await waitFor(() => expect(lastMonth).toBeVisible());
    await userEvent.click(lastMonth);

    await noRowOf(canvasElement, ASKED_LONG_AGO);
    await rowOf(canvasElement, 101n);
    await counts(canvasElement, WAITING_HERE.length - 1, 0);
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("range=1m"));
  },
};

/**
 * TWO DATES, NAMED AS THE TABS (owner: *"Diminta itu lebih cocok diproses dan ada tipe diterima"*, then *"atau sesuai tab
 * saja, menjadi menunggu"*, retur-dates-follow-the-tabs) — Menunggu, the default, and Diterima. ⚠ Diterima is not read yet:
 * it carries its mark, the screen's strip lists it, and with it picked the window is left out — the old return is back.
 */
export const TheDateIsWaitingOrAccepted: Story = {
  name: "The date is Waiting or Accepted",
  beforeEach: withReturns({ accepted: [] }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, ASKED_LONG_AGO);
    await expect(canvas.getByTestId("not-implemented-summary")).toBeInTheDocument();

    // The last month, on Menunggu: the old return goes.
    await userEvent.click(canvas.getByTestId("return-list-date"));
    const waiting = await screen.findByTestId("return-list-date-field-waiting");
    await waitFor(() => expect(waiting).toBeVisible());
    const accepted = screen.getByTestId("return-list-date-field-accepted");
    await expect(within(waiting).getByRole("radio")).toBeChecked();
    await expect(within(waiting).queryByTestId(/^not-implemented-/)).toBeNull();
    await expect(within(accepted).getByTestId("not-implemented-acceptedDate")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("return-list-date-quick-1m"));
    await noRowOf(canvasElement, ASKED_LONG_AGO);

    // Diterima: the trigger says so, the address keeps it — and the window is thrown away, so the old return is back.
    await userEvent.click(canvas.getByTestId("return-list-date"));
    const acceptedAgain = await screen.findByTestId("return-list-date-field-accepted");
    await waitFor(() => expect(acceptedAgain).toBeVisible());
    await userEvent.click(acceptedAgain);
    await waitFor(() => expect(canvas.getByTestId("return-list-date")).toHaveTextContent("Accepted · Last 1 month"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("date=accepted"));
    await rowOf(canvasElement, ASKED_LONG_AGO);
  },
};

const EveryReturn = routedAt("?state=all");

/**
 * MARKETPLACE AND COURIER ARE IN THE FILTER PANEL, as on the order list (retur-filters-are-the-order-lists). The strip is the
 * search — taking the room up to the team — the team, the date, Filter and Reset, there from the start and off. The panel's
 * chips are a draft until Terapkan; applied, they are named under the strip, each with its ×; Reset clears them all.
 */
export const MarketplaceAndCourierAreInThePanel: Story = {
  name: "Desktop — marketplace and courier are in the Filter panel",
  render: () => <EveryReturn />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 101n);
    const strip = canvas.getByTestId("return-list-filters");
    // The runner's canvas decides the shell: a phone keeps its sheet of pickers (a-phone-filters-from-a-sheet).
    if (!within(strip).queryByTestId("return-list-date")) return;

    // The strip: no marketplace or courier picker in it; Reset there, off; the search runs up to the team, the date
    // after it and the panel's button after the date.
    await expect(within(strip).queryByTestId("return-list-marketplace-filter")).toBeNull();
    await expect(within(strip).queryByTestId("return-list-courier-filter")).toBeNull();
    const resetButton = within(strip).getByTestId("return-list-filters-clear");
    await expect(resetButton).toBeDisabled();
    await expect(resetButton).toHaveTextContent(/^Reset$/);
    const search = within(strip).getByTestId("return-list-search").parentElement!.getBoundingClientRect();
    const team = within(strip).getByTestId("return-list-team-filter").getBoundingClientRect();
    await expect(team.left - search.right).toBeLessThan(24);
    const order = ["return-list-team-filter", "return-list-date", "return-list-filters-open"].map((id) => within(strip).getByTestId(id));
    for (const [i, el] of order.slice(1).entries()) {
      await expect(order[i]!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    await expect(search.width).toBeGreaterThan(300);

    // The panel: chips, a draft until Terapkan.
    await userEvent.click(within(strip).getByTestId("return-list-filters-open"));
    const panel = await screen.findByTestId("return-list-filters-sheet");
    await waitFor(() => expect(panel).toBeVisible());
    await expect(within(panel).getByTestId("return-list-marketplace-chip-0")).toHaveAttribute("aria-pressed", "true");
    await expect(within(panel).getByTestId("return-list-courier-chip-0")).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(within(panel).getByTestId(`return-list-marketplace-chip-${Marketplace.SHOPEE}`));
    await userEvent.click(within(panel).getByTestId("return-list-courier-chip-91"));
    await expect(canvas.getByTestId("location-search")).not.toHaveTextContent("courier");
    await userEvent.click(within(panel).getByTestId("return-list-filters-apply"));

    // Applied: Shopee by JNE is 101 waiting and 103 accepted; the button counts two, Reset is on.
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("courier=91"));
    await waitFor(() => expect([...listedIds(canvasElement)].sort()).toEqual(["101", "103"]));
    await counts(canvasElement, 1, 1);
    await waitFor(() => expect(within(strip).getByTestId("return-list-filters-count")).toHaveTextContent("2"));
    await expect(resetButton).toBeEnabled();

    // Named under the strip, in the panel's order — and an × sets one back at once.
    const line = await within(strip).findByTestId("return-list-filters-applied");
    const chips = [...line.querySelectorAll("[data-testid^='return-list-filters-applied-']")]
      .map((el) => el.getAttribute("data-testid")!.replace("return-list-filters-applied-", ""))
      .filter((id) => !id.endsWith("-remove"));
    await expect(chips).toEqual(["marketplace", "courier"]);
    await expect(within(line).getByTestId("return-list-filters-applied-courier")).toHaveTextContent("JNE");
    await userEvent.click(within(line).getByTestId("return-list-filters-applied-courier-remove"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).not.toHaveTextContent("courier"));
    await waitFor(() => expect(within(strip).getByTestId("return-list-filters-count")).toHaveTextContent("1"));

    // Reset clears every one, the line goes, and Reset turns itself off where it is.
    await userEvent.click(resetButton);
    await waitFor(() => expect(canvas.queryByTestId("return-list-filters-applied")).toBeNull());
    await waitFor(() => expect(resetButton).toBeDisabled());
    await waitFor(() => expect(canvas.getByTestId("location-search")).not.toHaveTextContent("marketplace"));
  },
};

const LazadaByCourier95 = routedAt(`?state=all&marketplace=${Marketplace.LAZADA}&courier=95`);

/** THE MARKETPLACE AND THE COURIER narrow together — from an address: Lazada by courier 95 is one accepted return. */
export const TheMarketplaceAndCourierNarrow: Story = {
  name: "The marketplace and courier narrow",
  render: () => <LazadaByCourier95 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 104n);

    await expect(canvas.getByTestId("return-list-tab-all")).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(listedIds(canvasElement)).toEqual(["104"]));
    await counts(canvasElement, 0, 1);
  },
};

// A TYPED WORD IS ONE READ, AND ITS KEYS DRAW THE SEARCH BOX ALONE (#500,
// the-list-searches-settle-in-their-box-warehouse-first): the box holds the word while it is typed (SettledSearch) and
// hands the list the word once typing pauses — no key draws the strip, so none draws the page or a row, and no prefix
// of the word is ever asked.
export const ATypedWordIsOneRead: Story = {
  name: "A typed word is one read",
  play: async ({ canvasElement }) => {
    await aWordIsOneRead(canvasElement, {
      search: "return-list-search",
      strip: "return-list-filters",
      word: "joko",
      reads: [[orderClient, "orderList"], [orderClient, "orderStat"]],
    });
  },
};

/**
 * THE SEARCH MARKS WHAT IT FOUND (a-search-marks-what-it-found) — in the resi, in the buyer's name, and the order's own number
 * only when it is the whole term, as the server matches it.
 */
export const TheSearchMarksWhatItFound: Story = {
  name: "The search marks what it found",
  play: async ({ canvasElement }) => {
    const row = await rowOf(canvasElement, 101n);
    const [search, id] = ["return-list-search", row.getAttribute("data-testid")!];
    const { customerName, receiptCode } = orderById(101n);

    await searchMarks(canvasElement, { search, term: receiptCode.toLowerCase(), row: id, marks: [receiptCode] });
    await searchMarks(canvasElement, { search, term: customerName.toLowerCase(), row: id, marks: [customerName] });
  },
};
