import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, userEvent, waitFor, within } from "storybook/test";

import { LocationProbe, besideTheOpenSidebar, routedPage } from "../../../../.storybook/pageStory";
import { userClient } from "../../../api/clients";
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

// THE SEARCH FILLS, RESET ENDS THE STRIP (owner: *"reset diperlihatkan dari awal, agar filter penuh di layar besar,
// searchnya memenuhi"*, a-list-search-fills-the-strip-and-reset-ends-it) — 1440 beside the open sidebar, the stories'
// screen (owner: *"default sebelumnya 1440 tidak bisa diganti"*): the search runs up to Dari; the date and Reset wrap to
// a second row, as the date did before (owner: *"abaikan saja"*), Reset right after the date, there from the start and off
// until a filter narrows the list; setting one moves nothing.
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

// EVERY FILTER CARRIES ITS ICON (owner: *"filter kasih icon agar bisa dikenali"*, a-restock-filter-carries-its-icon) —
// the team a group of people (*"icon select tim gambarnya group"*, was a building), the tags a tag, the person a person,
// the date its calendar, the search its magnifier; the team's field reads *Every team* (*"Dari semua tim -> Semua tim"*).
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

// THE DATES ARE TOO NARROW (owner: *"kalau filter tanggalnya terlalu rendah dan di statistik ada nilainya, kasih
// keterangan coba perlebar range tanggalnya dan trigger buka tanggalnya kalau bisa"*, the-empty-list-says-to-widen-the-dates)
// — a window two days long in 2020: no rows, while the cards count 3 on their way. The empty list says the window hides
// them, and Widen Dates opens the date panel; every date brings 501 back.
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
