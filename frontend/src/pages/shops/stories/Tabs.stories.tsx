import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { type HeldRpc, callsOf, holdRpc } from "../../../../.storybook/holdRpc";
import { LocationProbe, routedPage } from "../../../../.storybook/pageStory";
import { closeShopForStory, shopService } from "../../../../.storybook/shopStub";
import { shopClient } from "../../../api/clients";
import { userEvent } from "../../../lib/userEventStory";
import { ShopsPage } from "../index";
import { MELATI, SHOPS_META, loaded } from "./kit";

// SHOPS — THE STATUS TABS (open-and-closed-shops-are-tabs): Open (the default) · Closed · All between the header and the
// filters, each with how many shops it holds under the search and the filters — ShopList's own `status_counts`, read
// beside the rows. The tab is not a filter: it is not counted, and Clear keeps it. A phone has them above the search.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.
//
// Toko Melati (12): Melati Official 21 (Shopee, primary Ani) · Melati Store 22 (Tokopedia, no primary) — CLOSED in every
// story here · Melati Grosir 23 (Lazada, Eko) · Melati TikTok 25 (TikTok, no primary). So: Open 3 · Closed 1 · All 4.

// The narrowest phone the app is held to (nothing-runs-past-a-phones-edge).
const PHONE_VIEWPORTS = {
  phone320: { name: "Phone 320", styles: { width: "320px", height: "640px" }, type: "mobile" },
};

const meta = {
  title: "Pages/Selling/Shops/List/Tabs",
  ...SHOPS_META,
  parameters: { ...SHOPS_META.parameters, viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: () => {
    SHOPS_META.beforeEach();
    closeShopForStory(22n, 3);
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const at = (url: string) => routedPage([{ path: "/shops", element: <><ShopsPage /><LocationProbe /></> }], url);
const AtShops = at("/shops");
const AtNoPrimary = at("/shops?nocs=1");
const AtClosedSearched = at("/shops?status=closed&q=store");

type Canvas = ReturnType<typeof within>;

/** The three counts, read together — they arrive in one answer. */
async function counts(canvas: Canvas, open: number, closed: number, all: number) {
  await waitFor(() => {
    expect(canvas.getByTestId("shops-tab-count-open")).toHaveTextContent(new RegExp(`^${open}$`));
    expect(canvas.getByTestId("shops-tab-count-closed")).toHaveTextContent(new RegExp(`^${closed}$`));
    expect(canvas.getByTestId("shops-tab-count-all")).toHaveTextContent(new RegExp(`^${all}$`));
  }, { timeout: 5000 });
}

async function picked(canvas: Canvas, status: "open" | "closed" | "all") {
  await waitFor(() => expect(canvas.getByTestId(`shops-tab-${status}`)).toHaveAttribute("aria-selected", "true"));
}

/** THE THREE TABS, EACH WITH ITS COUNT — Open picked by default, above the filter strip; the dropdown is gone. Open is
 * no filter: nothing in the URL, the strip not filtering. */
export const TheThreeTabsCarryTheirCounts: Story = {
  name: "Three tabs, counted",
  render: () => <AtShops />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("shops-tab-open")).toHaveTextContent(/^Open/);
    await expect(canvas.getByTestId("shops-tab-closed")).toHaveTextContent(/^Closed/);
    await expect(canvas.getByTestId("shops-tab-all")).toHaveTextContent(/^All/);
    await counts(canvas, 3, 1, 4);
    await picked(canvas, "open");
    await expect(canvas.queryByTestId("shop-row-MEL-TOK")).toBeNull();

    // Between the header and the filters.
    const tabs = canvas.getByRole("tablist").getBoundingClientRect();
    await expect(tabs.bottom).toBeLessThanOrEqual(canvas.getByTestId("shops-filter").getBoundingClientRect().top + 1);
    await expect(tabs.top).toBeGreaterThanOrEqual(canvas.getByRole("heading", { name: "Shops" }).getBoundingClientRect().bottom - 1);

    // The dropdown it replaces is gone.
    await expect(canvas.queryByTestId("shops-status-filter")).toBeNull();
    await expect(canvas.queryByTestId("shops-status-select")).toBeNull();
    await expect(canvas.getByTestId("location-search")).toHaveTextContent(/^$/);
    await expect(canvas.getByTestId("shops-filter")).not.toHaveAttribute("data-filtering");

    // The All tab lists all four, its count unchanged — the counts never follow the tab.
    await userEvent.click(canvas.getByTestId("shops-tab-all"));
    await canvas.findByTestId("shop-row-MEL-TOK");
    await picked(canvas, "all");
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent(/^\?status=all$/));
    await counts(canvas, 3, 1, 4);
    // Still no filter: Clear is not offered.
    await expect(canvas.queryByTestId("shops-filter-clear")).toBeNull();
  },
};

