import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { besideTheOpenSidebar } from "../../../../.storybook/pageStory";
import { escapeFrom } from "../../../components/chrome/layerStory";
import { boxCardsCarryIconsAndBoldFigures, boxFiguresSayTheirTone } from "../../../features/inventory/boxStatStory";
import { kirimanPlacement } from "../../../features/restock/storyLayout";
import { userEvent } from "../../../lib/userEventStory";
import { At502, At503, WAREHOUSE_DETAIL_META, loaded, placesOf } from "./kit";
import { restockProblemNoteForStory, withoutDoorPhotosForStory } from "../../../../.storybook/restockStub";
import { RestockProblemType } from "../../../gen/warehouse/inventory/v1/restock_request_pb";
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

// A LINE'S NOTE: THE HOVER SAYS IT, A CLICK OPENS IT (owner, 2026-12-16, a-line-notes-icon-opens-a-popover) — 502's
// line 71 carries the selling team's word on its 12. Hovering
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

// THE BROKEN UNITS' PHOTO (the-detail-pages-show-the-broken-photo) — 503's rice: a thumbnail on the left of the broken
// units' card, under the line (a-lines-problems-are-a-note-row-under-it), that opens the photo whole — the one this
// warehouse kept at Terima, its own link (RestockDoorPhotos), no mark. The tea, nothing broken, has none.
export const TheBrokenCountShowsItsPhoto: Story = {
  name: "Broken photo",
  render: () => <At503 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const card = canvas.getByTestId("restock-detail-broken-74-detail");
    const open = await within(card).findByTestId("restock-detail-broken-photo-74-open", {}, { timeout: 4000 });
    await expect(within(card).queryByTestId("not-implemented-brokenPhoto")).toBeNull();
    // On the left, the note beside it — and the count's cell holds the count alone.
    await expect(open.getBoundingClientRect().right).toBeLessThanOrEqual(
      canvas.getByTestId("restock-detail-broken-74-note").getBoundingClientRect().left,
    );
    await expect(within(canvas.getByTestId("restock-detail-broken-74")).queryByRole("img")).toBeNull();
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

// A RESTOCK THAT KEPT NO PHOTO SHOWS NONE — and asks for none: the broken units' card holds an icon where the photo would
// be (owner, 2026-12-17, a-lines-problems-are-a-note-row-under-it), the
// charge has no slip under it, and the page never calls RestockDoorPhotos.
export const NoKeptPhotoShowsNone: Story = {
  name: "No photo kept",
  render: () => <At503 />,
  beforeEach: () => withoutDoorPhotosForStory(503n),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("restock-detail-broken-74")).toHaveTextContent(/^2$/);
    const card = canvas.getByTestId("restock-detail-broken-74-detail");
    await expect(within(card).queryByTestId("restock-detail-broken-photo-74")).toBeNull();
    const icon = within(card).getByTestId("restock-detail-broken-74-no-photo");
    await expect(icon).toHaveAccessibleName("No photo");
    await expect(icon.querySelector("svg")).not.toBeNull();
    // In the photo's place, on the left of the note.
    await expect(icon.getBoundingClientRect().right).toBeLessThanOrEqual(
      canvas.getByTestId("restock-detail-broken-74-note").getBoundingClientRect().left,
    );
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

    await waitFor(() => expect(placesOf(canvasElement, 74)).toBe("A-01-1 (5), B-02-1 (2)"));
    await expect(placesOf(canvasElement, 72)).toBe("A-01-2 (20)");
  },
};

// THE STATISTICS LEAD THE BOX (owner, the-restock-page-leads-with-the-box) — 503: 2 products,
// 30 pcs ordered; 29 came, 27 good, 2 broken, 1 short. Under each of the four, its share of the 30 ordered and what it is a
// share of (owner, 2026-12-17, the-restock-pages-box-cards-say-their-share). Before the count (501) the four read "—",
// not counted yet.
export const TheStatisticsLeadTheBox: Story = {
  name: "Statistics",
  render: () => <At503 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("restock-detail-stat-products")).toHaveTextContent(/Products2.*30 pcs ordered/);
    await expect(canvas.getByTestId("restock-detail-stat-received")).toHaveTextContent(/29 pcs96,7% of 30 ordered$/);
    await expect(canvas.getByTestId("restock-detail-stat-good")).toHaveTextContent(/27 pcs90% of 30 ordered$/);
    await expect(canvas.getByTestId("restock-detail-stat-broken")).toHaveTextContent(/2 pcs6,7% of 30 ordered$/);
    await expect(canvas.getByTestId("restock-detail-stat-missing")).toHaveTextContent(/1 pc3,3% of 30 ordered$/);
    await expect(canvas.getByTestId("restock-detail-stats")).not.toHaveTextContent(/into stock/);
    // Baik green, Rusak red, Kurang amber — each has some (a-box-cards-figure-is-coloured-when-there-is-one).
    await boxFiguresSayTheirTone(canvasElement, "restock-detail", ["good", "broken", "missing"]);
  },
};

