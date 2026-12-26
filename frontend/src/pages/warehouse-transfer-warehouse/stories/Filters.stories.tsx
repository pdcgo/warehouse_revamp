import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { searchMarks } from "../../../components/chrome/searchMarkStory";
import { aWordIsOneRead } from "../../../components/chrome/settledSearchStory";
import { warehouseTransferClient } from "../../../api/clients";

import { userEvent } from "../../../lib/userEventStory";
import { WAREHOUSE_META, loaded, warehouseAt } from "./kit";

// TRANSFER WAREHOUSE — the direction tabs, the status tabs, the filters in the URL, the empty hint and the growing pager, on a
// DESKTOP. The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx. The phone's are in ./Phone.stories.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/List/Filters",
  ...WAREHOUSE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE FILTERS LIVE IN THE URL (a-lists-filters-live-in-the-url) — opened at a URL, the tab is its; a change is written
// back. The direction is in it too — its tab is lit by it (the-warehouses-transfers-are-one-line-with-two-tabs).
const AtFilteredUrl = warehouseAt("/inventories/transfer?direction=incoming&status=shipped");

export const FiltersLiveInTheUrl: Story = {
  name: "Filters live in the URL",
  render: () => <AtFilteredUrl />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("transfer-row-608", {}, { timeout: 4000 });
    const location = canvas.getByTestId("location-search");

    await expect(canvas.getByTestId("transfer-direction-incoming")).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getByTestId("transfer-tab-shipped")).toHaveAttribute("aria-selected", "true");
    await expect(canvas.queryByTestId("transfer-row-601")).toBeNull();

    await userEvent.type(canvas.getByTestId("transfer-search"), "SCP", { delay: 40 });
    await waitFor(() => expect(location).toHaveTextContent("q=SCP"));
    await expect(location).toHaveTextContent("status=shipped");
    await expect(location).toHaveTextContent("direction=incoming");
    await expect(canvas.getByTestId("transfer-row-608")).toBeInTheDocument();
  },
};

// KELUAR · MASUK ARE TABS (owner, the-warehouses-transfers-are-one-line-with-two-tabs) — one menu line, the two directions
// tabs at the page's top, the tab in the address (`?direction=incoming`). The search, the selling team and the status
// come along; the other warehouse does not — "going to" on Keluar would read "coming from" on Masuk.
const AtOutgoingFiltered = warehouseAt("/inventories/transfer?status=all&q=SCP&owner=21&warehouse=12");

export const TheDirectionIsATab: Story = {
  name: "Keluar · Masuk are tabs",
  render: () => <AtOutgoingFiltered />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const outgoing = await canvas.findByTestId("transfer-direction-outgoing", {}, { timeout: 4000 });
    const incoming = canvas.getByTestId("transfer-direction-incoming");

    await expect(outgoing).toHaveAttribute("aria-selected", "true");
    await expect(outgoing).toHaveTextContent("Outgoing");
    await expect(incoming).toHaveTextContent("Incoming");
    // Above the filters and the status tabs — the page's first row.
    const top = canvas.getByTestId("transfer-direction").getBoundingClientRect().top;
    await expect(top).toBeLessThan(canvas.getByTestId("transfer-filters").getBoundingClientRect().top);

    await userEvent.click(incoming);
    await waitFor(() => expect(canvas.getByTestId("transfer-direction-incoming")).toHaveAttribute("aria-selected", "true"));
    const location = canvas.getByTestId("location-search");
    await waitFor(() => expect(location).toHaveTextContent("direction=incoming"));
    await expect(location).toHaveTextContent("q=SCP");
    await expect(location).toHaveTextContent("owner=21");
    await expect(location).toHaveTextContent("status=all");
    await expect(location).not.toHaveTextContent("warehouse=");

    // …and back.
    await userEvent.click(canvas.getByTestId("transfer-direction-outgoing"));
    await waitFor(() => expect(canvas.getByTestId("transfer-direction-outgoing")).toHaveAttribute("aria-selected", "true"));
    await waitFor(() => expect(location).not.toHaveTextContent("direction="));
  },
};

// NOTHING MATCHES, ON ALL TOO (an-empty-list-shows-a-hint): a search that finds nothing says so — never "Nothing is
// leaving this warehouse", which would read as an idle building — and its Clear Filters is the strip's Clear.
const AtNoMatch = warehouseAt("/inventories/transfer?q=zzz");

export const NothingMatches: Story = {
  name: "Empty: nothing matches",
  render: () => <AtNoMatch />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByTestId("transfers-empty", {}, { timeout: 4000 });

    await expect(canvas.getByTestId("transfer-tab-all")).toHaveAttribute("aria-selected", "true");
    await expect(empty).toHaveTextContent("No transfers match.");
    await expect(empty).not.toHaveTextContent("Nothing is leaving this warehouse");
    await expect(canvas.queryByTestId("transfers-table")).toBeNull();
    await expect(canvas.getByTestId("transfer-pager")).toBeVisible();

    await userEvent.click(canvas.getByTestId("transfers-empty-clear"));
    await canvas.findByTestId("transfer-row-601", {}, { timeout: 4000 });
    await waitFor(() => expect(canvas.getByTestId("location-search")).not.toHaveTextContent("q="));
  },
};

// AN EMPTY TAB says which status has none; no Clear Filters — nothing is filtered.
const AtEmptyTab = warehouseAt("/inventories/transfer?direction=incoming&status=cancelled");

export const AnEmptyTab: Story = {
  name: "Empty: a status with none",
  render: () => <AtEmptyTab />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByTestId("transfers-empty", {}, { timeout: 4000 });

    await expect(empty).toHaveTextContent("No cancelled transfers.");
    await expect(canvas.queryByTestId("transfers-empty-clear")).toBeNull();
  },
};

// THE PAGES GROW AS THEY ARE OPENED (every-list-pages-with-the-growing-pager): ‹ [1] › with both arrows off on one page,
// the per-page size kept, and the old Pagination gone.
export const ThePagerGrows: Story = {
  name: "The growing pager",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("transfer-pager")).toBeVisible();
    await expect(canvas.getByTestId("transfer-pager-page-1")).toHaveAttribute("aria-current", "page");
    await expect(canvas.getByTestId("transfer-pager-next")).toBeDisabled();
    await expect(canvas.getByTestId("transfer-pager-size")).toBeVisible();
    await expect(canvas.queryByTestId("pagination-bar")).toBeNull();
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
      search: "transfer-search",
      strip: "transfer-filters",
      word: "toko",
      reads: [[warehouseTransferClient, "warehouseTransferList"]],
    });
  },
};

// THE SEARCH MARKS WHAT IT FOUND (a-search-marks-what-it-found) — in the resi, in the product's name, and the transfer's own
// number only when it is the whole term, as the server matches it.
export const TheSearchMarksWhatItFound: Story = {
  name: "The search marks what it found",
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    const search = "transfer-search";

    await searchMarks(canvasElement, { search, term: "601", row: "transfer-row-601", marks: ["#601"] });
    await searchMarks(canvasElement, { search, term: "5566", row: "transfer-row-605", marks: ["5566"] });
  },
};
