import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor } from "storybook/test";

import { escapeFrom } from "../../../components/chrome/layerStory";
import { FoundRequestStatus } from "../../../gen/warehouse/inventory/v1/found_request_pb";
import { FOUND_META, loaded, openDetail, openTab, row } from "./kit";

// THE TABS — the list's one filter, its status, in the URL (a-lists-filters-live-in-the-url). Nothing decided can be
// decided again.

const meta = {
  title: "Pages/Warehouse/Inventories/Found Stock/History",
  ...FOUND_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE TAB ROW DOES NOT SCROLL (the-found-tab-row-never-scrolls) — nothing past its height, so no bar beside the tabs.
export const TabRow: Story = {
  name: "The tab row never scrolls",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const tabs = canvas.getByTestId("found-requests-tabs");
    await expect(getComputedStyle(tabs).overflowY).toBe("hidden");
    await expect(tabs.scrollWidth).toBeLessThanOrEqual(tabs.clientWidth);
    // No count on a tab: the summary above says what waits.
    await expect(canvas.getByTestId("found-requests-tab-waiting")).toHaveTextContent(/^Waiting$/);
  },
};

// Approved: who and when on the row, the transaction and its lines in the Rincian.
export const Approved: Story = {
  name: "Approved",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    // Nothing is decided on the first tab, so there is no Decided column.
    await expect(canvas.queryByRole("columnheader", { name: "Decided" })).toBeNull();

    await openTab(canvasElement, "approved", "290");
    await expect(canvas.getByRole("columnheader", { name: "Decided" })).toBeInTheDocument();
    await expect(canvas.queryByRole("columnheader", { name: "Actions" })).toBeNull();
    await expect(row(canvas, "290").getByTestId("found-request-decided-290-by")).toHaveTextContent("by Dewi Lestari");
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("?status=approved"));

    const detail = await openDetail(canvas, "290");
    await expect(detail.getByTestId("found-detail-lines")).toHaveTextContent("Posted in transaction #4810");
    // One line says its own amount — no total repeats it.
    await expect(detail.queryByTestId("found-total-claim")).toBeNull();
    await expect(detail.queryByTestId("found-detail-approve")).toBeNull();
    await escapeFrom(screen.getByTestId("found-detail"));
    await waitFor(() => expect(screen.queryByTestId("found-detail")).toBeNull());
  },
};

// Rejected: nothing posted, so its column is WHY, not what it is worth. A reporter's own rejection reads as their
// withdrawal.
export const Rejected: Story = {
  name: "Rejected, and why",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await openTab(canvasElement, "rejected", "285");
    await expect(canvas.getByRole("columnheader", { name: "Reason" })).toBeInTheDocument();
    await expect(canvas.queryByRole("columnheader", { name: "Value" })).toBeNull();
    await expect(row(canvas, "285").getByTestId("found-request-reject-reason-285")).toHaveTextContent(/^Order #900's parcel/);
    await expect(row(canvas, "288").getByTestId(`found-request-status-${FoundRequestStatus.REJECTED}`)).toHaveTextContent("Withdrawn");
    await expect(row(canvas, "288").getByTestId("found-request-decided-288-by")).toHaveTextContent("by Ani Rahayu");

    const detail = await openDetail(canvas, "285");
    await expect(detail.getByTestId("found-detail-reject-reason")).toHaveTextContent("Order #900's parcel");
    await expect(detail.queryByTestId("found-detail-lines")).toBeNull();
  },
};

// Under All, the one a stock count settled names the count and links to it (a-count-settles-the-found-it-counted).
export const SettledByCount: Story = {
  name: "Settled by a count",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await openTab(canvasElement, "all", "286");
    const settled = row(canvas, "286");
    await expect(settled.getByTestId(`found-request-status-${FoundRequestStatus.SETTLED_BY_COUNT}`)).toHaveTextContent("Settled by count");
    const link = settled.getByTestId("found-request-settled-link-286");
    await expect(link).toHaveTextContent("by count #12");
    await expect(link).toHaveAttribute("href", "/inventories/opname/sessions/12");

    const detail = await openDetail(canvas, "286");
    await expect(detail.getByTestId("found-detail-decided")).toHaveTextContent("by Dewi Lestari");
    await expect(detail.getByTestId("found-detail-settled-link")).toHaveTextContent("Settled by count #12");
    await expect(detail.getByTestId("found-detail-settled-link")).toHaveAttribute("href", "/inventories/opname/sessions/12");
    await expect(detail.queryByTestId("found-detail-lines")).toBeNull();
    await expect(detail.queryByTestId("found-detail-approve")).toBeNull();
  },
};
