import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, waitFor, within } from "storybook/test";

import { testsAt } from "../../../../.storybook/testViewport";
import { nextFrame } from "../../../components/chrome/rowMenuStory";
import { userEvent } from "../../../lib/userEventStory";
import { LIST_META, NEW_HERE, rowOf, tick } from "./kit";

// THE WAREHOUSE'S ORDER LIST — which orders are ticked: a click on the row (a-click-on-a-row-ticks-it-and-its-id-opens-it),
// a range from a press of Shift (a-press-of-shift-ticks-a-range), a tap on a phone's card. What is done to them is
// ./BulkBar.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/List/Ticks",
  ...LIST_META,
  globals: testsAt("desktop1440"),
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The ticked rows, in the list's order. */
const tickedIds = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll<HTMLElement>("tr[data-row-id]")]
    .filter((row) => row.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked)
    .map((row) => row.dataset.rowId!);

/** The rows of the range going on, in the list's order. */
const inRange = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll<HTMLElement>("tr[data-range]")].map((row) => row.dataset.rowId!);

const ticksAre = (canvasElement: HTMLElement, ids: string[]) => waitFor(() => expect(tickedIds(canvasElement)).toEqual(ids));

/** The pointer moved onto a row, as a mouse does. */
function pointAt(row: HTMLElement) {
  const { left, top, height } = row.getBoundingClientRect();
  fireEvent.pointerMove(row.querySelector("td")!, { clientX: left + 4, clientY: top + height / 2 });
}

/** Shift pressed and let go — a tap. */
async function tapShift() {
  fireEvent.keyDown(document.body, { key: "Shift" });
  fireEvent.keyUp(document.body, { key: "Shift" });
  await nextFrame();
}

/** Semua, its rows in the order drawn. */
async function atAll(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await rowOf(canvasElement, NEW_HERE[0]!.id);
  await userEvent.click(canvas.getByTestId("pick-tab-all"));
  await rowOf(canvasElement, 106n);
  const rows = [...canvasElement.querySelectorAll<HTMLElement>("tr[data-row-id]")];

  return { rows, ids: rows.map((row) => row.dataset.rowId!) };
}

/** A CLICK ANYWHERE ON THE ROW TICKS IT, and one more lets it go; its order stays closed. */
export const AClickOnTheRowTicksIt: Story = {
  name: "A click on the row ticks it",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const id = NEW_HERE[0]!.id;
    await rowOf(canvasElement, id);

    await userEvent.click(canvas.getByTestId(`pick-queue-qty-${id}`));
    await ticksAre(canvasElement, [String(id)]);
    await userEvent.click(canvas.getByTestId(`pick-queue-qty-${id}`));
    await ticksAre(canvasElement, []);
    await expect(canvas.queryByTestId("at-order-page")).toBeNull();
  },
};

/**
 * A PRESS OF SHIFT STARTS A RANGE on the row under the pointer; pulled, every row it passes is ticked, down or up, and one
 * outline runs round them. Only the range is ticked: what was ticked before goes, and so does a row it is pulled back from.
 * Nothing is held. A click ends it — the ticks stay, the outline goes, and that click opens nothing.
 */
export const APressOfShiftTicksARange: Story = {
  name: "A press of Shift ticks a range",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const { rows, ids } = await atAll(canvasElement);
    await tick(canvasElement, BigInt(ids[5]!));
    await ticksAre(canvasElement, [ids[5]!]);

    pointAt(rows[1]!);
    await tapShift();
    await ticksAre(canvasElement, [ids[1]!]);

    pointAt(rows[3]!);
    await ticksAre(canvasElement, ids.slice(1, 4));
    await expect(inRange(canvasElement)).toEqual(ids.slice(1, 4));
    // Pulled back, and past where it began: the rows it left are ticked no more.
    pointAt(rows[2]!);
    await ticksAre(canvasElement, ids.slice(1, 3));
    pointAt(rows[0]!);
    await ticksAre(canvasElement, ids.slice(0, 2));

    // The click that ends it lands on the #id of the row it was pulled to: the order does not open.
    await userEvent.click(canvas.getByTestId(`pick-queue-open-detail-${ids[0]}`));
    await waitFor(() => expect(inRange(canvasElement)).toEqual([]));
    await expect(tickedIds(canvasElement)).toEqual(ids.slice(0, 2));
    await expect(canvas.queryByTestId("at-order-page")).toBeNull();
    // Over: the pointer ticks nothing more.
    pointAt(rows[4]!);
    await nextFrame();
    await expect(tickedIds(canvasElement)).toEqual(ids.slice(0, 2));
  },
};

