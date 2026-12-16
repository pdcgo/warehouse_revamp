import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { besideTheOpenSidebar } from "../../../../.storybook/pageStory";
import { boxCardsCarryIconsAndBoldFigures, boxFiguresSayTheirTone } from "../../../features/inventory/boxStatStory";
import { kirimanPlacement } from "../../../features/restock/storyLayout";
import { At502, At503, WAREHOUSE_DETAIL_META, loaded } from "./kit";
import { withoutDoorPhotosForStory } from "../../../../.storybook/restockStub";
import { doorPhotoScenario } from "../../../../.storybook/doorPhotoScenario";

// RESTOCK WAREHOUSE DETAIL — the lines as counted — missing, broken with its photo (no rack), where the good units went.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/Detail/Products",
  ...WAREHOUSE_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A LINE'S NOTE: THE HOVER SAYS IT, A CLICK OPENS IT (owner, 2026-12-16: *"catatan di produk klik popover, tooltipsnya
// tetap ada"*, a-line-notes-icon-opens-a-popover) — 502's line 71 carries the selling team's word on its 12. Hovering
// the icon shows the tooltip as before; clicking opens a popover that stays — *Note* and the words — with the tooltip
// shut while it is open; Esc closes it and leaves the page where it was.
export const TheLineNoteOpensOnAClick: Story = {
  name: "Line note — hover a tooltip, click a popover",
  render: () => <At502 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const icon = canvas.getByTestId("restock-detail-line-note-71");
    await expect(icon.tagName).toBe("BUTTON");
    await expect(icon).toHaveAccessibleName(/^Note: extra stock/);

    await userEvent.hover(icon);
    const tip = await screen.findByTestId("restock-detail-line-note-71-text");
    await waitFor(() => expect(tip).toBeVisible());
    await expect(tip).toHaveTextContent("extra stock");

    await userEvent.click(icon);
    const popover = await screen.findByTestId("restock-detail-line-note-71-popover");
    await waitFor(() => expect(popover).toBeVisible());
    await expect(popover).toHaveTextContent(/^Note/);
    await expect(screen.getByTestId("restock-detail-line-note-71-popover-text")).toHaveTextContent("extra stock");
    // The words once — the tooltip shuts while the popover is open.
    await waitFor(() => expect(screen.queryByTestId("restock-detail-line-note-71-text")).toBeNull());

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("restock-detail-line-note-71-popover")).toBeNull());
    await expect(canvas.queryByTestId("at-restock-list")).toBeNull();
  },
};

// THE BROKEN UNITS' PHOTO (the-detail-pages-show-the-broken-photo) — 503's rice: a thumbnail beside the broken count that
// opens the photo whole — the one this warehouse kept at Terima, its own link (RestockDoorPhotos), no mark. The tea,
// nothing broken, has none.
export const TheBrokenCountShowsItsPhoto: Story = {
  name: "Broken photo",
  render: () => <At503 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const cell = canvas.getByTestId("restock-detail-broken-74");
    const open = await within(cell).findByTestId("restock-detail-broken-photo-74-open", {}, { timeout: 4000 });
    await expect(within(cell).queryByTestId("not-implemented-brokenPhoto")).toBeNull();
    await expect(within(open).getByRole("img")).toHaveAttribute(
      "src",
      expect.stringMatching(/^data:image\/svg\+xml.*#doc-restock-503-broken-74$/),
    );
    await expect(canvas.queryByTestId("restock-detail-broken-photo-72")).toBeNull();
    await expect(doorPhotoScenario.calls).toContainEqual({ teamId: 11n, requestId: 503n });

    await userEvent.click(open);
    const whole = await screen.findByTestId("restock-detail-broken-photo-74-dialog");
    await waitFor(() => expect(whole).toBeVisible());
    await expect(within(whole).getByRole("img")).toBeVisible();
  },
};

