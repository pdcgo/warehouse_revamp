import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { At103, WAREHOUSE_ORDER_DETAIL_META, loaded } from "./kit";

// THE WAREHOUSE'S ORDER PAGE — one page of sections under a nav, Info last, the side column, Pengiriman, how it arrives.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse Order/Detail/Sections",
  ...WAREHOUSE_ORDER_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// ONE PAGE OF SECTIONS, IN THE NAV'S ORDER — none behind a tab; Info, the order's own record, is the lowest and so the
// last (info-is-the-last-section). A nav click jumps there and lights it.
export const OnePageOfSections: Story = {
  name: "One page of sections",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const nav = canvas.getByTestId("section-nav");

    await expect([...nav.querySelectorAll<HTMLElement>("[data-section]")].map((el) => el.dataset.section)).toEqual([
      "items",
      "notes",
      "timeline",
      "shipping",
      "tags",
      "info",
    ]);
    await expect(canvas.queryByRole("tablist")).toBeNull();
    for (const panel of ["items", "notes", "timeline", "shipping", "tags", "info"]) {
      await expect(canvas.getByTestId(`warehouse-order-${panel}-panel`)).toBeInTheDocument();
    }

    await userEvent.click(canvas.getByTestId("section-nav-shipping"));
    await waitFor(
      () => expect(canvas.getByTestId("section-nav-shipping")).toHaveAttribute("aria-current", "location"),
      { timeout: 4000 },
    );
  },
};

// WHERE THERE IS ROOM, THE SHORT CARDS STAND BESIDE THE REST — Barang, Timeline and Pengiriman down the main column;
// Catatan, Tag and Info beside them, as the batch and seller pages do. The page arrives block by block
// (every-page-arrives-in-order); the run asks for reduced motion, so the delay is read, not seen.
export const TheSideColumn: Story = {
  name: "Side column",
  globals: { viewport: { value: "desktop1600" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const items = canvas.getByTestId("warehouse-order-items-panel").getBoundingClientRect();
    const notes = canvas.getByTestId("warehouse-order-notes-panel").getBoundingClientRect();
    const info = canvas.getByTestId("warehouse-order-info-panel").getBoundingClientRect();

    await expect(notes.left).toBeGreaterThan(items.right - 1);
    await expect(Math.round(notes.top)).toBe(Math.round(items.top));
    await expect(info.left).toBe(notes.left);

    const delay = (part: string) => getComputedStyle(canvas.getByTestId(`warehouse-order-enter-${part}`)).animationDelay;
    await expect(["heading", "items", "timeline", "shipping"].map(delay)).toEqual(["0s", "0.05s", "0.1s", "0.15s"]);
    await expect(getComputedStyle(canvas.getByTestId("warehouse-order-enter-heading")).animationFillMode).toBe("backwards");
  },
};

// PENGIRIMAN — what the crew writes on the parcel and hands over: the courier, the tracking number (copies), the label
// file (opens it), the ship-by, who it goes to, the phone (copies) and the whole address, street to kode pos. Label over
// value (a-detail-info-is-label-over-value).
export const WhereItIsGoing: Story = {
  name: "Shipping",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const shipping = canvas.getByTestId("warehouse-order-shipping");

    await waitFor(() => expect(shipping).toHaveTextContent("JNE"));
    await expect(within(shipping).getByTestId("order-detail-receipt")).toHaveTextContent("resi-101.pdf");
    await expect(within(shipping).getByRole("button", { name: /0812-3456-0001/ })).toBeInTheDocument();
    await expect(shipping).toHaveTextContent("Bu Ani");
    await expect(within(shipping).getByTestId("warehouse-order-address")).toHaveTextContent("Jl. Ir. H. Juanda No. 12");
    await expect(within(shipping).getByTestId("warehouse-order-address")).toHaveTextContent("40135");
  },
};

// A FACT NOBODY RECORDED IS A DASH — 103 has no address and no label file; the field still stands, so "none" never reads
// as "this page does not show it".
export const AnAbsentFactIsADash: Story = {
  name: "Absent facts",
  render: () => <At103 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const shipping = canvas.getByTestId("warehouse-order-shipping");

    await expect(shipping).toHaveTextContent("Address—");
    await expect(within(shipping).queryByTestId("order-detail-receipt")).toBeNull();
  },
};

// INFO — the order's own record: who typed it in, when it was written down, when the buyer ordered, the buyer's username.
export const TheOrdersRecord: Story = {
  name: "Info",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const info = canvas.getByTestId("warehouse-order-info");

    await waitFor(() => expect(info).toHaveTextContent("Eko Prasetyo"));
    for (const label of ["Created by", "Written down", "Ordered on the marketplace", "Buyer username"]) {
      await expect(info).toHaveTextContent(label);
    }
    await expect(info).toHaveTextContent("ani.melati88");
  },
};
