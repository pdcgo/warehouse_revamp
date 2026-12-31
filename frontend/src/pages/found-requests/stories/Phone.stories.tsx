import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { pickRowMenuItem, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { holdForActs } from "../../../lib/holdStory";
import { userEvent } from "../../../lib/userEventStory";
import { FOUND_META, PHONE, confirmOpen, loaded, openDetail, openTab, row } from "./kit";

// ON A PHONE — cards, not a table; a tap reads, a hold acts, and every act is a drawer from the bottom.

const meta = {
  title: "Pages/Warehouse/Inventories/Found Stock/Phone",
  ...FOUND_META,
  globals: PHONE,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** It stands on the screen's foot, across its width. */
const isADrawer = async (el: HTMLElement) => {
  await waitFor(() => expect(Math.round(el.getBoundingClientRect().bottom)).toBe(window.innerHeight), { timeout: 3000 });
  await expect(Math.round(el.getBoundingClientRect().width)).toBe(window.innerWidth);
};

// THE CARD SAYS LITTLE — the units in its rack's circle, the kinds with no money, no reason, no button: a tap opens the
// Rincian, which has them all. A lost order's or a count's badge stays beside the status.
export const Card: Story = {
  name: "The card has no button",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("found-requests-hold-hint")).toHaveTextContent("Tap a card to see its details, approve or reject");
    const card = canvas.getByTestId("found-request-301");
    await expect(within(card).getByTestId("found-request-rack-301-count")).toHaveTextContent(/^4$/);
    await expect(within(card).getByTestId("found-request-kinds-301")).toHaveTextContent(/^Loss claimNew stock$/);
    await expect(card).not.toHaveTextContent("Rp");
    await expect(within(card).queryByTestId("found-request-approve-301")).toBeNull();
    await expect(row(canvas, "303").getByTestId("found-request-block-303")).toHaveTextContent(/^Count #15$/);

    const detail = await openDetail(canvas, "301");
    await expect(detail.getByTestId("found-detail-approve")).toBeEnabled();
    await expect(detail.getByTestId("found-detail-reject")).toBeEnabled();
  },
};

// Its acts are a HOLD away too — no ⋯ (a-phone-card-with-acts-is-held-for-them).
export const Held: Story = {
  name: "A held card opens its acts",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("found-requests-hold-hint")).toBeVisible();
    await expect(row(canvas, "301").queryByTestId("found-request-actions-301")).toBeNull();

    const sheet = await holdForActs(canvas.getByTestId("found-request-301"), "found-request-row-menu-301");
    await expect(rowMenuOrder(sheet)).toEqual([
      "found-request-row-menu-301-title",
      "found-request-approve-301-menu",
      "found-request-row-menu-301-rule",
      "found-request-reject-301",
    ]);
    await pickRowMenuItem(sheet, "found-request-reject-301");
    const dialog = await confirmOpen();
    await expect(dialog).toHaveTextContent("Reject Found Stock #301");
    await isADrawer(dialog);
    // The hold and its sheet never opened the Rincian.
    await expect(screen.queryByTestId("found-detail")).toBeNull();
  },
};

// Setujui's confirm is a drawer too (phone acts are drawers), as is the Rincian a tap opens.
export const Drawers: Story = {
  name: "Rincian and Approve are drawers",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const detail = await openDetail(canvas, "301");
    await isADrawer(screen.getByTestId("found-detail"));
    await userEvent.click(detail.getByTestId("found-detail-approve"));
    const dialog = await confirmOpen();
    await isADrawer(dialog);
    await expect(within(dialog).getByTestId("found-approve-status")).toHaveTextContent(/Waiting.*Approved/);
  },
};

// The tabs are pills, in as many rows as they need; the history's cards say their status alone — who decided
// and why are in the Rincian.
export const Pills: Story = {
  name: "The statuses are pills",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("found-requests-tabs")).toBeNull();
    for (const tab of ["waiting", "approved", "rejected", "all"]) {
      await expect(canvas.getByTestId(`found-requests-tab-${tab}`).getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    }

    await openTab(canvasElement, "rejected", "285");
    await expect(canvas.getByTestId("found-request-285")).toHaveTextContent("Rejected");
    await expect(canvas.getByTestId("found-request-285")).not.toHaveTextContent("Dewi Lestari");
    await expect(canvas.getByTestId("found-request-285")).not.toHaveTextContent("Order #900");
    // Nothing to act on here, so nothing says hold.
    await expect(canvas.queryByTestId("found-requests-hold-hint")).toBeNull();

    await openTab(canvasElement, "all", "286");
    await expect(canvas.getByTestId("found-request-286")).toHaveTextContent("Settled by count");
    await expect(row(canvas, "286").queryByTestId("found-request-settled-link-286")).toBeNull();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
