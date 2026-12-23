import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { expect, waitFor, within } from "storybook/test";

import { LocationProbe, routedPage } from "../../../../.storybook/pageStory";
import { productDiscoverCalls } from "../../../../.storybook/productListScenario";
import { liveProducts } from "../../../../.storybook/productStub";
import { fillIn } from "../../../components/inputs/fillInStory";
import { userEvent } from "../../../lib/userEventStory";
import { DiscoverProductsPage } from "../index";
import { DISCOVER_PRODUCTS_META, GULA, KOPI, TEH, cards, loaded } from "./kit";

// DISCOVER PRODUCTS — over the grid: the search by SKU and name, the sort, both held in the URL, and a search that
// finds nothing. The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Products/Discover Product/List/Search",
  ...DISCOVER_PRODUCTS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const SearchesProductCodeAndName: Story = {
  name: "Product code and name",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const search = canvas.getByTestId("discover-search");

    // Each word in one input event (`fillIn`, #482): where the search lands is the point, not the keys.
    await fillIn(search, "gula");
    await waitFor(() => expect(canvas.queryByTestId(`discover-card-${KOPI.productCode}`)).toBeNull());
    await expect(canvas.getByTestId(`discover-card-${GULA.productCode}`)).toBeVisible();

    await fillIn(search, TEH.productCode);
    await waitFor(() => expect(canvas.queryByTestId(`discover-card-${GULA.productCode}`)).toBeNull());
    await expect(canvas.getByTestId(`discover-card-${TEH.productCode}`)).toBeVisible();
  },
};

/** THE ORDER IS A SELECT over the grid — the newest first, or by name, A to Z. */
export const SortsByName: Story = {
  name: "Sort by name",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("discover-sort"));
    const byName = await canvas.findByRole("option", { name: "Name A–Z" });
    await waitFor(() => expect(byName).toBeVisible());
    await userEvent.click(byName);

    const first = [...liveProducts()].sort((a, b) => a.name.localeCompare(b.name))[0]!;
    await waitFor(() => expect(cards(canvas)[0]).toHaveAttribute("data-testid", `discover-card-${first.productCode}`));
  },
};

// THE FILTERS LIVE IN THE URL (a-lists-filters-live-in-the-url) — opened at a URL, the browse is narrowed by it (the
// search and the owner team); a new search is written back.
const AtFilteredUrl = routedPage(
  [{ path: "/products/discover", element: <><DiscoverProductsPage /><LocationProbe /></> }],
  `/products/discover?q=gula&team=${GULA.teamId}`,
);

export const FiltersLiveInTheUrl: Story = {
  name: "In the URL",
  parameters: { dataRouter: true },
  render: () => <AtFilteredUrl />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId(`discover-card-${GULA.productCode}`, {}, { timeout: 4000 });
    const search = canvas.getByTestId("discover-search");
    const location = canvas.getByTestId("location-search");

    await expect(search).toHaveValue("gula");
    await expect(canvas.queryByTestId(`discover-card-${KOPI.productCode}`)).toBeNull();

    await userEvent.clear(search);
    await userEvent.type(search, "kopi", { delay: 40 });
    // The address takes the word once typing pauses (the box holds it until then — DiscoverSearch, #483).
    await waitFor(() => expect(location).toHaveTextContent("q=kopi"), { timeout: 4000 });
    // Kopi is the warehouse's, not team 13's — the team in the URL still narrows, so nothing matches.
    await canvas.findByTestId("discover-none-match", {}, { timeout: 4000 });
  },
};

// AN EMPTY BROWSE SAYS WHY, and offers to clear what narrowed it (an-empty-list-shows-a-hint).
export const NothingMatches: Story = {
  name: "Nothing matches",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // In one input event (`fillIn`, #482), as the searches above — and its answer waited for with a check that costs
    // nothing while it fails: a `findBy…` dumps the whole grid on every miss, and on a busy run that held back the read
    // and redraw it waited for (SellerOrderList's *An Empty Search*, the same).
    await fillIn(canvas.getByTestId("discover-search"), "zzz");

    await waitFor(() => expect(canvas.queryByTestId("discover-none-match")).not.toBeNull());
    const hint = canvas.getByTestId("discover-none-match");
    await expect(cards(canvas)).toHaveLength(0);

    await userEvent.click(within(hint).getByRole("button"));
    await canvas.findByTestId(`discover-card-${KOPI.productCode}`, {}, { timeout: 4000 });
    // …and the box emptied with it: the box holds its own typed word (#483), and a word the page sets is shown in it.
    await expect(canvas.getByTestId("discover-search")).toHaveValue("");
  },
};

// HAPUS FILTER RIGHT AFTER A SETTLED WORD CLEARS AT ONCE (#487). The box hands the page a word only while that word is
// still what the box holds (DiscoverSearch's `settled !== typed`): Hapus Filter empties the page's word, and the box's
// last settled word stays the old one for one more pause. Handed back, that old word would be written to the address
// again and read again, and only 250 ms later would both clear.
//
// The address is logged per NAVIGATION, not per change on the screen: the old word handed back is written in the same
// gathered write as the clear (lib/urlState.ts), so the address the router commits is `?q=zzz` again — the very text it
// already showed, a navigation that changes nothing a person could see until the late clear.
const navigations: string[] = [];

function NavigationLog() {
  const { key, search } = useLocation();
  useEffect(() => {
    navigations.push(search);
  }, [key, search]);
  return null;
}

const AtDiscoverLogged = routedPage(
  [
    {
      path: "/products/discover",
      element: (
        <>
          <DiscoverProductsPage />
          <LocationProbe hidden />
          <NavigationLog />
        </>
      ),
    },
  ],
  "/products/discover",
);

export const ClearRightAfterASettledWord: Story = {
  name: "Hapus Filter right after a settled word",
  parameters: { dataRouter: true },
  render: () => <AtDiscoverLogged />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const search = canvas.getByTestId("discover-search");
    const location = canvas.getByTestId("location-search");

    await fillIn(search, "zzz");
    // Settled: the address holds the word (and the log has its write), and the grid has answered it.
    await waitFor(() => expect(location).toHaveTextContent("q=zzz"), { timeout: 4000 });
    await waitFor(() => expect(navigations.at(-1)).toBe("?q=zzz"), { timeout: 4000 });
    await waitFor(() => expect(canvas.queryByTestId("discover-none-match")).not.toBeNull(), { timeout: 4000 });
    const hint = canvas.getByTestId("discover-none-match");
    const written = navigations.length;
    const asked = productDiscoverCalls.length;

    await userEvent.click(within(hint).getByRole("button"));
    await waitFor(() => expect(search).toHaveValue(""));
    await waitFor(() => expect(location).not.toHaveTextContent("q="), { timeout: 4000 });
    const kopi = `discover-card-${KOPI.productCode}`;
    await waitFor(() => expect(canvas.queryByTestId(kopi)).not.toBeNull(), { timeout: 4000 });
    // Past one more pause: where the old word, handed back, would have gone back to the page and out again.
    await new Promise((resolve) => setTimeout(resolve, 500));

    await expect(search).toHaveValue("");
    // The address written once, cleared — never the old word again.
    await expect(navigations.slice(written)).toEqual([""]);
    await expect(location).not.toHaveTextContent("q=");
    // One read — the cleared search's; the old word was not asked again.
    await expect(productDiscoverCalls.slice(asked).map((call) => call.q)).toEqual([""]);
  },
};
