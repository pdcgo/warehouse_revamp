import { create } from "@bufbuild/protobuf";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { OrderDraftItemSchema } from "../../../gen/warehouse/selling/v1/order_draft_pb";
import { DraftProductHints } from "../components/DraftProductHints";

// THE DRAFT'S *PRODUK YANG HARUS DIKIRIM* — the scraped lines as a table of three columns, Produk · Jml · Harga, in the
// faded-sand card (owner A, his three columns: `the-draft-hint-is-a-table`). The page story (Header, *From a draft*)
// shows it in the form; these pin the card's own rules on one example each: a pushed draft and a form-saved one, what the
// app could not read, a long title, the phone, and the card in Bahasa.

const line = (id: bigint, externalName: string, quantity: number, unitPrice: number, externalSku = "") =>
  create(OrderDraftItemSchema, { id, externalName, quantity, unitPrice, externalSku });

const pushed = [
  line(2011n, "Kopi Arabika Gayo 250gr Biji Sangrai", 2, 55_000, "SHP-KOPI-250"),
  line(2012n, "Teh Melati Wangi 100 gram", 1, 25_000, "SHP-TEH-100"),
  line(2013n, "Mug Keramik Motif Batik (bonus)", 1, 20_000, "SHP-MUG-01"),
];

const LONG =
  "Kopi Arabika Gayo Premium 250gr Biji Sangrai Medium Roast Single Origin Aceh Tengah — Cocok untuk V60, " +
  "French Press, Espresso dan Tubruk, Kemasan Valve Kedap Udara Gratis Stiker";

const meta = {
  title: "Pages/Selling/Outbound/Orders/Form/DraftHints",
  component: DraftProductHints,
  args: { items: pushed, source: "shopee-ext" },
} satisfies Meta<typeof DraftProductHints>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The table's body rows — the rows a person reads, one per scraped line. */
function rowsOf(canvasElement: HTMLElement): HTMLElement[] {
  return Array.from(canvasElement.querySelectorAll<HTMLElement>('[data-testid^="draft-product-hint-"]'));
}

/** How many lines a cell's text takes on screen — a cell's own box stretches to its row, its text does not. */
function linesOf(cell: HTMLElement): number {
  const range = document.createRange();
  range.selectNodeContents(cell);
  const tops = new Set(Array.from(range.getClientRects(), (r) => Math.round(r.top)));

  return tops.size;
}

// A PUSHED DRAFT — three columns and nothing else: no subtotal, no total row, no SKU (the SKUs above are in the data and
// never on the card). Each scraped line is a row: the title verbatim, the quantity, the unit price in rupiah. The card,
// its title and the *From … — pick our products below* line stay as they were.
export const APushedDraft: Story = {
  name: "Draft hint: a pushed draft",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = canvas.getByTestId("draft-product-hints-table");

    await expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Product", "Qty", "Price"]);
    await expect(table.querySelector("tfoot")).toBeNull();
    await expect(canvas.getByTestId("draft-product-hints")).not.toHaveTextContent(/total|SHP-/i);
    await expect(rowsOf(canvasElement)).toHaveLength(3);

    await expect(canvas.getByTestId("draft-hint-name-0")).toHaveTextContent(/^Kopi Arabika Gayo 250gr Biji Sangrai$/);
    await expect(canvas.getByTestId("draft-hint-qty-0")).toHaveTextContent(/^2$/);
    await expect(canvas.getByTestId("draft-hint-price-0").textContent).toMatch(/^Rp\s?55\.000$/);
    await expect(canvas.getByTestId("draft-hint-price-1").textContent).toMatch(/^Rp\s?25\.000$/);
    // Every row has exactly its three cells.
    for (const row of rowsOf(canvasElement)) {
      await expect(within(row).getAllByRole("cell")).toHaveLength(3);
    }

    await expect(canvas.getByTestId("draft-product-hints")).toHaveTextContent("Products to Send");
    await expect(canvas.getByTestId("draft-product-hints-source")).toHaveTextContent("From shopee-ext — pick our products below");
    // The sand card, its rows transparent on it — the app's table, not a white sheet laid on the slip.
    await expect(getComputedStyle(canvas.getByTestId("draft-product-hints")).backgroundColor).toBe("rgb(251, 247, 239)");
    await expect(getComputedStyle(rowsOf(canvasElement)[0]).backgroundColor).toBe("rgba(0, 0, 0, 0)");
  },
};

// A DRAFT SAVED ON THE FORM — the same table; the line under the title says so in words, never the raw source `manual`.
export const AFormSavedDraft: Story = {
  name: "Draft hint: a form-saved draft",
  args: { items: [line(2031n, "Kopi Arabika Gayo 250gr Biji Sangrai", 1, 55_000)], source: "manual" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("draft-product-hints-source")).toHaveTextContent(
      "From a draft saved on this form — pick our products below",
    );
    await expect(canvas.getByTestId("draft-product-hints")).not.toHaveTextContent("manual");
    await expect(rowsOf(canvasElement)).toHaveLength(1);
    await expect(canvas.getByTestId("draft-hint-qty-0")).toHaveTextContent(/^1$/);
  },
};

