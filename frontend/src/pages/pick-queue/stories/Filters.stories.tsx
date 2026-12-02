import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import { LocationProbe, routedPage } from "../../../../.storybook/pageStory";
import { teams } from "../../../../.storybook/fixtures";
import { PickQueuePage } from "../index";
import { LIST_META, HERE, NEW_HERE, filterControls, rowOf } from "./kit";

// THE WAREHOUSE'S ORDER LIST — the filters: the crew's, in the URL, the seller narrowing the rows, and an empty list
// that says why.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse Order/List/Filters",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The crew's filters — search, date, team, marketplace, courier. No "filter type", no second status. */
export const TheFiltersAreTheCrews: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await expect(canvas.getByTestId("warehouse-orders-search")).toBeInTheDocument();
    const controls = await filterControls(canvasElement);
    await expect(controls.getByTestId("warehouse-orders-date")).toBeInTheDocument();
    await expect(controls.getByTestId("warehouse-orders-team-filter")).toBeInTheDocument();
    await expect(controls.getByTestId("warehouse-orders-marketplace-filter")).toBeInTheDocument();
    await expect(controls.getByTestId("warehouse-orders-courier-filter")).toBeInTheDocument();
  },
};

// THE STEP AND THE FILTERS LIVE IN THE URL (a-lists-filters-live-in-the-url) — opened at a URL, the tab and the search
// are its; another tab is written back beside the search.
const AtFilteredUrl = routedPage(
  [{ path: "/warehouse-orders", element: <><PickQueuePage /><LocationProbe /></> }],
  "/warehouse-orders?step=all&q=melati",
);

export const FiltersLiveInTheUrl: Story = {
  render: () => <AtFilteredUrl />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const search = await canvas.findByTestId("warehouse-orders-search", {}, { timeout: 4000 });
    const location = canvas.getByTestId("location-search");

    await expect(search).toHaveValue("melati");
    await expect(canvas.getByTestId("pick-tab-all")).toHaveAttribute("aria-selected", "true");

    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    await waitFor(() => expect(location).toHaveTextContent("step=confirm"));
    await expect(location).toHaveTextContent("q=melati");
  },
};

/**
 * THE SELLER FILTER NARROWS THE ROWS (the-filter-gains-seller-marketplace-and-courier). Gudang Pusat ships for Toko
 * Melati and Toko Kenanga; picking Kenanga leaves Kenanga's order and drops Melati's.
 */
export const TheSellerFilterNarrowsTheRows: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const kenanga = teams.find((t) => t.teamCode === "SL-02")!;
    const kenangaOrder = HERE.find((o) => o.teamId === kenanga.id)!;

    await userEvent.click(canvas.getByTestId("pick-tab-all"));
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    const controls = await filterControls(canvasElement);
    await userEvent.click(within(controls.getByTestId("warehouse-orders-team-filter")).getByRole("combobox"));

    const option = await screen.findByTestId(`team-select-option-${kenanga.teamCode}`);
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() =>
      expect(
        canvas.queryByTestId(`pick-queue-row-${NEW_HERE[0]!.id}`) ?? canvas.queryByTestId(`pick-queue-block-${NEW_HERE[0]!.id}`),
      ).toBeNull(),
    );
    await rowOf(canvasElement, kenangaOrder.id);
    // Every option is a selling team, so the pick reads as its name alone (a-one-type-picker-shows-the-name-alone).
    await expect(
      within(controls.getByTestId("warehouse-orders-team-filter")).queryByTestId(`team-type-badge-${kenanga.type}`),
    ).toBeNull();
  },
};

// NOTHING MATCHES (an-empty-list-shows-a-hint) — opened at a search no order has.
const AtNoMatch = routedPage(
  [{ path: "/warehouse-orders", element: <PickQueuePage /> }],
  "/warehouse-orders?step=all&q=zzz-no-such-order",
);

/**
 * AN EMPTY LIST SAYS WHY AND WHAT NEXT (an-empty-list-shows-a-hint): a search that matches nothing shows the hint with
 * its own Clear Filters, the pager stays on screen, and clearing brings the rows back.
 */
export const NothingMatchesSaysSoAndClears: Story = {
  render: () => <AtNoMatch />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByTestId("pick-queue-empty", {}, { timeout: 4000 });

    await expect(empty).toHaveTextContent("No orders match these filters.");
    await expect(canvas.getByTestId("pick-queue-pager")).toBeInTheDocument();

    await userEvent.click(within(empty).getByTestId("pick-queue-empty-clear"));
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    await expect(canvas.getByTestId("warehouse-orders-search")).toHaveValue("");
  },
};
