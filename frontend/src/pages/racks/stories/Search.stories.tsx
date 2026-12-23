import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { LocationProbe, routedPage } from "../../../../.storybook/pageStory";
import { userEvent } from "../../../lib/userEventStory";
import { RacksPage } from "../index";
import { aWordIsOneRead } from "../../../components/chrome/settledSearchStory";
import { rackClient } from "../../../api/clients";
import { RACKS_META, typeInto } from "./kit";

// RACKS — the search — narrowing the list, kept in the URL, nothing matching.
// Grouped by the part of the screen (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Racks/List/Search",
  ...RACKS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE SEARCH LIVES IN THE URL (a-lists-filters-live-in-the-url) — opened at a URL, the list is narrowed by it; a new
// search is written back.
const AtFilteredUrl = routedPage(
  [{ path: "/inventories/racks", element: <><RacksPage /><LocationProbe /></> }],
  "/inventories/racks?q=b-02",
);

// Search by code or name.
export const Search: Story = {
  name: "Search",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("rack-row-A-01-1");

    await typeInto(canvas.getByTestId("rack-search"), "b-02");

    await waitFor(() => expect(canvas.queryByTestId("rack-row-A-01-1")).toBeNull());
    await expect(canvas.getByTestId("rack-row-B-02-1")).toBeInTheDocument();
  },
};

export const FiltersLiveInTheUrl: Story = {
  name: "In the URL",
  render: () => <AtFilteredUrl />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const search = await canvas.findByTestId("rack-search", {}, { timeout: 4000 });
    const location = canvas.getByTestId("location-search");

    await expect(search).toHaveValue("b-02");
    await expect(await canvas.findByTestId("rack-row-B-02-1")).toBeInTheDocument();
    await expect(canvas.queryByTestId("rack-row-A-01-1")).toBeNull();

    await typeInto(search, "a-01");
    await waitFor(() => expect(location).toHaveTextContent("?q=a-01"));
  },
};

// AN EMPTY LIST SAYS WHAT NEXT (an-empty-list-shows-a-hint) — a search with no match offers to clear it.
export const NothingMatches: Story = {
  name: "Nothing matches",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("rack-row-A-01-1");

    await typeInto(canvas.getByTestId("rack-search"), "zzz");
    const empty = await canvas.findByTestId("racks-empty", {}, { timeout: 4000 });
    await expect(empty).toHaveTextContent("No racks found");
    await userEvent.click(within(empty).getByRole("button", { name: "Clear Filters" }));
    await expect(await canvas.findByTestId("rack-row-A-01-1")).toBeInTheDocument();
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
      search: "rack-search",
      strip: "racks-filter",
      word: "aisl",
      reads: [[rackClient, "rackList"], [rackClient, "rackStat"]],
    });
  },
};
