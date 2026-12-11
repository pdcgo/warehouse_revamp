import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { batchListScenario, noBatchesAt } from "../../../.storybook/batchStub";
import { MID_YEAR, moveTheClock } from "../../../.storybook/heldClock";
import { LocationProbe, asTeam, routedPage } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { Text } from "@chakra-ui/react";
import { useLocation, useParams } from "react-router-dom";

import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { cameFrom } from "../../lib/cameFrom";
import { BatchesPage } from "./index";

// THE BATCH LIST — Gudang Pusat's (11) batches, read by its crew (batchStub.ts): six of them, newest first — a return
// of Kopi (9101, order 106's), restock 503's Beras (5031, expiring in 20 days) and Teh (5032), restock 507's Teh, all used (5071,
// Habis), and restock 398's Kopi (3982, expiring in 9 days) and Gula (3981, expired 3 days ago).
//
// TODAY IS HELD (#393) — on MID_YEAR (10:00 WIB, 15 Jun 2026, `.storybook/heldClock`), ticking on from it: the stub dates
// every batch from the clock it reads (batchStub's `daysFromNow`), so the rows and the page agree on today, and every
// date here is this year's on any real day — on the real clock 5031's 20 days read *1 Jan 2027* from 12 Dec 2026.
// The two *Expiry* stories of another year hold a day of their own.

/** An order's warehouse page, saying which order and where it was opened from (its Back). */
function AtWarehouseOrder() {
  const { orderId } = useParams();
  const from = cameFrom(useLocation());

  return (
    <Text data-testid="at-warehouse-order" data-order-id={orderId} data-from={from ?? ""}>
      at-warehouse-order
    </Text>
  );
}

const Routed = routedPage(
  [
    { path: "/inventories/batches", element: <BatchesPage /> },
    { path: "/inventories/batches/:batchId", element: <LocationProbe /> },
    { path: "/inbound/restock/:requestId", element: <Text data-testid="at-restock-detail">at-restock-detail</Text> },
    { path: "/outbound/warehouse-orders/:orderId/detail", element: <AtWarehouseOrder /> },
  ],
  "/inventories/batches",
);

const meta = {
  title: "Pages/Warehouse/Inventories/Batches/List",
  component: Routed,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    const realClock = moveTheClock(MID_YEAR);
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();

    return realClock;
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("batches-row-5031", {}, { timeout: 4000 });
  return canvas;
}

