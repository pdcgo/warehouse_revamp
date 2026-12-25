import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { LocationProbe, besideTheOpenSidebar, routedPage } from "../../../../.storybook/pageStory";
import { TAG } from "../../../../.storybook/restockTagKit";
import { customShipmentClient, restockClient, userClient } from "../../../api/clients";
import { marksIn, searchMarks } from "../../../components/chrome/searchMarkStory";
import { aWordIsOneRead } from "../../../components/chrome/settledSearchStory";
import { userEvent } from "../../../lib/userEventStory";
import { RestockWarehousePage } from "../index";
import { WAREHOUSE_META, loaded } from "./kit";

// RESTOCK WAREHOUSE — the status tabs, the filters kept in the URL, and the empty hint that clears them.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/List/Filters",
  ...WAREHOUSE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// NOTHING MATCHES — the empty hint says so and clears the filters (an-empty-list-shows-a-hint); so does the strip's
// Reset, which stays on screen once they are cleared, off (a-list-search-fills-the-strip-and-reset-ends-it). The status
// tab is not a filter, and stays.
const AtNoMatch = routedPage(
  [{ path: "/inventories/restock", element: <><RestockWarehousePage /><LocationProbe /></> }],
  "/inventories/restock?status=ongoing&q=nothing-is-called-this",
);

export const NothingMatchesClearsTheFilters: Story = {
  name: "Nothing matches",
  render: () => <AtNoMatch />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByTestId("restock-inbound-empty", {}, { timeout: 4000 });

    await expect(empty).toHaveTextContent("No restocks match.");
    await expect(canvas.getByTestId("restock-inbound-filter-clear")).toBeEnabled();
    await userEvent.click(within(empty).getByRole("button", { name: "Clear Filters" }));

    await canvas.findByTestId("restock-row-501", {}, { timeout: 4000 });
    await expect(canvas.getByTestId("restock-inbound-search")).toHaveValue("");
    await expect(canvas.getByTestId("restock-tab-ongoing")).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getByTestId("restock-inbound-filter-clear")).toBeDisabled();
  },
};

// THE SEARCH FILLS, RESET ENDS THE STRIP (owner, a-list-search-fills-the-strip-and-reset-ends-it) — 1440 beside the
// open sidebar, the stories' screen: the search runs up to Dari; the date and Reset wrap to a second row, as the date
// did before, Reset right after the date, there from the start and off until a filter narrows the list; setting one
// moves nothing.
export const SearchFillsResetEnds: Story = {
  name: "Search fills · Reset at the end",
  globals: { viewport: { value: "desktop1440" } },
  decorators: [besideTheOpenSidebar],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(1440);

    const reset = canvas.getByTestId("restock-inbound-filter-clear");
    await expect(reset).toBeDisabled();
    await expect(reset).toHaveTextContent(/^Reset$/);
    // The search up to Dari; Reset the strip's last control, right after the date on its line.
    const search = canvas.getByTestId("restock-inbound-search").getBoundingClientRect();
    await expect(canvas.getByTestId("restock-inbound-from").getBoundingClientRect().left - search.right).toBeLessThan(24);
    const date = canvas.getByTestId("restock-inbound-date").getBoundingClientRect();
    await expect(Math.abs(reset.getBoundingClientRect().top - date.top)).toBeLessThan(8);
    await expect(reset.getBoundingClientRect().left - date.right).toBeLessThan(24);

    const before = reset.getBoundingClientRect().left;
    await userEvent.type(canvas.getByTestId("restock-inbound-search"), "501", { delay: 30 });
    await waitFor(() => expect(reset).toBeEnabled());
    await expect(reset.getBoundingClientRect().left).toBe(before);
    await userEvent.click(reset);
    await waitFor(() => expect(reset).toBeDisabled());
    await expect(canvas.getByTestId("restock-inbound-search")).toHaveValue("");
  },
};

export const FiveStatusTabs: Story = {
  name: "Status tabs",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    for (const tab of ["all", "ongoing", "arrived", "accepted", "lost", "cancelled"]) {
      await expect(canvas.getByTestId(`restock-tab-${tab}`)).toBeVisible();
    }
  },
};

// THE FILTERS LIVE IN THE URL (a-lists-filters-live-in-the-url) — opened at a URL, the tab and the person's role are
// its; a change is written back. The 7-day window is the default, so it is not in the URL at all.
const AtFilteredUrl = routedPage(
  [{ path: "/inventories/restock", element: <><RestockWarehousePage /><LocationProbe /></> }],
  "/inventories/restock?status=arrived&role=accepted",
);