/** A TAB CHANGE KEEPS THE FILTERS — with *No primary CS* ticked, Closed lists the closed shop with none; the tick stays in
 * the URL and on its trigger, and the counts (one open, one closed) stand whichever tab is picked. */
export const ATabChangeKeepsTheFilters: Story = {
  name: "Tab change keeps filters",
  render: () => <AtNoPrimary />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("shop-row-MEL-TIK", {}, { timeout: 4000 });
    await counts(canvas, 1, 1, 2);
    await expect(canvas.queryByTestId("shop-row-MEL-SHP")).toBeNull();

    await userEvent.click(canvas.getByTestId("shops-tab-closed"));
    await canvas.findByTestId("shop-row-MEL-TOK");
    await waitFor(() => expect(canvas.queryByTestId("shop-row-MEL-TIK")).toBeNull());
    await picked(canvas, "closed");
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("status=closed"));
    await expect(canvas.getByTestId("location-search")).toHaveTextContent("nocs=1");
    await expect(canvas.getByTestId("shops-options-count")).toHaveTextContent("1");
    await counts(canvas, 1, 1, 2);
  },
};

/** CLEAR KEEPS THE TAB — on Closed with a search, Clear empties the search and stays on Closed; the counts widen back. */
export const ClearKeepsTheTab: Story = {
  name: "Clear keeps the tab",
  render: () => <AtClosedSearched />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("shop-row-MEL-TOK", {}, { timeout: 4000 });
    await expect(canvas.getByTestId("shop-search")).toHaveValue("store");
    await picked(canvas, "closed");
    await counts(canvas, 0, 1, 1);

    await userEvent.click(canvas.getByTestId("shops-filter-clear"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent(/^\?status=closed$/));
    await expect(canvas.getByTestId("shop-search")).toHaveValue("");
    await picked(canvas, "closed");
    await counts(canvas, 3, 1, 4);
    await expect(canvas.getByTestId("shop-row-MEL-TOK")).toBeVisible();
    await expect(canvas.queryByTestId("shop-row-MEL-SHP")).toBeNull();
  },
};

/** THE COUNTS FOLLOW A FILTER — Lazada leaves one open shop and no closed one. */
export const TheCountsFollowAFilter: Story = {
  name: "Counts follow a filter",
  render: () => <AtShops />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await counts(canvas, 3, 1, 4);

    await userEvent.click(canvas.getByTestId("shops-marketplace-select"));
    const lazada = await within(canvas.getByTestId("shops-marketplace-filter")).findByRole("option", { name: "Lazada" });
    await waitFor(() => expect(lazada).toBeVisible());
    await userEvent.click(lazada);

    await waitFor(() => expect(canvas.queryByTestId("shop-row-MEL-SHP")).toBeNull());
    await counts(canvas, 1, 0, 1);
    await picked(canvas, "open");

    // And the search narrows them too.
    await userEvent.click(canvas.getByTestId("shop-search"));
    await userEvent.paste("tiktok");
    await counts(canvas, 0, 0, 0);
  },
};

// The page's ShopList answers held back until the story lets them go (holdRpc).
let held: HeldRpc | undefined;

