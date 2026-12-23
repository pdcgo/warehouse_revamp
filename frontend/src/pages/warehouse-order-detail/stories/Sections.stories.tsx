import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { type HeldRpc, callsOf, holdRpc } from "../../../../.storybook/holdRpc";
import { inventoryClient, orderClient, productClient, shopClient, teamClient, userClient } from "../../../api/clients";
import { userEvent } from "../../../lib/userEventStory";
import { At103, WAREHOUSE_ORDER_DETAIL_META, loaded } from "./kit";

// THE WAREHOUSE'S ORDER PAGE — one page of sections under a nav, Info last, the side column, Pengiriman, how it arrives.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/Detail/Sections",
  ...WAREHOUSE_ORDER_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// ONE PAGE OF SECTIONS, IN THE NAV'S ORDER — none behind a tab; Info — whose order it is, and its record — right under
// Barang (owner: *"info order di atas tag"*, info-carries-the-subject-above-tag); Catatan above Tag (owner: *"catatan di
// atas tags"*, notes-sit-above-tags); Pengiriman above Timeline (owner: *"pengiriman di atas timeline"*,
// shipping-sits-above-the-timeline). A nav click jumps there and lights it.
export const OnePageOfSections: Story = {
  name: "One page of sections",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const nav = canvas.getByTestId("section-nav");

    await expect([...nav.querySelectorAll<HTMLElement>("[data-section]")].map((el) => el.dataset.section)).toEqual([
      "items",
      "info",
      "notes",
      "tags",
      "shipping",
      "timeline",
    ]);
    await expect(canvas.queryByRole("tablist")).toBeNull();
    for (const panel of ["items", "info", "notes", "tags", "shipping", "timeline"]) {
      await expect(canvas.getByTestId(`warehouse-order-${panel}-panel`)).toBeInTheDocument();
    }
    await expect(canvas.getByTestId("warehouse-order-shipping-panel").getBoundingClientRect().bottom).toBeLessThanOrEqual(
      canvas.getByTestId("warehouse-order-timeline-panel").getBoundingClientRect().top,
    );

    // A section with enough page under it to reach the top line — near the page's end the spy lights the last one,
    // rightly. The racks and the timeline drawn first, so the jump lands on the page at its full height.
    await waitFor(() => expect(canvas.getByTestId("warehouse-order-rack-301-41")).toBeInTheDocument());
    await userEvent.click(canvas.getByTestId("section-nav-timeline"));
    await waitFor(
      () => expect(canvas.getByTestId("section-nav-timeline")).toHaveAttribute("aria-current", "location"),
      { timeout: 4000 },
    );
  },
};

