import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { escapeFrom } from "../../../components/chrome/layerStory";
import { userEvent } from "../../../lib/userEventStory";
import { At404, BATCH_DETAIL_META, FromTheList, loaded } from "./kit";

// BATCH DETAIL — the heading: the title that sticks, the product as one card, the way back, a batch that is not there.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Batches/Detail/Header",
  ...BATCH_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE HEADING STICKS ONCE IT HAS SCROLLED AWAY (the-title-row-is-the-sticky-bar) — hidden while it is on screen; after a
// jump down the page, the number in small with the product under it, back, and Sesuaikan as its icon. On a short screen, so
// the page is long enough to scroll the heading — the product's card is part of it — away.
export const TheTitleSticks: Story = {
  name: "Title sticks",
  parameters: {
    viewport: {
      options: { desktop1200shorter: { name: "Desktop 1200×480", styles: { width: "1200px", height: "480px" }, type: "desktop" } },
    },
  },
  globals: { viewport: { value: "desktop1200shorter" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const bar = canvas.getByTestId("batch-detail-name-bar");

    await expect(bar).not.toHaveAttribute("data-shown");
    await waitFor(() => expect(canvas.getAllByTestId(/^batch-detail-history-row-\d+$/)).toHaveLength(2), { timeout: 4000 });
    await userEvent.click(canvas.getByTestId("section-nav-history"));
    await waitFor(() => expect(bar).toHaveAttribute("data-shown"));
    await expect(bar).toHaveTextContent("Batch #5031");
    await expect(bar).toHaveTextContent("Beras Pandan Wangi 5kg");
    await expect(within(bar).getByTestId("batch-detail-sticky-back")).toBeVisible();
    await expect(within(bar).getByTestId("batch-detail-adjust-sticky")).toBeVisible();
  },
};

// THE PRODUCT IS ONE FULL-WIDTH CARD (the-batch-product-is-one-full-card) — its picture, name, code and owner, as wide as
// the figures under it; and no *What is a batch?* on a batch's own page (what-a-batch-is-said-on-the-list-only).
export const TheProductIsOneCard: Story = {
  name: "Product card",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const card = canvas.getByTestId("batch-detail-product-card");

    await expect(card).toHaveTextContent("Beras Pandan Wangi 5kg");
    await expect(within(card).getByTestId("product-list-item-sku-74")).toHaveTextContent("SKU-BERAS-5K");
    await waitFor(() => expect(within(card).getByTestId("batch-detail-owner")).toHaveTextContent("Toko Melati"));
    // Under the name, the team's code — nothing says *Owner*: a warehouse's batch is always a selling team's.
    await expect(within(card).getByTestId("batch-detail-owner-code")).toHaveTextContent("SL-01");
    await expect(card).not.toHaveTextContent("Owner");
    // As wide as the figures' strip — a card the row's width, not a line floating under the title.
    const strip = canvas.getByTestId("batch-detail-lifecycle");
    await expect(Math.round(card.getBoundingClientRect().width)).toBe(Math.round(strip.getBoundingClientRect().width));

    await expect(canvas.queryByTestId("batch-explainer-toggle")).toBeNull();

    // A SMALL PICTURE OPENS BIG (a-small-picture-opens-its-preview) — the cover, titled with the product, its code under
    // it. Toko Melati has no picture, only initials: nothing to open, so no button.
    await expect(within(card).queryByTestId("team-item-image-12")).toBeNull();
    await userEvent.click(within(card).getByTestId("product-list-item-image-74"));
    const preview = await screen.findByTestId("image-preview");
    await waitFor(() => expect(preview).toBeVisible());
    await expect(preview).toHaveTextContent("Beras Pandan Wangi 5kg");
    await expect(preview).toHaveTextContent("SKU-BERAS-5K");
    // Esc once the preview hears it (escapeFrom): pressed before its layer armed, the Esc went to the page and the preview
    // stayed open — red under the batched late-frame probe (#409).
    await escapeFrom(preview);
    await waitFor(() => expect(screen.queryByTestId("image-preview")).toBeNull());
  },
};

// OPENED FROM THE LIST, BACK TO THE LIST (a-form-returns-where-it-was-opened) — with its filters.
export const BackToTheList: Story = {
  name: "Back to the list",
  render: () => <FromTheList />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("batch-detail-back"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("?q=beras"));
  },
};

// Another warehouse's batch, or one that does not exist, reads as not found — with the way back.
export const NotFound: Story = {
  name: "Not found",
  render: () => <At404 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const error = await canvas.findByTestId("batch-detail-error", {}, { timeout: 4000 });
    await expect(error).toHaveTextContent("This batch was not found.");
    await expect(error).not.toHaveTextContent("batch not found");
    await userEvent.click(canvas.getByTestId("batch-detail-back"));
    await canvas.findByTestId("at-batch-list");
  },
};
