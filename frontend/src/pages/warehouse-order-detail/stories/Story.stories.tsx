import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import { At102, WAREHOUSE_ORDER_DETAIL_META, loaded } from "./kit";

// THE WAREHOUSE'S ORDER PAGE — Catatan and Timeline: what was written about the order, what has happened to it, who did
// it, from which side, and why. The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/Detail/Story",
  ...WAREHOUSE_ORDER_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// EVERY STATUS, NEWEST FIRST — what happened, when, from which side and who, on the seller's rail with its row names, so
// the two ends name an event alike. A note is not a step: it is in Catatan (a-note-is-a-timeline-row).
export const TheTimelineIsNewestFirst: Story = {
  name: "Timeline newest first",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const rail = canvas.getByTestId("warehouse-order-timeline");

    const rows = [...rail.querySelectorAll<HTMLElement>('[data-testid^="order-timeline-"]')];
    await expect(rows.map((row) => row.dataset.testid)).toEqual(["order-timeline-processed", "order-timeline-pending"]);
    await expect(rows[0]).toHaveTextContent("Order confirmed");
    await expect(rows[0]).toHaveTextContent("Warehouse");
    await waitFor(() => expect(rows[0]).toHaveTextContent("Budi Santoso"));
    await expect(rows[1]).toHaveTextContent("Order placed");
    await expect(rows[1]).toHaveTextContent("Seller");
    await expect(rail).not.toHaveTextContent("bubble wrap");
    // Which side, as its badge (owner: *"di timeline gudang dan penjual juga"*).
    await expect(within(rows[0]!).getByTestId("order-side-warehouse")).toHaveTextContent("Warehouse");
    await expect(within(rows[1]!).getByTestId("order-side-selling")).toHaveTextContent("Seller");
  },
};

// A NOTE UNDER A LINE OF ITS OWN, ITS SIDE A BADGE, ITS DAY ON THE RIGHT (owner: *"catatan tidak perlu border left, pakai saja
// border per note, paling atas ada border atas, paling bawah tanpa border bawah"*, *"tanggalnya tidak perlu waktu"*,
// *"gudang dan penjual badge"*, *"tgl right"*) — a line over every note, the first included, none under the last, none down
// the left; Gudang / Penjual as badges; the day alone, at the header's right.
export const ANoteSitsUnderALine: Story = {
  name: "Note lines, badge, day",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const panel = canvas.getByTestId("warehouse-order-notes-panel");
    const notes = within(panel).getAllByTestId("order-note");

    for (const note of notes) {
      await expect(getComputedStyle(note).borderTopWidth).toBe("1px");
      await expect(getComputedStyle(note).borderLeftWidth).toBe("0px");
    }
    await expect(getComputedStyle(notes[notes.length - 1]!).borderBottomWidth).toBe("0px");

    await expect(within(notes[0]!).getByTestId("order-side-warehouse")).toHaveTextContent("Warehouse");
    await expect(within(notes[1]!).getByTestId("order-side-selling")).toHaveTextContent("Seller");

    const day = within(notes[0]!).getByTestId("order-note-date");
    await expect(day).toHaveTextContent(/\d{4}/);
    await expect(day).not.toHaveTextContent(/\d{1,2}[:.]\d{2}/);
    // On the right of the header.
    await expect(Math.round(day.getBoundingClientRect().right)).toBe(Math.round(notes[0]!.getBoundingClientRect().right));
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
    const latest = rail.querySelectorAll<HTMLElement>('[data-testid^="order-timeline-"]')[0]!;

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

    await userEvent.type(within(panel).getByTestId("notes-input"), "Dikemas dobel kardus", { delay: 10 });
    await userEvent.click(within(panel).getByTestId("notes-add"));
    await waitFor(() => expect(notes()[0]).toBe("Dikemas dobel kardus"));
    await expect(within(panel).getAllByTestId("order-note-meta")[0]).toHaveTextContent("Warehouse");
  },
};
