import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { pickTeam } from "../../../../.storybook/pageStory";
import { layerHears } from "../../../components/chrome/layerStory";
import { marksIn } from "../../../components/chrome/searchMarkStory";
import { fillIn } from "../../../components/inputs/fillInStory";
import { userEvent } from "../../../lib/userEventStory";
import { SELLING_BATCHES_META, loaded } from "./kit";

// THE FILTER STRIP — the search, the warehouse and the dates on it, the expiry behind Filter; on a phone all but the search
// in a sheet.

const meta = {
  title: "Pages/Selling/Products/Batches/List/Filters",
  ...SELLING_BATCHES_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** WHICH WAREHOUSE — the one filter the list's read answers: the rows, the count and the value are that warehouse's, and the pick is in the address. */
export const AWarehouseNarrowsTheList: Story = {
  name: "A warehouse narrows the list",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await pickTeam(canvas.getByTestId("selling-batches-warehouse-filter"), "WH-02");

    await waitFor(() => expect(canvas.getByTestId("selling-batches-stat-count")).toHaveTextContent("30"));
    await expect(canvas.getByTestId("selling-batches-stat-value")).toHaveTextContent("Rp 17.039.920");
    await waitFor(() => expect(canvas.queryByTestId("selling-batches-row-7003")).toBeNull());
    await expect(canvas.getByTestId("selling-batches-warehouse-7002")).toHaveTextContent("Gudang Cabang");
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("warehouse=14"));
  },
};

/**
 * WHAT IT CANNOT DO YET — the search, the expiry and the dates are the warehouse list's, held in the address and MARKED
 * (./pending.ts): typed or picked, they narrow nothing. The strip at the top names all four, the expiring count with them —
 * its card shows 0 standing in, the ⚠ on the card.
 */
export const TheHeldFiltersAreMarked: Story = {
  name: "Search, dates and expiry are marked",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("not-implemented-summary")).toBeVisible();
    await expect(canvas.getByTestId("not-implemented-search")).toHaveTextContent("1");
    await expect(canvas.getByTestId("not-implemented-dateRange")).toHaveTextContent("2");
    // The expiry (3) is marked inside the Filter panel, on its group.
    // The warehouse list's third card, a 0 standing in — marked on the card itself.
    const expiring = canvas.getByTestId("selling-batches-stat-expiring-card");
    await expect(canvas.getByTestId("selling-batches-stat-expiring")).toHaveTextContent("0");
    await expect(within(expiring).getByTestId("not-implemented-expiringCount")).toHaveTextContent("4");

    // The word in one input event (`fillIn`, #482): every typed key drew the page again, near the 15 s on a busy run.
    await fillIn(canvas.getByTestId("selling-batches-search"), "Kacang");
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("q=Kacang"));
    // Held and marked — the list is the same 82.
    await expect(canvas.getByTestId("selling-batches-stat-count")).toHaveTextContent("82");
    await expect(canvas.getByTestId("selling-batches-row-7003")).toBeVisible();
    // Nothing was found, so nothing is marked as found (a-search-marks-what-it-found).
    await fillIn(canvas.getByTestId("selling-batches-search"), "goreng");
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("q=goreng"));
    await expect(marksIn(canvas.getByTestId("selling-batches-row-7003"))).toEqual([]);
  },
};

/**
 * THE EXPIRY IS BEHIND FILTER — a chip changes nothing until Terapkan; applied, it is named under the strip and held in the
 * address, and its × sets it back.
 */
export const TheExpiryIsBehindFilter: Story = {
  name: "The expiry is behind Filter",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const strip = canvas.getByTestId("selling-batches-filter");
    await expect(within(strip).queryByTestId("selling-batches-expiry-field")).toBeNull();

    await userEvent.click(canvas.getByTestId("selling-batches-filter-open"));
    const panel = await screen.findByTestId("selling-batches-filter-sheet");
    await layerHears(panel);
    await userEvent.click(within(panel).getByRole("button", { name: "Expiring ≤ 30 days" }));
    await expect(within(panel).getByTestId("not-implemented-expiry")).toHaveTextContent("3");
    await expect(canvas.queryByTestId("selling-batches-filter-applied")).toBeNull();

    await userEvent.click(within(panel).getByTestId("selling-batches-filter-apply"));
    const chip = await canvas.findByTestId("selling-batches-filter-applied-expiry");
    await expect(chip).toHaveTextContent("Expiring ≤ 30 days");
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("expiry="));

    await userEvent.click(canvas.getByTestId("selling-batches-filter-applied-expiry-remove"));
    await waitFor(() => expect(canvas.queryByTestId("selling-batches-filter-applied")).toBeNull());
    await waitFor(() => expect(canvas.getByTestId("location-search")).not.toHaveTextContent("expiry="));
  },
};

/**
 * ON A PHONE THE DATES OPEN IN A DRAWER (a-phones-date-filter-is-a-drawer) — from the filter sheet, over it, at the screen's
 * foot and its width; a quick window picked closes it.
 */
export const OnAPhoneTheDatesAreADrawer: Story = {
  name: "On a phone the dates are a drawer",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("selling-batches-filter-open"));
    const trigger = await screen.findByTestId("selling-batches-date-range");
    await layerHears(trigger);
    await userEvent.click(trigger);
    const panel = await screen.findByTestId("selling-batches-date-range-panel");
    await waitFor(() => expect(panel).toBeVisible());
    await expect(panel).toHaveAttribute("role", "dialog");
    await waitFor(() => expect(Math.round(panel.getBoundingClientRect().bottom)).toBe(window.innerHeight));
    await expect(Math.round(panel.getBoundingClientRect().width)).toBe(window.innerWidth);

    await userEvent.click(screen.getByTestId("selling-batches-date-range-quick-7"));
    await waitFor(() => expect(screen.queryByTestId("selling-batches-date-range-panel")).toBeNull());
    await expect(screen.getByTestId("selling-batches-date-range")).toHaveTextContent("Last 7 days");
    // Named under the search too, where the closed sheet hides it.
    await expect(await canvas.findByTestId("selling-batches-filter-applied-date")).toHaveTextContent("Last 7 days");
  },
};
