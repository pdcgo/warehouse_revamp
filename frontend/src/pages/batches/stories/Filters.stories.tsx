import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { batchListScenario } from "../../../../.storybook/batchStub";
import { besideTheOpenSidebar } from "../../../../.storybook/pageStory";
import { layerHears } from "../../../components/chrome/layerStory";
import { aWordIsOneRead } from "../../../components/chrome/settledSearchStory";
import { inventoryClient } from "../../../api/clients";
import { searchTeamCode } from "../../../components/teams/teamSearchStory";
import { userEvent } from "../../../lib/userEventStory";
import { BATCHES_META, loaded } from "./kit";

// BATCH LIST — the filter strip: the search filling it and Reset at its end, the search, expiring soon, whose goods, and
// what an empty match says.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Batches/List/Filters",
  ...BATCHES_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE SEARCH FILLS, RESET ENDS THE STRIP (a-list-search-fills-the-strip-and-reset-ends-it) — 1440 beside the open sidebar: the search runs up to Semua tim, and
// Reset sits alone at the strip's right end, there from the start and off until a filter narrows the list.
export const SearchFillsResetEnds: Story = {
  name: "Search fills · Reset at the right",
  globals: { viewport: { value: "desktop1440" } },
  decorators: [besideTheOpenSidebar],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(1440);

    const strip = canvas.getByTestId("batches-filter").getBoundingClientRect();
    const reset = canvas.getByTestId("batches-filter-clear");
    await expect(reset).toBeDisabled();
    await expect(reset).toHaveTextContent(/^Reset$/);
    await expect(Math.abs(strip.right - reset.getBoundingClientRect().right)).toBeLessThan(2);
    // One row: Reset on the search's line.
    const search = canvas.getByTestId("batches-search").getBoundingClientRect();
    await expect(Math.abs(reset.getBoundingClientRect().top - search.top)).toBeLessThan(8);
    // The search fills the strip up to its pending mark (../pending.ts), which sits before the first filter.
    const mark = canvas.getAllByTestId("not-implemented-search").at(-1)!.getBoundingClientRect();
    await expect(mark.left - search.right).toBeLessThan(24);
    await expect(canvas.getByTestId("batches-team-filter").getBoundingClientRect().left - mark.right).toBeLessThan(24);

    const before = reset.getBoundingClientRect().left;
    await userEvent.type(canvas.getByTestId("batches-search"), "teh", { delay: 30 });
    await waitFor(() => expect(reset).toBeEnabled());
    await expect(reset.getBoundingClientRect().left).toBe(before);
    await userEvent.click(reset);
    await waitFor(() => expect(reset).toBeDisabled());
    await expect(canvas.getByTestId("batches-search")).toHaveValue("");
  },
};

// THE SEARCH — a batch's number, a restock's, a resi, a SKU or a name; the figures follow the narrowed list.
export const Search: Story = {
  name: "Search",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.type(canvas.getByTestId("batches-search"), "teh", { delay: 30 });
    await waitFor(() => expect(canvas.queryByTestId("batches-row-5031")).toBeNull());
    await expect(canvas.getByTestId("batches-row-5032")).toBeInTheDocument();
    await expect(canvas.getByTestId("batches-row-5071")).toBeInTheDocument();
    await waitFor(() => expect(canvas.getByTestId("batches-stat-count")).toHaveTextContent("2"));
  },
};

// EXPIRING WITHIN 30 DAYS — the plain list's pick, its hourglass before its words, cleared from its own ×.
export const ExpiringSoon: Story = {
  name: "Expiring soon",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("batches-expiry-trigger").querySelector("svg.lucide-hourglass")).not.toBeNull();
    await userEvent.click(canvas.getByTestId("batches-expiry-trigger"));
    const option = await canvas.findByTestId("batches-expiry-option-1");
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() => expect(canvas.queryByTestId("batches-row-5032")).toBeNull());
    await expect(canvas.getByTestId("batches-row-5031")).toBeInTheDocument();
    await expect(canvas.getByTestId("batches-row-3982")).toBeInTheDocument();

    await userEvent.click(canvas.getByTestId("batches-expiry-clear"));
    await expect(await canvas.findByTestId("batches-row-5032")).toBeInTheDocument();
  },
};