export const FiltersLiveInTheUrl: Story = {
  name: "In the URL",
  render: () => <AtFilteredUrl />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("restock-row-502", {}, { timeout: 4000 });
    const location = canvas.getByTestId("location-search");

    await expect(canvas.getByTestId("restock-tab-arrived")).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getByTestId("restock-inbound-actor-role")).toHaveTextContent("Counted by");
    await expect(canvas.queryByTestId("restock-row-501")).toBeNull();

    await userEvent.click(canvas.getByTestId("restock-tab-ongoing"));
    await waitFor(() => expect(location).toHaveTextContent("status=ongoing"));
    await expect(location).toHaveTextContent("role=accepted");
    await expect(location).not.toHaveTextContent("range=");
  },
};

// THE PAGE'S PEOPLE ARE NAMED ONCE (#133, the-speed-audits-old-findings-are-fixed-smallest-first) — the rows' (who raised,
// signed for, accepted each) and the person filter's people come from ONE UserByIDs of both id sets; a read each was
// UserByIDs twice a load.
export const ThePeopleAreNamedOnce: Story = {
  name: "People named once",
  beforeEach: () => {
    const spy = spyOn(userClient, "userByIDs");

    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("restock-created-by-501")).toHaveTextContent(/^by /));

    // On a phone the person filter is in the sheet.
    const open = canvas.queryByTestId("restock-inbound-filter-open");
    let controls = canvas;
    if (open) {
      await userEvent.click(open);
      const sheet = await screen.findByTestId("restock-inbound-filter-sheet");
      await waitFor(() => expect(sheet).toBeVisible());
      controls = within(sheet);
    }

    const input = within(controls.getByTestId("restock-inbound-person")).getByRole("combobox");
    await userEvent.click(input);
    await waitFor(
      () => {
        const listbox = document.getElementById(input.getAttribute("aria-controls") ?? "");
        expect(listbox).not.toBeNull();
        expect(within(listbox!).getAllByTestId(/^person-filter-option-/)[0]).toBeVisible();
      },
      { timeout: 5000 },
    );
    // Named, every one — "#66" would be an id the one read never asked for.
    const listbox = document.getElementById(input.getAttribute("aria-controls") ?? "")!;
    for (const option of within(listbox).getAllByTestId(/^person-filter-option-/)) {
      await expect(option).not.toHaveTextContent(/^#\d/);
    }

    await expect(
      (userClient.userByIDs as unknown as { mock: { calls: unknown[] } }).mock.calls,
    ).toHaveLength(1);
  },
};

// EVERY FILTER CARRIES ITS ICON (owner, a-restock-filter-carries-its-icon) — the team a group of people (it was a
// building), the tags a tag, the person a person, the date its calendar, the search its magnifier; the team's field
// reads *Every team*.
export const EveryFilterCarriesItsIcon: Story = {
  name: "Every filter its icon",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const from = canvas.getByTestId("restock-inbound-from");
    await expect(within(from).getByTestId("team-select-icon")).toBeVisible();
    await expect(within(from).getByRole("combobox")).toHaveAttribute("placeholder", "Every team");
    await expect(canvas.getByTestId("restock-tag-filter-icon")).toBeVisible();
    await expect(canvas.getByTestId("restock-inbound-actor-icon")).toBeVisible();
    await expect(canvas.getByTestId("restock-inbound-date").querySelector("svg")).not.toBeNull();
  },
};

// THE DATES ARE TOO NARROW (owner, the-empty-list-says-to-widen-the-dates) — a window two days long in 2020: no rows,
// while the cards count 3 on their way. The empty list says the window hides them, and Widen Dates opens the date
// panel; every date brings 501 back.
const AtANarrowWindow = routedPage(
  [{ path: "/inventories/restock", element: <><RestockWarehousePage /><LocationProbe /></> }],
  "/inventories/restock?range=2020-01-01..2020-01-02",
);

export const TooNarrowDatesSayToWiden: Story = {
  name: "Too narrow dates · widen",
  render: () => <AtANarrowWindow />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByTestId("restock-inbound-empty", {}, { timeout: 4000 });
    await waitFor(() => expect(empty).toHaveTextContent("No restocks in this date range"));
    await expect(empty).toHaveTextContent("Try widening the dates.");
    await expect(canvas.getByTestId("restock-stat-restocks-value")).toHaveTextContent("3");

    await userEvent.click(within(empty).getByTestId("restock-inbound-widen-dates"));
    const panel = await screen.findByTestId("restock-inbound-date-panel");
    await waitFor(() => expect(panel).toBeVisible());

    await userEvent.click(within(panel).getByTestId("restock-inbound-date-clear"));
    await canvas.findByTestId("restock-row-501", {}, { timeout: 4000 });
  },
};