// A RESTOCK THAT KEPT NO PHOTO SHOWS NONE — and asks for none: the broken count stands alone in its cell, the charge has
// no slip under it, and the page never calls RestockDoorPhotos.
export const NoKeptPhotoShowsNone: Story = {
  name: "No photo kept",
  render: () => <At503 />,
  beforeEach: () => withoutDoorPhotosForStory(503n),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const cell = canvas.getByTestId("restock-detail-broken-74");
    await expect(cell).toHaveTextContent("2");
    await expect(within(cell).queryByTestId("restock-detail-broken-photo-74")).toBeNull();
    await expect(await canvas.findByTestId("restock-detail-courier-charge")).toHaveTextContent("Rp 5.000");
    await expect(canvas.queryByTestId("restock-detail-courier-photo")).toBeNull();
    await expect(doorPhotoScenario.calls).toEqual([]);
  },
};

// The lines as counted: Missing, never Lost (a-short-unit-at-the-door-is-missing), and WHERE the good units went, by
// placement code (there-is-no-unplaced-pile).
export const TheCountAndThePlacements: Story = {
  name: "Count and placements",
  render: () => <At503 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const table = canvas.getByTestId("restock-detail-items");
    await expect(canvas.getByTestId("restock-detail-col-missing")).toHaveTextContent("Missing");
    await expect(within(table).queryByRole("columnheader", { name: /^Lost/ })).toBeNull();
    await expect(canvas.getByTestId("restock-detail-missing-74-count")).toHaveTextContent("1");
    await expect(canvas.getByTestId("restock-detail-broken-74-note")).toHaveTextContent("Karung sobek");

    await waitFor(() => expect(canvas.getByTestId("restock-detail-placement-74")).toHaveTextContent("A-01-1 (5), B-02-1 (2)"));
    await expect(canvas.getByTestId("restock-detail-placement-72")).toHaveTextContent("A-01-2 (20)");
  },
};

// THE STATISTICS LEAD THE BOX (owner: *"di produk kasih statistik"*, the-restock-page-leads-with-the-box) — 503: 2 products,
// 30 pcs ordered; 29 came, 27 good, 2 broken, 1 short. Before the count (501) the four read "—", not counted yet.
export const TheStatisticsLeadTheBox: Story = {
  name: "Statistics",
  render: () => <At503 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("restock-detail-stat-products")).toHaveTextContent(/Products2.*30 pcs ordered/);
    await expect(canvas.getByTestId("restock-detail-stat-received")).toHaveTextContent(/29 pcs.*of 30 ordered/);
    await expect(canvas.getByTestId("restock-detail-stat-good")).toHaveTextContent("27 pcs");
    await expect(canvas.getByTestId("restock-detail-stat-broken")).toHaveTextContent("2 pcs");
    await expect(canvas.getByTestId("restock-detail-stat-missing")).toHaveTextContent("1 pc");
    // Baik green, Rusak red, Kurang amber — each has some (a-box-cards-figure-is-coloured-when-there-is-one).
    await boxFiguresSayTheirTone(canvasElement, "restock-detail", ["good", "broken", "missing"]);
  },
};

// EVERY CARD AN ICON AND THE LARGE, HEAVIER FIGURE (owner, 2026-12-16: *"di detail dan accept restok, summarynya ada icon
// dan lebih bold, kedepannya semua juga begitu"*, a-summary-card-carries-an-icon-and-a-bold-figure) — the five box cards
// of 503, counted.
export const TheStatisticsCarryIconsAndBoldFigures: Story = {
  name: "Statistics · icons and bold figures",
  render: () => <At503 />,
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    await boxCardsCarryIconsAndBoldFigures(canvasElement, "restock-detail");
  },
};

export const TheStatisticsWaitForTheCount: Story = {
  name: "Statistics · not counted",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("restock-detail-stat-received")).toHaveTextContent(/—.*Not counted yet/);
    await expect(canvas.getByTestId("restock-detail-stat-missing")).toHaveTextContent("—");
    // Not counted: the dashes stay plain.
    await boxFiguresSayTheirTone(canvasElement, "restock-detail", []);
  },
};