// WHOSE GOODS (the-batch-list-filters-by-team) — a search select over the selling teams, the pick its name alone. The
// server narrows the list to that team's batches: picked Toko Melati, only its Beras (5031) is left — the count and the
// card strip with it, the ask carrying the team — and Hapus Filter brings every team's back. No ⚠.
export const TeamFilter: Story = {
  name: "Team filter",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const field = canvas.getByTestId("batches-team-filter");

    await expect(within(field).queryByTestId("not-implemented-teamFilter")).toBeNull();

    // The code in one go, then the list narrowed to Toko Melati (searchTeamCode: typed key by key, the box can drop a
    // key on a loaded PC and match nothing). TeamSelect portals, so its option is on the screen.
    await searchTeamCode(within(field).getByRole("combobox"), "SL-01");
    const option = screen.getByTestId("team-select-option-SL-01");
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() => expect(within(field).getByRole("combobox")).toHaveValue("Toko Melati"));
    await expect(within(field).queryByText("Selling")).toBeNull();

    // Narrowed: Toko Melati's batch alone, the count and the expiring card with it, the ask carrying the team.
    await waitFor(() => expect(canvas.queryByTestId("batches-row-9101")).toBeNull());
    await expect(canvas.getByTestId("batches-row-5031")).toBeInTheDocument();
    await expect(canvas.queryByTestId("batches-row-5032")).toBeNull();
    await expect(canvas.getByTestId("batches-stat-count")).toHaveTextContent("1");
    await expect(canvas.getByTestId("batches-stat-expiring")).toHaveTextContent("1");
    await expect(batchListScenario.ownerTeamIds.at(-1)).toBe(12n);

    await userEvent.click(canvas.getByTestId("batches-filter-clear"));
    await waitFor(() => expect(within(field).getByRole("combobox")).toHaveValue(""));
    await expect(await canvas.findByTestId("batches-row-9101")).toBeInTheDocument();
    await expect(canvas.getByTestId("batches-stat-count")).toHaveTextContent("6");
    await expect(batchListScenario.ownerTeamIds.at(-1)).toBe(0n);
  },
};

// AN EMPTY LIST SAYS WHAT NEXT (an-empty-list-shows-a-hint) — no match: clear the filters.
export const NothingMatches: Story = {
  name: "Nothing matches",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.type(canvas.getByTestId("batches-search"), "zzz", { delay: 30 });
    const empty = await canvas.findByTestId("batches-empty", {}, { timeout: 4000 });
    await userEvent.click(within(empty).getByRole("button", { name: "Clear Filters" }));
    await expect(await canvas.findByTestId("batches-row-5031")).toBeInTheDocument();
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
      search: "batches-search",
      strip: "batches-filter",
      word: "retu",
      reads: [[inventoryClient, "batchList"]],
    });
  },
};

/**
 * ON A PHONE THE DATES OPEN IN A DRAWER (a-phones-date-filter-is-a-drawer) — from the filter sheet, over it, at the screen's
 * foot and its width; a quick window picked closes it.
 */
export const OnAPhoneTheDatesAreADrawer: Story = {
  name: "Phone · the dates are a drawer",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("batches-filter-open"));
    const trigger = await screen.findByTestId("batches-date-range");
    await layerHears(trigger);
    await userEvent.click(trigger);
    const panel = await screen.findByTestId("batches-date-range-panel");
    await waitFor(() => expect(panel).toBeVisible());
    await expect(panel).toHaveAttribute("role", "dialog");
    await waitFor(() => expect(Math.round(panel.getBoundingClientRect().bottom)).toBe(window.innerHeight));
    await expect(Math.round(panel.getBoundingClientRect().width)).toBe(window.innerWidth);

    await userEvent.click(screen.getByTestId("batches-date-range-quick-7"));
    await waitFor(() => expect(screen.queryByTestId("batches-date-range-panel")).toBeNull());
    await expect(screen.getByTestId("batches-date-range")).toHaveTextContent("Last 7 days");
  },
};