// EVERY CARD AN ICON AND THE LARGE, HEAVIER FIGURE (owner, 2026-12-16,
// a-summary-card-carries-an-icon-and-a-bold-figure) — the five box cards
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

// THE BROKEN UNITS HAVE NO RACK (owner,
// a-restocks-broken-units-are-just-broken-for-now) — 503's rice, 2 broken: the Tempat cell names where the GOOD units went
// and nothing more, no *Rusak 2 → rack* under it; the page marks nothing as a sample.
export const TheBrokenUnitsHaveNoRack: Story = {
  name: "Broken, no rack",
  render: () => <At503 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("restock-detail-broken-74-count")).toHaveTextContent("2");
    // The rack codes arrive in their own read, after the lines — the cell is the good units' places, whole and alone.
    await waitFor(() => expect(placesOf(canvasElement, 74)).toBe("A-01-1 (5), B-02-1 (2)"));
    await expect(canvas.getByTestId("restock-detail-placement-74")).toHaveTextContent(/^A-01-1 5B-02-1 2$/);
    await expect(canvas.queryByTestId(/^restock-detail-broken-rack-/)).toBeNull();
    await expect(canvas.queryByTestId("not-implemented-summary")).toBeNull();
    await expect(canvas.queryByTestId(/^not-implemented-/)).toBeNull();
  },
};

// IT FITS BESIDE THE OPEN SIDEBAR (backlog #48) — at 1600px the app's sidebar (258px and its border; open by default,
// the-sidebar-collapses-to-its-icons) left the products column 681px beside the nav and Kiriman's 20rem, and the table
// needed 947: it scrolled sideways and cut Placement. Now no column holds it wider than its words must — the product's name
// gives way, the places wrap, and what went wrong with a line is a row under it whose cards wrap
// (a-lines-problems-are-a-note-row-under-it) — so the table's narrowest is ≈532 and Kiriman stays beside the products
// (the-delivery-card-stacks-when-the-page-is-narrow; ./Layout.stories). A page story has no sidebar of its own, so the
// story stands one of its width beside the page.
export const FitsBesideTheOpenSidebar: Story = {
  name: "Fits beside the open sidebar",
  render: () => <At503 />,
  globals: { viewport: { value: "desktop1600" } },
  decorators: [besideTheOpenSidebar],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(1600);
    await waitFor(() => expect(kirimanPlacement(canvasElement)).toBe("beside"));

    const table = canvas.getByTestId("restock-detail-items");
    const scroller = table.parentElement!;
    await waitFor(() => expect(placesOf(canvasElement, 74)).toBe("A-01-1 (5), B-02-1 (2)"));

    // No sideways scroll…
    await expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth);
    // …and Placement whole inside the table's box, beside the counts.
    const placement = within(table).getByRole("columnheader", { name: "Placement" });
    await expect(placement).toBeVisible();
    await expect(placement.getBoundingClientRect().right).toBeLessThanOrEqual(scroller.getBoundingClientRect().right + 0.5);
    // The worth still whole (backlog #46).
    await expect(canvas.getByTestId("restock-detail-broken-74-value").textContent).toMatch(/^−Rp\s?132\.333,333$/);
  },
};