// THE BROKEN UNITS HAVE NO RACK (owner: *"for now, broken is enough to be broken"*,
// a-restocks-broken-units-are-just-broken-for-now) — 503's rice, 2 broken: the Tempat cell names where the GOOD units went
// and nothing more, no *Rusak 2 → rack* under it; the page marks nothing as a sample.
export const TheBrokenUnitsHaveNoRack: Story = {
  name: "Broken, no rack",
  render: () => <At503 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("restock-detail-broken-74-count")).toHaveTextContent("2");
    // The rack codes arrive in their own read, after the lines — the cell is the good units' places, whole and alone.
    await waitFor(() =>
      expect(canvas.getByTestId("restock-detail-placement-74")).toHaveTextContent(/^A-01-1 \(5\), B-02-1 \(2\)$/),
    );
    await expect(canvas.queryByTestId(/^restock-detail-broken-rack-/)).toBeNull();
    await expect(canvas.queryByTestId("not-implemented-summary")).toBeNull();
    await expect(canvas.queryByTestId(/^not-implemented-/)).toBeNull();
  },
};

// IT FITS BESIDE THE OPEN SIDEBAR (backlog #48) — at 1600px the app's sidebar (258px and its border; open by default,
// the-sidebar-collapses-to-its-icons) leaves the products column 681px beside the nav and Kiriman's 20rem, and the table
// needed 947: it scrolled sideways and cut Placement. Now no column holds it wider than its words must — the product's name
// and the problem's note give way, the places wrap — so nothing scrolls and Placement is on screen. A page story has no
// sidebar of its own, so the story stands one of its width beside the page. At 1600 the area still holds both, so Kiriman
// stays beside the products (the-delivery-card-stacks-when-the-page-is-narrow — narrower, it goes below: ./Layout.stories).

export const FitsBesideTheOpenSidebar: Story = {
  name: "Fits beside the open sidebar",
  render: () => <At503 />,
  globals: { viewport: { value: "desktop1600" } },
  decorators: [besideTheOpenSidebar],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(1600);
    await expect(kirimanPlacement(canvasElement)).toBe("beside");

    const table = canvas.getByTestId("restock-detail-items");
    const scroller = table.parentElement!;
    await waitFor(() => expect(canvas.getByTestId("restock-detail-placement-74")).toHaveTextContent("A-01-1 (5), B-02-1 (2)"));

    // No sideways scroll…
    await expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth);
    // …and Placement whole inside the table's box, beside the counts.
    const placement = within(table).getByRole("columnheader", { name: "Placement" });
    await expect(placement).toBeVisible();
    await expect(placement.getBoundingClientRect().right).toBeLessThanOrEqual(scroller.getBoundingClientRect().right + 0.5);
    // The worth still whole (backlog #46), the note's words still in its tooltip.
    await expect(canvas.getByTestId("restock-detail-broken-74-value")).toHaveTextContent("worth Rp 132.333,333");
    await expect(canvas.getByTestId("restock-detail-broken-74-note").parentElement).toHaveAttribute("title", "Karung sobek");
  },
};

// WHAT A BROKEN OR MISSING ROW WAS WORTH IS NEVER CUT (backlog #46, the-problem-price-is-filled-by-the-system): the two
// columns are narrow, and their second line used to wrap inside a one-line clamp, so *worth Rp 132.333,333* read as
// *worth Rp…*. The worth stays whole on its line — the column fits it; only a long note is cut, its words in the tooltip.
export const TheWorthIsNeverCut: Story = {
  name: "Broken and missing · the worth is never cut",
  render: () => <At503 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    for (const [id, amount] of [
      ["restock-detail-broken-74-value", "worth Rp 132.333,333"],
      ["restock-detail-missing-74-value", "worth Rp 66.166,667"],
    ] as const) {
      const value = canvas.getByTestId(id);
      await expect(value).toHaveTextContent(amount);
      // ONE line box, inside the visible part of its line and of its cell — nothing wrapped away, nothing clipped.
      await expect(value.getClientRects()).toHaveLength(1);
      const box = value.getBoundingClientRect();
      const line = value.parentElement!.getBoundingClientRect();
      const cell = value.closest("td")!.getBoundingClientRect();
      await expect(box.bottom).toBeLessThanOrEqual(line.bottom + 0.5);
      await expect(box.right).toBeLessThanOrEqual(Math.min(line.right, cell.right) + 0.5);
      await expect(box.left).toBeGreaterThanOrEqual(cell.left - 0.5);
    }
    // The note keeps its own words — whole, or cut with its tooltip.
    await expect(canvas.getByTestId("restock-detail-broken-74-note")).toHaveTextContent("Karung sobek");
  },
};