// …ON A PHONE the date sits in the filter sheet: Widen Dates opens the sheet and the date panel in it.
export const TooNarrowDatesSayToWidenOnAPhone: Story = {
  name: "Too narrow dates · widen, phone",
  globals: { viewport: { value: "mobile2" } },
  render: () => <AtANarrowWindow />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByTestId("restock-inbound-empty", {}, { timeout: 4000 });
    await waitFor(() => expect(empty).toHaveTextContent("No restocks in this date range"));

    await userEvent.click(within(empty).getByTestId("restock-inbound-widen-dates"));
    const sheet = await screen.findByTestId("restock-inbound-filter-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    const panel = await screen.findByTestId("restock-inbound-date-panel");
    await waitFor(() => expect(panel).toBeVisible());
  },
};

// A PHONE NAMES THE FILTERS SET IN ITS SHEET (the-phones-restock-filters-say-what-is-set) — a chip each under the search,
// with its own ×; the sheet stays shut. One taken off widens the list. A desktop shows them in the strip already, so it
// draws no line.
const AtThreeFilters = routedPage(
  [{ path: "/inventories/restock", element: <><RestockWarehousePage /><LocationProbe hidden /></> }],
  `/inventories/restock?range=all&from=12&tag=${TAG.prioritas}`,
);

export const APhoneNamesItsFilters: Story = {
  name: "Phone — the set filters as chips",
  globals: { viewport: { value: "mobile2" } },
  render: () => <AtThreeFilters />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("restock-inbound-filter-applied-from")).toHaveTextContent(/From.*Toko Melati/));
    await waitFor(() => expect(canvas.getByTestId(`restock-inbound-filter-applied-tag-${TAG.prioritas}`)).toHaveTextContent("Prioritas"));
    await expect(canvas.getByTestId("restock-inbound-filter-applied-date")).toHaveTextContent(/Created.*All dates/);
    await expect(canvas.queryByTestId("restock-row-506")).toBeNull();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

    await userEvent.click(canvas.getByTestId(`restock-inbound-filter-applied-tag-${TAG.prioritas}-remove`));
    await userEvent.click(canvas.getByTestId("restock-inbound-filter-applied-from-remove"));
    await canvas.findByTestId("restock-row-506", {}, { timeout: 4000 });
    await expect(canvas.queryByTestId("restock-inbound-filter-applied-from")).toBeNull();
    await expect(canvas.getByTestId("restock-inbound-filter-applied-date")).toBeVisible();
    await expect(screen.queryByTestId("restock-inbound-filter-sheet")).toBeNull();
  },
};

export const ADesktopDrawsNoChips: Story = {
  name: "Desktop — no chips, the strip shows them",
  render: () => <AtThreeFilters />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("restock-inbound-from")).toBeVisible();
    await expect(canvas.queryByTestId("restock-inbound-filter-applied")).toBeNull();
  },
};

/** Opens the phone's filter sheet, once it is drawn. */
async function openTheSheet(canvas: ReturnType<typeof within>) {
  await userEvent.click(canvas.getByTestId("restock-inbound-filter-open"));
  const sheet = await screen.findByTestId("restock-inbound-filter-sheet");
  await waitFor(() => expect(sheet).toBeVisible());
  return sheet;
}

// THE PEOPLE ARE LISTED AS WIDE AS THE WHOLE CONTROL (the-phones-restock-filters-say-what-is-set) — the role takes a third
// of the row, and a list as wide as what was left cut the names.
export const ThePeopleListFillsTheControl: Story = {
  name: "Phone — the people list as wide as the control",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const sheet = await openTheSheet(canvas);
    const person = within(sheet).getByTestId("restock-inbound-person");
    const input = within(person).getByRole("combobox");
    await userEvent.click(input);
    const listbox = () => document.getElementById(input.getAttribute("aria-controls") ?? "")!;
    await waitFor(() => expect(within(listbox()).getAllByTestId(/^person-filter-option-/)[0]).toBeVisible(), { timeout: 5000 });

    const group = person.querySelector("[data-filter-group]")!;
    await waitFor(() => {
      const list = listbox().getBoundingClientRect();
      const whole = group.getBoundingClientRect();
      expect(Math.abs(list.width - whole.width)).toBeLessThan(3);
      expect(Math.abs(list.left - whole.left)).toBeLessThan(3);
    });
  },
};