// WHAT A BROKEN OR MISSING ROW WAS WORTH IS NEVER CUT (backlog #46, the-problem-price-is-filled-by-the-system): the two
// columns are narrow, and their second line used to wrap inside a one-line clamp, so *worth Rp 132.333,333* read as
// *worth Rp…*. The worth's badge stays whole, beside the kind's, in the card under the line.
export const TheWorthIsNeverCut: Story = {
  name: "Broken and missing · the worth is never cut",
  render: () => <At503 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    for (const [id, amount] of [
      ["restock-detail-broken-74-value", "−Rp 132.333,333"],
      ["restock-detail-missing-74-value", "−Rp 66.166,667"],
    ] as const) {
      const value = canvas.getByTestId(id);
      await expect(value).toHaveTextContent(amount);
      // ONE line box, inside its card — nothing wrapped away, nothing clipped.
      await expect(value.getClientRects()).toHaveLength(1);
      const box = value.getBoundingClientRect();
      const card = canvas.getByTestId(id.replace(/-value$/, "-detail")).getBoundingClientRect();
      await expect(box.right).toBeLessThanOrEqual(card.right + 0.5);
      await expect(box.left).toBeGreaterThanOrEqual(card.left - 0.5);
      await expect(box.bottom).toBeLessThanOrEqual(card.bottom + 0.5);
    }
  },
};

// WHAT WENT WRONG, A ROW UNDER THE LINE (owner, 2026-12-17, a-lines-problems-are-a-note-row-under-it) — 503's rice, 2
// broken and 1 short. The Broken and Missing cells
// are their counts alone. Under the line, with no line between the two rows, a card per problem drawn as a note with no
// date and no writer: the broken units' photo on the left, *Karung sobek*, then *Broken 2* red and *−Rp 132.333,333* grey;
// the missing unit's card an icon where a photo would be and *No note* muted, then *Missing 1* amber and its worth. The tea,
// nothing wrong with it, has no such row.
export const AProblemIsANoteRowUnderItsLine: Story = {
  name: "Broken and missing · a note row under the line",
  render: () => <At503 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // The cells: the count, nothing else.
    await expect(canvas.getByTestId("restock-detail-broken-74")).toHaveTextContent(/^2$/);
    await expect(canvas.getByTestId("restock-detail-missing-74")).toHaveTextContent(/^1$/);
    await expect(within(canvas.getByTestId("restock-detail-broken-74")).queryByText(/Rp/)).toBeNull();

    // The row under the line, right after it, and no border between the two.
    const line = canvas.getByTestId("restock-detail-item-74");
    const problems = canvas.getByTestId("restock-detail-problems-74");
    await expect(line.nextElementSibling).toBe(problems);
    for (const td of line.querySelectorAll("td")) {
      await expect(getComputedStyle(td).borderBottomWidth).toBe("0px");
    }
    await expect(getComputedStyle(problems.querySelector("td")!).borderTopWidth).toBe("0px");
    await expect(canvas.queryByTestId("restock-detail-problems-72")).toBeNull();

    // Broken: the photo on the left, the note, and under it the kind and the worth.
    const broken = canvas.getByTestId("restock-detail-broken-74-detail");
    const photo = await within(broken).findByTestId("restock-detail-broken-photo-74-open", {}, { timeout: 4000 });
    const note = within(broken).getByTestId("restock-detail-broken-74-note");
    await expect(note).toHaveTextContent(/^Karung sobek$/);
    await expect(photo.getBoundingClientRect().right).toBeLessThanOrEqual(note.getBoundingClientRect().left);
    const kind = within(broken).getByTestId("restock-detail-broken-74-kind");
    await expect(kind).toHaveTextContent(/^Broken 2$/);
    // A PILL, THE COUNT IN A FILLED CIRCLE (a-problems-count-is-a-pill) — the pill in the tone, pale; the circle in it, full.
    const count = within(kind).getByTestId("restock-detail-broken-74-kind-count");
    await expect(count).toHaveTextContent(/^2$/);
    for (const round of [kind, count]) {
      await expect(parseFloat(getComputedStyle(round).borderTopLeftRadius)).toBeGreaterThanOrEqual(round.offsetHeight / 2 - 1);
    }
    await expect(count.offsetWidth).toBeLessThanOrEqual(count.offsetHeight + 1);
    await expect(getComputedStyle(count).backgroundColor).not.toBe(getComputedStyle(kind).backgroundColor);
    const worth = within(broken).getByTestId("restock-detail-broken-74-value");
    await expect(worth.className).toMatch(/chakra-badge/);
    await expect(worth.textContent?.trim()).toMatch(/^−Rp\s?132\.333,333$/);
    await expect(kind.getBoundingClientRect().top).toBeGreaterThanOrEqual(note.getBoundingClientRect().bottom);
    const middle = (el: HTMLElement) => el.getBoundingClientRect().top + el.offsetHeight / 2;
    await expect(Math.abs(middle(worth) - middle(kind))).toBeLessThan(2);
    // The worth's words on hover.
    await userEvent.hover(worth);
    const brokenHint = await screen.findByTestId("restock-detail-broken-74-value-hint");
    await waitFor(() => expect(brokenHint).toBeVisible());
    await expect(brokenHint).toHaveTextContent(/^Loss on the broken units: Rp\s?132\.333,333$/);
    await userEvent.unhover(worth);
    // Red, as Rusak is; Kurang amber — never the same tone.
    const missingCard = canvas.getByTestId("restock-detail-missing-74-detail");
    const missingKind = within(missingCard).getByTestId("restock-detail-missing-74-kind");
    await expect(missingKind).toHaveTextContent(/^Missing 1$/);
    await expect(getComputedStyle(missingKind).backgroundColor).not.toBe(getComputedStyle(kind).backgroundColor);

    // Missing: no photo — an icon in its place — and no note — *No note*, muted.
    await expect(within(missingCard).getByTestId("restock-detail-missing-74-no-photo")).toHaveAccessibleName("No photo");
    const none = within(missingCard).getByTestId("restock-detail-missing-74-no-note");
    await expect(none).toHaveTextContent(/^No note$/);
    await expect(getComputedStyle(none).color).not.toBe(getComputedStyle(note).color);
    await expect(within(missingCard).queryByTestId("restock-detail-missing-74-note")).toBeNull();
    await expect(within(missingCard).getByTestId("restock-detail-missing-74-value").textContent?.trim()).toMatch(
      /^−Rp\s?66\.166,667$/,
    );
    await userEvent.hover(within(missingCard).getByTestId("restock-detail-missing-74-value"));
    const missingHint = await screen.findByTestId("restock-detail-missing-74-value-hint");
    await waitFor(() => expect(missingHint).toBeVisible());
    await expect(missingHint).toHaveTextContent(/^Loss on the missing units: Rp\s?66\.166,667$/);
    await userEvent.unhover(within(missingCard).getByTestId("restock-detail-missing-74-value"));
  },
};