/** SHIFT + CLICK runs the range at once, from the topmost row ticked to the row clicked. */
export const ShiftAndClickRunsTheRange: Story = {
  name: "Shift + click — from the topmost tick to here",
  play: async ({ canvasElement }) => {
    const { rows, ids } = await atAll(canvasElement);
    await tick(canvasElement, BigInt(ids[4]!));
    await tick(canvasElement, BigInt(ids[1]!));
    await ticksAre(canvasElement, [ids[1]!, ids[4]!]);

    fireEvent.click(rows[3]!.querySelector("td")!, { shiftKey: true });
    await ticksAre(canvasElement, ids.slice(1, 4));
    await expect(inRange(canvasElement)).toEqual([]);
  },
};

/** A CAPITAL LETTER IN THE SEARCH IS NO RANGE — Shift with another key was not for the table. */
export const ACapitalLetterIsNoRange: Story = {
  name: "Shift typing a capital is no range",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const { rows } = await atAll(canvasElement);
    await userEvent.click(canvas.getByTestId("warehouse-orders-search"));
    pointAt(rows[1]!);

    const search = canvas.getByTestId("warehouse-orders-search");
    fireEvent.keyDown(search, { key: "Shift" });
    fireEvent.keyDown(search, { key: "S", shiftKey: true });
    fireEvent.keyUp(search, { key: "Shift" });
    // Past the time a Shift held alone would have started one.
    await new Promise((r) => setTimeout(r, 200));
    await expect(tickedIds(canvasElement)).toEqual([]);
  },
};

/** A TAB TO LOOK AT — handed over, cancelled: nothing is done to several of its orders, so no box, no card, no tick. */
export const ATabToLookAtHasNoBoxes: Story = {
  name: "Handed over and Cancelled — no boxes, no bulk card",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    await expect(canvas.getByTestId("pick-queue-bulk-bar")).toBeInTheDocument();

    await userEvent.click(canvas.getByTestId("pick-tab-handover"));
    const row = await rowOf(canvasElement, 106n);
    await expect(canvas.queryByTestId("pick-queue-bulk-bar")).toBeNull();
    await expect(row.querySelector('input[type="checkbox"]')).toBeNull();
    await userEvent.click(canvas.getByTestId("pick-queue-qty-106"));
    await expect(canvas.queryByTestId("at-order-page")).toBeNull();

    // Its #id still opens it.
    await userEvent.click(canvas.getByTestId("pick-queue-open-detail-106"));
    await waitFor(() => expect(canvas.getByTestId("at-order-page")).toBeInTheDocument());
  },
};

/**
 * ON A PHONE A TAP PICKS THE CARD (a-phone-card-with-acts-is-held-for-them) and one more lets it go; the line over the cards
 * says how, then takes them all.
 */
export const APhonesTapPicks: Story = {
  name: "Phone — a tap picks the card",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = await rowOf(canvasElement, NEW_HERE[0]!.id);
    await expect(canvas.getByTestId("pick-queue-hold-hint")).toBeVisible();

    await userEvent.click(card);
    await waitFor(() => expect(card).toHaveAttribute("data-picked", "true"));
    await expect(await canvas.findByTestId("pick-queue-bulk-count")).toHaveTextContent("1");
    await userEvent.click(card);
    await waitFor(() => expect(card).not.toHaveAttribute("data-picked"));
    await waitFor(() => expect(canvas.queryByTestId("pick-queue-bulk-bar")).toBeNull());

    // On a tab to look at a tap opens the order: there is nothing to pick it for.
    await userEvent.click(canvas.getByTestId("pick-tab-handover"));
    await userEvent.click(await rowOf(canvasElement, 106n));
    await waitFor(() => expect(canvas.getByTestId("at-order-page")).toBeInTheDocument());
  },
};