/** THE NUMBER LANDS WITH THE ROWS — while the list loads, each tab is its label alone; the counts come with the rows. */
export const TheLabelsStandAloneWhileLoading: Story = {
  name: "Labels alone while loading",
  render: () => <AtShops />,
  beforeEach: () => {
    held = holdRpc(shopClient, "shopList");

    return () => held?.restore();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("shops-loading", {}, { timeout: 4000 });

    await expect(canvas.getByTestId("shops-tab-open")).toHaveTextContent(/^Open$/);
    await expect(canvas.getByTestId("shops-tab-closed")).toHaveTextContent(/^Closed$/);
    await expect(canvas.getByTestId("shops-tab-all")).toHaveTextContent(/^All$/);
    await expect(canvas.queryAllByTestId(/^shops-tab-count-/)).toHaveLength(0);

    held?.release();
    await loaded(canvasElement);
    await counts(canvas, 3, 1, 4);
  },
};

/** THE COUNTS RIDE ON THE LIST'S OWN READ — one ShopList asks them, the very one that brings the page; the CS filter's
 * read of every shop does not. No second call for the tabs. */
export const TheCountsRideOnTheListsOwnRead: Story = {
  name: "Counts on the list's read",
  render: () => <AtShops />,
  beforeEach: () => {
    const spy = spyOn(shopClient, "shopList");

    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await counts(canvas, 3, 1, 4);

    type Req = { withStatusCounts?: boolean; page?: { page?: number; limit?: number } };
    const calls = callsOf(shopClient.shopList).map(([req]) => req as Req);
    const asking = calls.filter((req) => req.withStatusCounts === true);
    await expect(asking).toHaveLength(1);
    await expect(asking[0]!.page).toEqual({ page: 1, limit: 20 });
    // The other reads never ask — an unset field is absent from the request.
    for (const req of calls.filter((r) => r.withStatusCounts !== true)) {
      await expect(req.withStatusCounts).toBeUndefined();
    }
  },
};

/** No closed shop — the Closed tab counts 0 and its list says so, rather than offering to add one. */
export const TheClosedTabSaysWhenNoneIsClosed: Story = {
  name: "None closed, its tab empty",
  render: () => <AtShops />,
  beforeEach: () => {
    shopService.shopReopen({ teamId: MELATI, shopId: 22n });
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await counts(canvas, 4, 0, 4);

    await userEvent.click(canvas.getByTestId("shops-tab-closed"));
    const hint = await canvas.findByTestId("shops-none-closed");
    await expect(hint).toHaveTextContent("No closed shops");
    await expect(canvas.queryByTestId("shops-empty-create")).toBeNull();
    await counts(canvas, 4, 0, 4);
  },
};

/** A PHONE (320px, the narrowest) — the tabs above the search row, never in the Filter sheet; one row, no tab squashed,
 * never past the screen's edge (it scrolls sideways when it must). */
export const OnAPhoneTheTabsSitAboveTheSearch: Story = {
  name: "Tabs on a phone 320",
  render: () => <AtShops />,
  globals: { viewport: { value: "phone320" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await counts(canvas, 3, 1, 4);

    const list = canvas.getByRole("tablist");
    await expect(list.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      canvas.getByTestId("shop-search").getBoundingClientRect().top + 1,
    );
    await expect(getComputedStyle(list).overflowX).toBe("auto");
    await expect(list.getBoundingClientRect().right).toBeLessThanOrEqual(document.documentElement.clientWidth + 0.5);

    const triggers = (["open", "closed", "all"] as const).map((s) => canvas.getByTestId(`shops-tab-${s}`));
    const top = triggers[0]!.getBoundingClientRect().top;
    for (let i = 0; i < triggers.length; i++) {
      const box = triggers[i]!.getBoundingClientRect();
      // Whole — not squashed — and on the one row.
      await expect(triggers[i]!.scrollWidth).toBeLessThanOrEqual(triggers[i]!.clientWidth);
      await expect(Math.abs(box.top - top)).toBeLessThan(1);
      if (i > 0) await expect(box.left).toBeGreaterThanOrEqual(triggers[i - 1]!.getBoundingClientRect().right - 0.5);
    }

    // The sheet holds the filters, not the tabs.
    await userEvent.click(canvas.getByTestId("shops-filter-open"));
    const sheet = await screen.findByTestId("shops-filter-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    await expect(within(sheet).queryByTestId("shops-tab-open")).toBeNull();
    await expect(within(sheet).getByTestId("shops-marketplace-filter")).toBeVisible();
  },
};