// THE TABLE ENDS WITH THE CARD (owner, 2026-12-17,
// a-lines-problems-are-a-note-row-under-it) — 503's last row is the tea's line: no line under it. The rice's problem row
// above it keeps its own.
export const TheLastRowDrawsNoLine: Story = {
  name: "Last row · no line under it",
  render: () => <At503 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const rows = canvas.getByTestId("restock-detail-items").querySelectorAll("tbody > tr");
    const last = rows[rows.length - 1];
    for (const td of last.querySelectorAll("td")) {
      await expect(getComputedStyle(td).borderBottomWidth).toBe("0px");
    }
    // Every other row keeps its line — the tea's under the rice's problems.
    const beforeLast = rows[rows.length - 2];
    await expect(getComputedStyle(beforeLast.querySelector("td")!).borderBottomWidth).not.toBe("0px");
  },
};

// THE PLACES, A PILL PER RACK (owner, 2026-12-17,
// the-warehouse-detail-reads-a-problem-in-badges-and-a-place-as-a-pill) — 503's rice: each rack a round grey pill, its units
// in a green circle at its end.
export const APlaceIsAPill: Story = {
  name: "Placement · a pill per rack",
  render: () => <At503 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(placesOf(canvasElement, 74)).toBe("A-01-1 (5), B-02-1 (2)"));
    const pills = within(canvas.getByTestId("restock-detail-placement-74")).getAllByTestId("restock-detail-placement-74-place");
    await expect(pills).toHaveLength(2);
    for (const pill of pills) {
      await expect(parseFloat(getComputedStyle(pill).borderTopLeftRadius)).toBeGreaterThanOrEqual(pill.offsetHeight / 2 - 1);
      const count = within(pill).getByTestId("restock-detail-placement-74-count");
      await expect(count.closest("[data-testid='restock-detail-placement-74-place']")).toBe(pill);
      await expect(parseFloat(getComputedStyle(count).borderTopLeftRadius)).toBeGreaterThanOrEqual(count.offsetHeight / 2 - 1);
      // Green: the good units' tone, a filled circle — never the pill's own grey.
      await expect(getComputedStyle(count).backgroundColor).not.toBe(getComputedStyle(pill).backgroundColor);
      const [r, g, b] = (getComputedStyle(count).backgroundColor.match(/\d+/g) ?? []).map(Number);
      await expect(g).toBeGreaterThan(r);
      await expect(g).toBeGreaterThan(b);
    }
  },
};