// WHERE THERE IS ROOM, THE SHORT CARDS STAND BESIDE THE REST — Barang, Pengiriman and Timeline down the main column;
// Info, Catatan and Tag beside them — Info on top (info-carries-the-subject-above-tag), Catatan under it and Tag under
// that (notes-sit-above-tags). The page
// arrives block by block (every-page-arrives-in-order); the run asks for reduced motion, so the delay is read, not seen.
export const TheSideColumn: Story = {
  name: "Side column",
  globals: { viewport: { value: "desktop1600" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const items = canvas.getByTestId("warehouse-order-items-panel").getBoundingClientRect();
    const tags = canvas.getByTestId("warehouse-order-tags-panel").getBoundingClientRect();
    const notes = canvas.getByTestId("warehouse-order-notes-panel").getBoundingClientRect();
    const info = canvas.getByTestId("warehouse-order-info-panel").getBoundingClientRect();

    await expect(info.left).toBeGreaterThan(items.right - 1);
    await expect(Math.round(info.top)).toBe(Math.round(items.top));
    await expect(notes.left).toBe(info.left);
    await expect(notes.top).toBeGreaterThan(info.bottom - 1);
    await expect(tags.left).toBe(notes.left);
    await expect(tags.top).toBeGreaterThan(notes.bottom - 1);

    const delay = (part: string) => getComputedStyle(canvas.getByTestId(`warehouse-order-enter-${part}`)).animationDelay;
    await expect(["heading", "items", "shipping", "timeline"].map(delay)).toEqual(["0s", "0.05s", "0.1s", "0.15s"]);
    const shipping = canvas.getByTestId("warehouse-order-shipping-panel").getBoundingClientRect();
    const timeline = canvas.getByTestId("warehouse-order-timeline-panel").getBoundingClientRect();
    await expect(shipping.left).toBe(items.left);
    await expect(shipping.top).toBeGreaterThan(items.bottom - 1);
    await expect(timeline.top).toBeGreaterThan(shipping.bottom - 1);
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
    // The file's name IS the link that opens it — no Open button beside it (owner: *"resi tidak perlu open, buat jadi link
    // saja"*, the-label-file-is-a-link).
    await expect(within(shipping).getByTestId("order-receipt-open")).toHaveTextContent("resi-101.pdf");
    await expect(within(shipping).queryByRole("button", { name: /^Open$/ })).toBeNull();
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

// INFO FOLDS UNDER CREATED BY (owner: *"shop di bawah created by, lalu info bisa collapse, yang dicollapse yang di bawah
// created by"*, info-folds-under-created-by) — the Order ID, the team and the person who typed it in are always there;
// the shop, when it was written down, when the buyer ordered and the buyer's username fold under them, shut on arrival.
// *Show More* opens them, the shop first; *Show Less* folds them again.
export const InfoFolds: Story = {
  name: "Info folds",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const head = canvas.getByTestId("warehouse-order-info-head");
    const more = canvas.getByTestId("warehouse-order-info-more");
    const toggle = canvas.getByTestId("warehouse-order-info-toggle");
    const labels = (el: HTMLElement) =>
      [...el.children].map((fact) => fact.firstElementChild?.textContent).filter(Boolean);

    await waitFor(() => expect(head).toHaveTextContent("Eko Prasetyo"));
    await expect(labels(head)).toEqual(["Order ID", "Team", "Created by"]);
    await expect(more).not.toBeVisible();
    await expect(toggle).toHaveTextContent("Show More");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(toggle);
    await waitFor(() => expect(more).toBeVisible());
    await expect(labels(more)).toEqual(["Shop", "Written down", "Ordered on the marketplace", "Buyer username"]);
    await expect(more).toHaveTextContent("ani.melati88");
    // The shop right under Created by.
    await expect(canvas.getByTestId("warehouse-order-shop").getBoundingClientRect().top).toBeGreaterThan(
      canvas.getByTestId("warehouse-order-typist").getBoundingClientRect().bottom,
    );
    await expect(toggle).toHaveTextContent("Show Less");

    await userEvent.click(toggle);
    await waitFor(() => expect(more).not.toBeVisible());
  },
};

// THE NAMES ARE ASKED WITH THE SHELVES, NOT AFTER THEM (#325, the-speed-audits-old-findings-are-fixed-smallest-first) —
// the shop, the team, the people and the products' pictures need only the order's ids, so they go out the moment
// OrderDetail answers, while StockPickLocations is still out. They waited for it — three deep. The order is asked once,
// and the page still draws once the order AND its shelves are in, never by halves.
let shelvesHeld: HeldRpc | undefined;

export const NamesAskedWithTheShelves: Story = {
  name: "Names asked with the shelves",
  beforeEach: () => {
    // Where the lines were taken from answers late — the names that used to queue behind it go out meanwhile.
    shelvesHeld = holdRpc(inventoryClient, "stockPickLocations");
    const spies = [
      spyOn(orderClient, "orderDetail"),
      spyOn(shopClient, "shopByIds"),
      spyOn(teamClient, "teamByIds"),
      spyOn(userClient, "userByIDs"),
      spyOn(productClient, "productByIds"),
    ];

    return () => {
      shelvesHeld?.restore();
      for (const spy of spies) spy.mockRestore();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Held: the shelves. Asked all the same — the shop, the selling team, the people, the products.
    await waitFor(
      () => {
        expect(callsOf(inventoryClient.stockPickLocations).length).toBeGreaterThan(0);
        expect(callsOf(shopClient.shopByIds).length).toBeGreaterThan(0);
        expect(callsOf(teamClient.teamByIds).length).toBeGreaterThan(0);
        expect(callsOf(userClient.userByIDs).length).toBeGreaterThan(0);
        expect(callsOf(productClient.productByIds).length).toBeGreaterThan(0);
      },
      { timeout: 5000 },
    );
    // ...and the page is not drawn by halves: still its first load's shape.
    await expect(canvas.getByTestId("warehouse-order-loading")).toBeInTheDocument();
    await expect(canvas.queryByTestId("warehouse-order-page")).toBeNull();

    shelvesHeld?.release();
    const page = await loaded(canvasElement);

    // All of it at once: whose order, the racks its lines came off — and the order read once, not again for the names.
    await waitFor(() => expect(page.getByTestId("warehouse-order-seller")).toHaveTextContent("Toko Melati"), {
      timeout: 4000,
    });
    await expect(await page.findByTestId("warehouse-order-rack-301-41")).toHaveTextContent("A-01-1");
    await expect(callsOf(orderClient.orderDetail).length).toBe(1);
  },
};

// NO SCAN CODES ASKED (#329, the-speed-audits-old-findings-are-fixed-smallest-first) — the page draws a Dikonfirmasi
// order's lines and their racks and scans nothing (its goods are scanned on the pick page, which reads the codes itself),
// so ProductCodesByIds is not asked: it was, beside the shelves, for a field nothing read. The page draws only once its
// shelves are in, so by then a read beside them would already have gone out.
export const NoScanCodesAsked: Story = {
  name: "No scan codes asked",
  render: () => <At103 />,
  beforeEach: () => {
    const spies = [spyOn(inventoryClient, "stockPickLocations"), spyOn(productClient, "productCodesByIds")];

    return () => {
      for (const spy of spies) spy.mockRestore();
    };
  },
  play: async ({ canvasElement }) => {
    const page = await loaded(canvasElement);

    // 103, Dikonfirmasi (the fixture's PROCESSED): its one line drawn with the rack it came off.
    await expect(await page.findByTestId("warehouse-order-rack-301-43")).toHaveTextContent("B-02-1");
    await expect(callsOf(inventoryClient.stockPickLocations).length).toBe(1);
    await expect(callsOf(productClient.productCodesByIds).length).toBe(0);
  },
};
