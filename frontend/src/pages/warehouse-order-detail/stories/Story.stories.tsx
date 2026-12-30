import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { layerHears } from "../../../components/chrome/layerStory";
import { fillIn } from "../../../components/inputs/fillInStory";
import { userEvent } from "../../../lib/userEventStory";
import { At102, WAREHOUSE_ORDER_DETAIL_META, loaded } from "./kit";

// THE WAREHOUSE'S ORDER PAGE — Catatan and Riwayat: what was written about the order, what has happened to it, who did it,
// from which side, and why — the drawing a return's page and Terima Retur share (the-trail-and-the-notes-are-one-drawing). The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/Detail/Story",
  ...WAREHOUSE_ORDER_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The steps the rail draws, top to bottom — the parts inside a step are left out. */
const stepsOf = (rail: HTMLElement) =>
  [...rail.querySelectorAll<HTMLElement>("[data-testid]")].filter((el) =>
    /^(order-timeline-(processed|pending)|warehouse-order-timeline-awaiting)$/.test(el.dataset.testid!),
  );

// EVERY STATUS, NEWEST FIRST — headed by when, who and for which side, then what was done and the move itself; the step the
// building still waits for leads, muted. A note is not a step: it is in Catatan (a-note-is-a-timeline-row). The toggle turns
// the order over.
export const TheTimelineIsNewestFirst: Story = {
  name: "Timeline newest first, and turned over",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const rail = canvas.getByTestId("warehouse-order-timeline");
    const names = () => stepsOf(rail).map((step) => step.dataset.testid);

    await expect(names()).toEqual(["warehouse-order-timeline-awaiting", "order-timeline-processed", "order-timeline-pending"]);
    const [, confirmed, placed] = stepsOf(rail);
    await expect(confirmed).toHaveTextContent("Order confirmed");
    await waitFor(() => expect(within(confirmed!).getByTestId("order-timeline-processed-by")).toHaveTextContent("Budi Santoso"));
    await expect(within(confirmed!).getByTestId("order-timeline-processed-move")).toHaveTextContent(/To confirm.*Picking/);
    await expect(placed).toHaveTextContent("Order placed");
    await expect(rail).not.toHaveTextContent("bubble wrap");
    // Which side, as its badge.
    await expect(within(confirmed!).getByTestId("order-side-warehouse")).toHaveTextContent("Warehouse");
    await expect(within(placed!).getByTestId("order-side-selling")).toHaveTextContent("Seller");

    await userEvent.click(canvas.getByTestId("warehouse-order-timeline-sort"));
    await waitFor(() =>
      expect(names()).toEqual(["order-timeline-pending", "order-timeline-processed", "warehouse-order-timeline-awaiting"]),
    );
  },
};

// A NOTE IS A STEP OF ITS OWN TRAIL — headed by its date and its writer, its words in a grey card with the side's badge under
// them.
export const ANoteIsHeadedByItsDateAndWriter: Story = {
  name: "A note's date, writer, words and side",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const panel = canvas.getByTestId("warehouse-order-notes-panel");
    const notes = within(panel).getAllByTestId("order-note");

    for (const [i, side] of [
      [0, "warehouse"],
      [1, "selling"],
    ] as const) {
      const note = within(notes[i]!);
      const words = note.getByTestId("order-note-text");
      await expect(note.getByTestId(/^order-note-\d+-at$/)).toHaveTextContent(/2026/);
      await waitFor(() => expect(note.getByTestId(/^order-note-\d+-by$/)).toHaveTextContent(/\S/));
      await expect(note.getByTestId(/^order-note-\d+-head$/).getBoundingClientRect().bottom).toBeLessThan(
        words.getBoundingClientRect().top,
      );
      await expect(note.getByTestId(`order-side-${side}`).getBoundingClientRect().top).toBeGreaterThan(
        words.getBoundingClientRect().bottom - 1,
      );
    }
  },
};

// A HAND-BACK NAMES ITS REASON — 102 was confirmed, then sent back to Perlu konfirmasi because the goods were not on the
// rack: the step reads as a hand-back, not a second placement, with the reason the server required.
export const AHandBackNamesItsReason: Story = {
  name: "Hand-back with its reason",
  render: () => <At102 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const rail = canvas.getByTestId("warehouse-order-timeline");
    // The latest that happened — under the step still awaited.
    const latest = stepsOf(rail)[1]!;

    await expect(latest).toHaveTextContent("Handed back");
    await expect(latest).toHaveTextContent("Stok Topi Rajut habis di Rak A — menunggu restock.");
  },
};

// CATATAN — newest first, each with who wrote it and from which side; the warehouse adds one AS ITSELF, and it lands on top.
export const TheWarehouseWritesANote: Story = {
  name: "Add a note",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const panel = canvas.getByTestId("warehouse-order-notes-panel");
    const notes = () => within(panel).getAllByTestId("order-note-text").map((el) => el.textContent);

    await expect(notes()).toEqual([
      "Topi Rajut tinggal 1 di Rak A, sudah kami sisihkan untuk pesanan ini.",
      "Titip bubble wrap tambahan, barang pecah belah.",
    ]);

    await fillIn(within(panel).getByTestId("notes-input"), "Dikemas dobel kardus");
    await userEvent.click(within(panel).getByTestId("notes-add"));
    await waitFor(() => expect(notes()[0]).toBe("Dikemas dobel kardus"));
    await expect(within(within(panel).getAllByTestId("order-note")[0]!).getByTestId("order-side-warehouse")).toBeInTheDocument();
  },
};

// …ON A PHONE Tambah Catatan is held at the foot of the Notes tab and opens a sheet from the bottom.
export const AddANoteOnAPhone: Story = {
  name: "Phone — add a note from the foot",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("warehouse-order-tab-notes"));
    await userEvent.click(await canvas.findByTestId("notes-add-open"));

    const sheet = await screen.findByTestId("notes-add-sheet");
    await layerHears(sheet);
    await waitFor(() => expect(Math.round(sheet.getBoundingClientRect().bottom)).toBe(window.innerHeight));
    await expect(within(sheet).getByTestId("notes-add")).toBeDisabled();
    await fillIn(within(sheet).getByTestId("notes-input"), "Dikemas dobel kardus");
    await userEvent.click(within(sheet).getByTestId("notes-add"));
    await waitFor(() => expect(screen.queryByTestId("notes-add-sheet")).toBeNull());
    await waitFor(() => expect(canvas.getAllByTestId("order-note-text")[0]).toHaveTextContent("Dikemas dobel kardus"));
  },
};