// A LONG NOTE IS SHOWN WHOLE — it is the row's to hold now (a-lines-problems-are-a-note-row-under-it), so its words wrap in
// the card and nothing is cut: 503's rice with a 46-character note on its broken units, on the narrowest table — beside the
// open sidebar at 1600 (backlog #48), and still no sideways scroll — and on a phone's block.
const LONG_NOTE = "Karung sobek di dua sisi, beras tumpah sebagian";

const aLongNoteIsWhole = async (canvasElement: HTMLElement) => {
  const canvas = await loaded(canvasElement);
  const note = canvas.getByTestId("restock-detail-broken-74-note");

  await expect(note).toHaveTextContent(LONG_NOTE);
  await expect(note).not.toHaveAttribute("data-cut");
  // Nothing hidden past its box.
  await expect(note.scrollWidth).toBeLessThanOrEqual(note.clientWidth + 0.5);
  await expect(note.scrollHeight).toBeLessThanOrEqual(note.clientHeight + 0.5);
};

export const ALongNoteIsShownWhole: Story = {
  name: "Broken and missing · a long note, whole",
  render: () => <At503 />,
  globals: { viewport: { value: "desktop1600" } },
  decorators: [besideTheOpenSidebar],
  beforeEach: () => restockProblemNoteForStory(503n, 74n, RestockProblemType.BROKEN, LONG_NOTE),
  play: async ({ canvasElement }) => {
    await aLongNoteIsWhole(canvasElement);
    const scroller = within(canvasElement).getByTestId("restock-detail-items").parentElement!;
    await expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth);
  },
};

export const ALongNoteIsShownWholeOnAPhone: Story = {
  name: "Broken and missing · a long note on a phone",
  render: () => <At503 />,
  globals: { viewport: { value: "mobile1" } },
  beforeEach: () => restockProblemNoteForStory(503n, 74n, RestockProblemType.BROKEN, LONG_NOTE),
  play: async ({ canvasElement }) => {
    await aLongNoteIsWhole(canvasElement);
    // The phone's block ends with the same cards, the photo on the left of the note.
    const card = within(canvasElement).getByTestId("restock-detail-broken-74-detail");
    const photo = await within(card).findByTestId("restock-detail-broken-photo-74-open", {}, { timeout: 4000 });
    await expect(photo.getBoundingClientRect().right).toBeLessThanOrEqual(
      within(card).getByTestId("restock-detail-broken-74-note").getBoundingClientRect().left,
    );
    await expect(within(canvasElement).getByTestId("restock-detail-missing-74-no-note")).toHaveTextContent(/^No note$/);
  },
};

// THE PRODUCT'S PICTURE OPENS BIG (a-small-picture-opens-its-preview — owner, again on 2026-12-17) — 503's rice has a
// cover: a click opens it, titled with the product, its SKU
// under it; Esc closes it and leaves the page where it was. The tea has none — its placeholder opens nothing.
export const TheProductPictureOpensBig: Story = {
  name: "Product picture · opens its preview",
  render: () => <At503 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("product-list-item-image-72")).toBeNull();
    await userEvent.click(await canvas.findByTestId("product-list-item-image-74", {}, { timeout: 4000 }));
    const preview = await screen.findByTestId("image-preview");
    await waitFor(() => expect(preview).toBeVisible());
    await expect(preview).toHaveTextContent("Beras Pandan Wangi 5kg");
    await expect(preview).toHaveTextContent("SKU-BERAS-5K");

    await escapeFrom(preview);
    await waitFor(() => expect(screen.queryByTestId("image-preview")).toBeNull());
    await expect(canvas.getByTestId("restock-detail-items")).toBeVisible();
  },
};