/**
 * THE SCREEN RULES (the-batches-follow-the-screen-rules) — the title and a line on what a batch is, the card strip
 * over the whole set, the filter strip, a row per batch: its own number with the restock it came from under it, the
 * product, whose it is, when it arrived, what is left, its cost and value, its expiry (amber within 30 days).
 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("batches-subtitle")).toHaveTextContent("one price");
    await expect(canvas.getByTestId("batches-stat-count")).toHaveTextContent("6");
    await expect(canvas.getByTestId("batches-stat-expiring")).toHaveTextContent("3");

    // Its own number, the restock under it — two batches of one restock no longer read alike; no resi
    // (a-batch-opens-where-it-came-from).
    await expect(canvas.getByTestId("batches-row-5031")).toHaveTextContent("#5031");
    await expect(canvas.getByTestId("batches-source-5031")).toHaveTextContent(/^Restock #503$/);
    await expect(canvas.getByTestId("batches-row-5031")).not.toHaveTextContent("SCP5544332211");
    await expect(canvas.getByTestId("batches-row-5032")).toHaveTextContent("#5032");
    await expect(canvas.getByTestId("batches-row-9101")).toHaveTextContent("Return");

    await expect(canvas.getByTestId("batches-depleted-5071")).toHaveTextContent("Depleted");
    await waitFor(() => expect(canvas.getByTestId("batches-row-5031")).toHaveTextContent("Toko Melati"));
    // Whose goods: always a selling team, so the small avatar and the name, no type badge
    // (a-team-of-a-known-type-shows-no-badge).
    await expect(canvas.getByTestId("batches-team-5031")).toHaveTextContent("Toko Melati");
    await expect(canvas.getByTestId("batches-team-5031")).not.toHaveTextContent("Selling");
    await expect(canvas.getByTestId("batches-pager")).toBeVisible();
  },
};

// A PHONE (every-page-has-a-mobile-story) — each batch is a block (a-phone-reads-each-line-as-a-block): its number and
// date, the product, whose it is, *Siap 7 · Rp … × 7 … Rp …*, where it came from and when it expires; the filters are
// in a sheet; nothing runs past the screen's edge.
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryAllByRole("columnheader")).toHaveLength(0);
    await expect(canvas.getByTestId("batches-row-5031")).toHaveTextContent("Ready 7");
    await expect(canvas.queryByTestId("batches-expiry-trigger")).toBeNull();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

// WHAT A BATCH IS (a-batch-says-what-it-is) — a tooltip on "What is a batch?": it says it and draws an example. Its ? sits
// BESIDE THE TITLE, at the word it explains, its words kept as its name (the-batch-explainer-sits-by-the-title).
export const WhatIsABatch: Story = {
  name: "What is a batch",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const toggle = canvas.getByTestId("batch-explainer-toggle");
    const title = canvas.getByRole("heading", { name: "Batches" });
    await expect(toggle).toHaveAccessibleName("What is a batch?");
    await expect(toggle).toHaveTextContent("");
    // On the title's row, right of it — not a line of its own under the subtitle.
    await expect(toggle.getBoundingClientRect().left).toBeGreaterThan(title.getBoundingClientRect().right - 1);
    await expect(toggle.getBoundingClientRect().top).toBeLessThan(title.getBoundingClientRect().bottom);
    await expect(toggle.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      canvas.getByTestId("batches-subtitle").getBoundingClientRect().top + 1,
    );

    await expect(screen.queryByTestId("batch-explainer-panel")).toBeNull();
    await userEvent.hover(toggle);
    const panel = await screen.findByTestId("batch-explainer-panel");
    await waitFor(() => expect(panel).toBeVisible());
    await expect(panel).toHaveTextContent("one price");
    await expect(panel).toHaveTextContent("oldest batch first");
    await expect(within(panel).getByTestId("batch-explainer-example")).toHaveTextContent("Restock #503 accepted");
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

// EXPIRING WITHIN 30 DAYS — the plain list's pick, cleared from its own ×.
export const ExpiringSoon: Story = {
  name: "Expiring soon",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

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

    // TeamSelect portals, so its option is on the screen.
    await userEvent.type(within(field).getByRole("combobox"), "SL-01", { delay: 40 });
    const option = await screen.findByTestId("team-select-option-SL-01");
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

// …and a warehouse with no batches is told where they come from.
export const NoBatchesYet: Story = {
  name: "No batches yet",
  beforeEach: () => noBatchesAt(11n),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const empty = await canvas.findByTestId("batches-empty", {}, { timeout: 4000 });
    await expect(empty).toHaveTextContent("No batches yet");
    await expect(empty).toHaveTextContent("when a restock is accepted");
  },
};

// THE SKU COPIES (sku-is-copyable) — a click on it reports ✓ or ⚠ and does not open the batch.
export const SkuCopies: Story = {
  name: "SKU copies",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const sku = canvas.getByTestId("batches-sku-5031");

    await expect(sku).toHaveTextContent("SKU-BERAS-5K");
    await userEvent.click(sku);
    await waitFor(() => expect(sku.hasAttribute("data-copied") || sku.hasAttribute("data-copy-failed")).toBe(true));
    await expect(screen.queryByTestId("location-search")).toBeNull();
  },
};

// THE EXPIRY (an-expiry-says-how-long-is-left) — the day alone, the size of Tiba, and how long is left under it: amber
// within 30 days, red once past, quiet beyond; no expiry is a dash. This year's day carries no year
// (a-day-without-a-time-is-shown-alone): on the held 15 Jun, 5031's 20 days are *5 Jul*.
export const ExpiryCell: Story = {
  name: "Expiry",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("batches-expiry-5031")).toHaveTextContent(/^5 Jul$/);
    await expect(canvas.getByTestId("batches-expiry-5031-left")).toHaveTextContent("20 days left");
    await expect(canvas.getByTestId("batches-expiry-5031-left")).toHaveAttribute("data-band", "soon");
    await expect(canvas.getByTestId("batches-expiry-3981-left")).toHaveTextContent("expired 3 days ago");
    await expect(canvas.getByTestId("batches-expiry-3981-left")).toHaveAttribute("data-band", "past");
    await expect(canvas.getByTestId("batches-expiry-5032-left")).toHaveAttribute("data-band", "later");
    await expect(canvas.getByTestId("batches-expiry-5071")).toHaveTextContent("—");
    // The same size as Tiba beside it.
    await expect(getComputedStyle(canvas.getByTestId("batches-expiry-5031")).fontSize).toBe("12px");
  },
};

// AN EXPIRY IN ANOTHER YEAR CARRIES ITS YEAR (a-day-without-a-time-is-shown-alone: the year only when it is not this
// one) — today held at 10:00 WIB on 12 Dec 2026, the day the real clock first put 5031's 20 days into the next year
// (#393): 5031 reads *1 Jan 2027*, while 3982, nine days out, is still this year's *21 Dec*.
export const ExpiryNextYear: Story = {
  name: "Expiry next year",
  beforeEach: () => moveTheClock("2026-12-12T03:00:00Z"),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("batches-expiry-5031")).toHaveTextContent(/^1 Jan 2027$/);
    await expect(canvas.getByTestId("batches-expiry-5031-left")).toHaveTextContent("20 days left");
    await expect(canvas.getByTestId("batches-expiry-3982")).toHaveTextContent(/^21 Dec$/);
  },
};

// …AND ONE LAST YEAR — today held at 10:00 WIB on 2 Jan 2027: 3981, expired three days ago, reads *30 Dec 2026*, while
// 5031, twenty days out, is this year's *22 Jan*.
export const ExpiryLastYear: Story = {
  name: "Expiry last year",
  beforeEach: () => moveTheClock("2027-01-02T03:00:00Z"),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("batches-expiry-3981")).toHaveTextContent(/^30 Dec 2026$/);
    await expect(canvas.getByTestId("batches-expiry-3981-left")).toHaveTextContent("expired 3 days ago");
    await expect(canvas.getByTestId("batches-expiry-5031")).toHaveTextContent(/^22 Jan$/);
  },
};

// WHERE IT CAME FROM, AS A WAY THERE (a-batch-opens-where-it-came-from) — *Restock #503* opens the restock, not the batch;
// a return names its order (a-returns-batch-opens-its-order), so nothing on the list is marked unbuilt any more.
export const OpensItsSource: Story = {
  name: "Opens its source",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("batches-source-9101")).toHaveTextContent(/^Return · order #106$/);
    await expect(canvas.queryByTestId("not-implemented-returnLink")).toBeNull();
    await expect(canvas.queryByTestId("not-implemented-summary")).toBeNull();

    await userEvent.click(canvas.getByTestId("batches-source-5031"));
    await canvas.findByTestId("at-restock-detail");
    await expect(screen.queryByTestId("location-search")).toBeNull();
  },
};

// A RETURN'S BATCH OPENS ITS ORDER (a-returns-batch-opens-its-order) — *Return · order #106* opens that order's
// warehouse page, /outbound/warehouse-orders/106/detail (where the return was accepted), not the batch, carrying the list it was opened
// from — filter and all — so Back returns to it.
export const OpensAReturnsOrder: Story = {
  name: "Opens a return's order",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("batches-source-9101"));

    const at = await canvas.findByTestId("at-warehouse-order");
    await expect(at).toHaveAttribute("data-order-id", "106");
    await expect(at).toHaveAttribute("data-from", "/inventories/batches");
    // The batch's own page did not open under it.
    await expect(screen.queryByTestId("location-search")).toBeNull();
  },
};

// A row opens the batch's page.
export const OpensItsPage: Story = {
  name: "Opens its page",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("batches-row-5031"));
    await expect(await screen.findByTestId("location-search")).toBeInTheDocument();
  },
};

// Warehouse-only: a selling team's goods are batched in the warehouse that holds them.
export const ASellingTeam: Story = {
  name: "Selling team",
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("batches-not-warehouse")).toBeVisible(), { timeout: 4000 });
  },
};