// THE DATE OPENS A DRAWER OF ITS OWN over the filter sheet (the-phones-restock-filters-say-what-is-set), from edge to edge
// at the screen's foot; a pick closes it and leaves the sheet open, and the date's chip is under the search.
export const TheDateOpensItsOwnDrawer: Story = {
  name: "Phone — the date in a drawer of its own",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const sheet = await openTheSheet(canvas);
    await userEvent.click(within(sheet).getByTestId("restock-inbound-date"));
    const drawer = await screen.findByTestId("restock-inbound-date-panel");
    await waitFor(() => expect(drawer).toBeVisible());
    await expect(sheet.contains(drawer)).toBe(false);
    await waitFor(() => {
      const at = drawer.getBoundingClientRect();
      expect(at.width).toBeGreaterThanOrEqual(window.innerWidth - 1);
      expect(Math.abs(at.bottom - window.innerHeight)).toBeLessThanOrEqual(1);
    });

    await userEvent.click(within(drawer).getByTestId("restock-inbound-date-clear"));
    await waitFor(() => expect(screen.queryByTestId("restock-inbound-date-panel")).toBeNull());
    await expect(screen.getByTestId("restock-inbound-filter-sheet")).toBeVisible();
    await waitFor(() => expect(canvas.getByTestId("restock-inbound-filter-applied-date")).toHaveTextContent("All dates"));
  },
};

// THE STATUS TABS ARE PILLS ON A PHONE (the-phones-restock-list-is-compact) — each with its icon, on as many rows as they
// need, never scrolled sideways; one narrows the list as its tab does.
export const TheStatusesArePills: Story = {
  name: "Phone — the statuses as pills",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const pills = ["all", "ongoing", "arrived", "accepted", "lost", "cancelled"].map((tab) => canvas.getByTestId(`restock-tab-${tab}`));
    for (const pill of pills) {
      await expect(pill.querySelector("svg")).not.toBeNull();
      await expect(pill.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    }
    await expect(pills[5]!.getBoundingClientRect().top).toBeGreaterThan(pills[0]!.getBoundingClientRect().bottom);

    await userEvent.click(pills[2]!);
    await waitFor(() => expect(canvas.queryByTestId("restock-row-501")).toBeNull(), { timeout: 4000 });
    await expect(canvas.getByTestId("restock-row-502")).toBeVisible();
    await expect(canvas.getByTestId("restock-tab-arrived")).toHaveAttribute("aria-selected", "true");
  },
};

// …BUT NOT WHERE THE DATES ARE NOT THE WHOLE STORY — a search beside them: the usual "no match, clear the filters".
const AtANarrowWindowAndASearch = routedPage(
  [{ path: "/inventories/restock", element: <RestockWarehousePage /> }],
  "/inventories/restock?range=2020-01-01..2020-01-02&q=beras",
);

export const ASearchBesideKeepsTheUsualHint: Story = {
  name: "Too narrow dates · a search keeps the usual hint",
  render: () => <AtANarrowWindowAndASearch />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByTestId("restock-inbound-empty", {}, { timeout: 4000 });

    await expect(empty).toHaveTextContent("No restocks match.");
    await expect(within(empty).queryByTestId("restock-inbound-widen-dates")).toBeNull();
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
      search: "restock-inbound-search",
      strip: "restock-inbound-filter",
      word: "toko",
      reads: [[restockClient, "restockRequestList"], [customShipmentClient, "customShipmentList"]],
    });
  },
};

const AtAllDates = routedPage(
  [{ path: "/inventories/restock", element: <><RestockWarehousePage /><LocationProbe /></> }],
  "/inventories/restock?range=all",
);

// THE SEARCH MARKS WHAT IT FOUND (a-search-marks-what-it-found) — in the resi and the order id, in the product's name; the
// restock's own number only when it is the whole term, as the server matches it.
export const TheSearchMarksWhatItFound: Story = {
  name: "The search marks what it found",
  render: () => <AtAllDates />,
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    const search = "restock-inbound-search";

    await searchMarks(canvasElement, { search, term: "jne0123", row: "restock-row-501", marks: ["JNE0123"] });
    await searchMarks(canvasElement, { search, term: "501", row: "restock-row-501", marks: ["#501"] });
    await searchMarks(canvasElement, { search, term: "arabika", row: "restock-row-501", marks: ["Arabika"] });
  },
};

// …AND ON A PHONE, where the card counts its products and names none: the one the search found is said on a line of its own.
export const APhoneNamesTheProductItFound: Story = {
  name: "The search marks what it found (phone)",
  globals: { viewport: { value: "mobile2" } },
  render: () => <AtAllDates />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("restock-found-product-501")).toBeNull();

    await searchMarks(canvasElement, { search: "restock-inbound-search", term: "arabika", row: "restock-row-501", marks: ["Arabika"] });
    const found = canvas.getByTestId("restock-found-product-501");
    await expect(found).toHaveTextContent("Kopi Arabika 250g");
    await expect(marksIn(found)).toEqual(["Arabika"]);
  },
};