// THE SKU IS COPIED BY A CLICK (a-sku-copies-on-a-click) — on the table and on a phone's block alike.
export const TheSkuIsCopied: Story = {
  name: "Product · its SKU copies",
  render: () => <At503 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const sku = within(canvas.getByTestId("restock-detail-item-74")).getByTestId("product-list-item-sku-74");

    await expect(sku).toHaveTextContent("SKU-BERAS-5K");
    await expect(sku).toHaveAccessibleName("Copy: SKU-BERAS-5K");
    await userEvent.click(sku);
    await waitFor(() => expect(sku).toHaveAttribute("data-copied"));
  },
};

export const TheSkuIsCopiedOnAPhone: Story = {
  ...TheSkuIsCopied,
  name: "Phone · its SKU copies",
  globals: { viewport: { value: "mobile1" } },
};

// A PHONE'S COUNTS ARE PILLS (owner, 2026-12-17, a-phones-counts-are-pills) — 503's rice on a phone: *Ordered (10)*
// *Received (9)* *Good (7)*, drawn as its racks
// are: a round grey pill, the figure in a filled circle at its end — grey for what was ordered and what came, green for the
// good units. Before the count (501) only Ordered.
export const APhonesCountsArePills: Story = {
  name: "Phone · the counts are pills",
  render: () => <At503 />,
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const counts = canvas.getByTestId("restock-detail-counts-74");
    for (const [key, label, figure] of [
      ["ordered", "Ordered", "10"],
      ["received", "Received", "9"],
      ["good", "Good", "7"],
    ] as const) {
      const pill = within(counts).getByTestId(`restock-detail-${key}-74-pill`);
      await expect(pill.className).toMatch(/chakra-badge/);
      await expect(pill).toHaveTextContent(`${label} ${figure}`);
      await expect(parseFloat(getComputedStyle(pill).borderTopLeftRadius)).toBeGreaterThanOrEqual(pill.offsetHeight / 2 - 1);
      const circle = within(pill).getByTestId(`restock-detail-${key}-74`);
      await expect(circle).toHaveTextContent(new RegExp(`^${figure}$`));
      await expect(parseFloat(getComputedStyle(circle).borderTopLeftRadius)).toBeGreaterThanOrEqual(circle.offsetHeight / 2 - 1);
      await expect(getComputedStyle(circle).backgroundColor).not.toBe(getComputedStyle(pill).backgroundColor);
    }
    // ONE SIZE WITH THE TABLE'S (owner, 2026-12-17, a-phones-counts-are-pills) — the counts and the racks alike: the circle
    // 20px, the pill no taller than 24, the words the page's small step.
    for (const circle of [
      canvas.getByTestId("restock-detail-ordered-74"),
      ...within(canvas.getByTestId("restock-detail-placement-74")).getAllByTestId("restock-detail-placement-74-count"),
    ]) {
      await expect(circle.offsetHeight).toBe(20);
    }
    await expect(within(counts).getByTestId("restock-detail-ordered-74-pill").offsetHeight).toBeLessThanOrEqual(24);
    await expect(getComputedStyle(within(counts).getByTestId("restock-detail-ordered-74-pill")).fontSize).toBe("13px");
    // Good's circle green — the good units' tone, as the racks' — the other two not.
    const [r, g, b] = (getComputedStyle(canvas.getByTestId("restock-detail-good-74")).backgroundColor.match(/\d+/g) ?? []).map(Number);
    await expect(g).toBeGreaterThan(r);
    await expect(g).toBeGreaterThan(b);
    await expect(getComputedStyle(canvas.getByTestId("restock-detail-ordered-74")).backgroundColor).not.toBe(
      getComputedStyle(canvas.getByTestId("restock-detail-good-74")).backgroundColor,
    );
    // Under the product, wrapping between pills on the narrowest phone and never inside one, nothing past the edge.
    for (const pill of within(counts).getAllByTestId(/-74-pill$/)) {
      await expect(pill.getClientRects()).toHaveLength(1);
    }
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

export const APhonesCountsBeforeTheCount: Story = {
  name: "Phone · the counts are pills, not counted",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const blocks = canvas.getAllByTestId(/^restock-detail-counts-/);
    await expect(blocks.length).toBeGreaterThan(0);
    for (const counts of blocks) {
      await expect(within(counts).getAllByTestId(/-pill$/)).toHaveLength(1);
      await expect(within(counts).getByTestId(/^restock-detail-ordered-\d+-pill$/)).toHaveTextContent(/^Ordered \d+$/);
    }
  },
};