// WHAT THE APP COULD NOT READ — said so in its own cell, the row kept and its other cells as read: a line with no
// title, one with no quantity, one with no price. Never a blank, a 0 or an Rp 0 that reads like a value.
export const WhatWasNotRead: Story = {
  name: "Draft hint: an unread title, quantity, price",
  args: {
    items: [line(2041n, "", 1, 30_000), line(2042n, "Teh Melati Wangi 100 gram", 0, 25_000), line(2043n, "Gula Aren 500 g", 3, 0)],
    source: "shopee-ext",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(rowsOf(canvasElement)).toHaveLength(3);

    await expect(canvas.getByTestId("draft-hint-name-0")).toHaveTextContent("(the app read no name)");
    await expect(canvas.getByTestId("draft-hint-qty-0")).toHaveTextContent(/^1$/);
    await expect(canvas.getByTestId("draft-hint-price-0").textContent).toMatch(/^Rp\s?30\.000$/);

    await expect(canvas.getByTestId("draft-hint-name-1")).toHaveTextContent(/^Teh Melati Wangi 100 gram$/);
    await expect(canvas.getByTestId("draft-hint-qty-1")).toHaveTextContent(/^not read$/);
    await expect(canvas.getByTestId("draft-hint-price-1").textContent).toMatch(/^Rp\s?25\.000$/);

    await expect(canvas.getByTestId("draft-hint-qty-2")).toHaveTextContent(/^3$/);
    await expect(canvas.getByTestId("draft-hint-price-2")).toHaveTextContent(/^not read$/);
  },
};

// A LONG TITLE — verbatim and whole, wrapping onto more lines inside its cell: never cut, never an ellipsis, and the
// quantity and price stay on one line each.
export const ALongTitle: Story = {
  name: "Draft hint: a long title wraps",
  args: { items: [line(2051n, LONG, 1, 125_000), line(2052n, "Teh Melati Wangi 100 gram", 2, 25_000)], source: "shopee-ext" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const long = canvas.getByTestId("draft-hint-name-0");
    const short = canvas.getByTestId("draft-hint-name-1");

    await expect(long.textContent).toBe(LONG);
    // More than one line, and nothing hidden past the cell's edge.
    await expect(linesOf(long)).toBeGreaterThan(1);
    await expect(linesOf(short)).toBe(1);
    await expect(long.scrollWidth).toBeLessThanOrEqual(long.clientWidth + 1);
    await expect(getComputedStyle(long).textOverflow).not.toBe("ellipsis");
    // The figures do not wrap.
    await expect(linesOf(canvas.getByTestId("draft-hint-qty-0"))).toBe(1);
    await expect(linesOf(canvas.getByTestId("draft-hint-price-0"))).toBe(1);
  },
};

// ON A PHONE — the same three columns; the table sits in the app's sideways-scrolling box, so a row too wide for the
// screen scrolls inside the card while the page itself never scrolls sideways.
export const OnAPhone: Story = {
  name: "Draft hint: phone",
  globals: { viewport: { value: "mobile2" } },
  args: { items: [line(2061n, LONG, 12, 1_250_000), ...pushed.slice(1)], source: "shopee-ext" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = canvas.getByTestId("draft-product-hints-table");
    const box = table.parentElement as HTMLElement;

    await expect(window.innerWidth).toBeLessThan(500);
    await expect(getComputedStyle(box).overflowX).toBe("auto");
    await expect(within(table).getAllByRole("columnheader")).toHaveLength(3);
    const card = canvas.getByTestId("draft-product-hints").getBoundingClientRect();
    await expect(card.left).toBeGreaterThanOrEqual(0);
    await expect(card.right).toBeLessThanOrEqual(window.innerWidth + 1);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth + 1);
    await expect(canvas.getByTestId("draft-hint-price-0").textContent).toMatch(/^Rp\s?1\.250\.000$/);
  },
};

// IN BAHASA — the card as a seller reads it: *Produk yang Harus Dikirim*, the columns Produk · Jml · Harga, and an
// unread value *tidak terbaca*.
export const InBahasa: Story = {
  name: "Draft hint: Bahasa",
  globals: { locale: "id" },
  args: { items: [...pushed, line(2071n, "Gula Aren 500 g", 0, 0)], source: "shopee-ext" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = canvas.getByTestId("draft-product-hints-table");

    await expect(canvas.getByTestId("draft-product-hints")).toHaveTextContent("Produk yang Harus Dikirim");
    await expect(canvas.getByTestId("draft-product-hints-source")).toHaveTextContent("Dari shopee-ext — pilih produknya di bawah");
    await expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Produk", "Jml", "Harga"]);
    await expect(canvas.getByTestId("draft-hint-qty-3")).toHaveTextContent(/^tidak terbaca$/);
    await expect(canvas.getByTestId("draft-hint-price-3")).toHaveTextContent(/^tidak terbaca$/);
  },
};
