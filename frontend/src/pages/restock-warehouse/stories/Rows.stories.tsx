import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { moveTheClock } from "../../../../.storybook/heldClock";
import { routedPage } from "../../../../.storybook/pageStory";
import { restockFixture } from "../../../../.storybook/restockFixtures";
import { resetRestockStub, restockLogByForStory, restockRaisedByForStory, restockStepByForStory } from "../../../../.storybook/restockStub";
import { userClient } from "../../../api/clients";
import { formatUnixDateTime } from "../../../lib/datetime";
import { userEvent } from "../../../lib/userEventStory";
import { RestockWarehousePage } from "../index";
import { WAREHOUSE_META, loaded } from "./kit";

// RESTOCK WAREHOUSE — the screen's own rules and what a row shows — who and when, the courier, its products.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/List/Rows",
  ...WAREHOUSE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE SCREEN RULES (the-warehouse-restock-list-follows-the-screen-rules) — the page names itself
// (the-desktop-shell-has-no-top-bar); the queue's figures are the card strip, the count leading
// (a-list-summary-is-the-order-lists-card-strip); the picked tab is bold (a-selected-tab-is-bold); a row's date is short,
// with its time (a-table-date-is-short-and-every-time-is-wib); the pager is on screen on one page
// (the-pager-is-always-on-screen).
export const TheScreenRules: Story = {
  name: "Screen rules",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByRole("heading", { name: "Restocks" })).toBeVisible();
    await expect(canvas.getByTestId("restock-inbound-summary")).toBeVisible();
    await expect(canvas.getByTestId("restock-stat-restocks")).toHaveAttribute("data-emphasis", "true");
    await expect(getComputedStyle(canvas.getByTestId("restock-tab-all")).fontWeight).toBe("700");
    await expect(canvas.getByTestId("restock-inbound-pager")).toBeVisible();
  },
};

// What a colour resolves to, as the browser writes a background (rgb…) — a probe that is gone again at once.
const colourOf = (css: string) => {
  const probe = document.createElement("div");
  probe.style.backgroundColor = css;
  document.body.append(probe);
  const colour = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return colour;
};

// A ROW THAT OPENS ITS RESTOCK LIGHTS UP under the pointer (owner, 2026-12-16, a-row-that-opens-its-record-lights-up) —
// every cell in bg.muted, only that row. Driven by `data-hover`, which Chakra's `_hover` honours — a synthetic pointer
// sets no CSS `:hover`.
export const ARowLightsUp: Story = {
  name: "Row lights up",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const row = canvas.getByTestId("restock-row-501");
    const cells = within(row).getAllByRole("cell");
    const muted = colourOf("var(--chakra-colors-bg-muted)");

    await expect(getComputedStyle(cells[1]!).backgroundColor).not.toBe(muted);
    await expect(getComputedStyle(row).cursor).toBe("pointer");
    row.setAttribute("data-hover", "");
    await waitFor(() => {
      for (const cell of cells) expect(getComputedStyle(cell).backgroundColor).toBe(muted);
    });
    // Only that row.
    const other = within(canvas.getByTestId("restock-row-502")).getAllByRole("cell")[1]!;
    await expect(getComputedStyle(other).backgroundColor).not.toBe(muted);
    row.removeAttribute("data-hover");
  },
};

// The courier is a shipment channel, named.
export const TheCourierIsNamed: Story = {
  name: "Courier named",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const row = canvas.getByTestId("restock-row-501");
    await waitFor(() => expect(within(row).getByTestId("shipment-channel-badge-jne")).toHaveTextContent("JNE"));
    await expect(row).toHaveTextContent("JNE0123456789");
  },
};

// WHO AND WHEN (the-inbound-row-says-who-and-when) — Dari is the team, its name over its code; Dibuat and Tiba are their own
// columns, short and with the time, each naming who did it; Tiba is a dash until the box is at the door.
export const TheRowSaysWhoAndWhen: Story = {
  name: "Who and when",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const table = within(canvas.getByTestId("restock-inbound-table"));
    const heads = table.getAllByRole("columnheader").map((h) => h.textContent);

    // The first column is the ticks' — its head is the box that ticks the page (the-list-prints-the-ticked-restocks). The
    // number's heading is only spoken (the-restock-number-has-no-heading). The restock's tags after its status (#87).
    await expect(table.getByRole("columnheader", { name: "Restock" })).toBeInTheDocument();
    await expect(heads).toEqual(["", "", "From", "Shipment", "Order ID", "Products", "Status", "Tags", "Created", "Arrived", "Actions"]);
    await expect(canvas.getByTestId("restock-open-501")).toHaveTextContent(/^#501$/);
    const from = canvas.getByTestId("restock-from-501");
    await expect(from).toHaveTextContent("Toko Melati");
    await expect(from.querySelector("button, svg")).toBeNull();
    await expect(from).not.toContainElement(canvas.getByTestId("restock-created-by-501"));
    await waitFor(() => expect(canvas.getByTestId("restock-created-by-501")).toHaveTextContent(/^by /));
    // The table cell's short date — the year only past 6 months (a-table-date-is-short-and-every-time-is-wib, #397).
    // 501 was created two days before the fixtures LOADED (restockFixtures' `daysAgo`, dated before any beforeEach, so a
    // held clock cannot reach it): under the old line it carried its year on 1–2 Jan (#393), so the year stays allowed.
    await expect(canvas.getByTestId("restock-created-501-when")).toHaveTextContent(/^\d{1,2} \w{3}( \d{4})? \d{2}:\d{2}$/);
    await expect(canvas.getByTestId("restock-arrived-501")).toHaveTextContent("—");
    await expect(canvas.getByTestId("restock-arrived-502")).toHaveTextContent(/\d{2}:\d{2}/);
    await waitFor(() => expect(canvas.getByTestId("restock-arrived-502-by")).toHaveTextContent("by Budi Santoso"));
  },
};

// THE ROW'S STEP IS FILLED (the-restock-rows-step-is-filled) — Set Arrived, Accept: the main tone, found at a glance.
export const TheStepIsFilled: Story = {
  name: "The step is filled",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const filled = colourOf("var(--chakra-colors-brand-solid)");

    for (const id of ["restock-action-sign-501", "restock-action-accept-502"]) {
      await expect(getComputedStyle(canvas.getByTestId(id)).backgroundColor).toBe(filled);
    }
  },
};

// THE PRODUCTS DIALOG LISTS THEM AS THE RESTOCK'S OWN PAGE DOES (the-restock-list-product-dialog-shows-pictures) — each
// with its picture, its name, its SKU to copy, and how many; still no price, this list's rule.
export const TheProductsDialogShowsPictures: Story = {
  name: "Products dialog — with pictures",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(within(canvas.getByTestId("restock-row-501")).getByTestId("restock-items-more"));
    const list = await screen.findByTestId("restock-items", {}, { timeout: 3000 });
    await waitFor(() => expect(list).toBeVisible());

    const coffee = within(list).getByTestId("product-list-item-71");
    await expect(coffee).toHaveTextContent("Kopi Arabika 250g");
    await expect(within(coffee).getByTestId("product-list-item-sku-71")).toHaveTextContent("SKU-KOPI-250");
    await expect(within(list).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Name", "Qty"]);
    await expect(list).not.toHaveTextContent("Rp");
  },
};

// "+N MORE" STARTS AT THE TEXT'S LEFT EDGE (owner) — not centred in the cell.
export const TheMoreProductsLineStartsAtTheLeft: Story = {
  name: "+N more at the left",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const more = within(canvas.getByTestId("restock-row-501")).getByTestId("restock-items-more");
    const summary = more.parentElement!.firstElementChild as HTMLElement;

    await expect(Math.abs(more.getBoundingClientRect().left - summary.getBoundingClientRect().left)).toBeLessThan(1);
  },
};

// RAISED BY ROOT FROM OUTSIDE (an-override-shows-a-platform-badge): Fajar, a Root, raised 501 inside Toko Melati — the
// warehouse's From cell names him under the team with the "by Root team" badge. No other row carries one.
const raisedByRoot = () => {
  restockRaisedByForStory(501n, 66n);
  restockLogByForStory(501n, 1n, 66n, true);
};

export const RaisedByRootFromOutside: Story = {
  name: "Raised by Root from outside",
  beforeEach: raisedByRoot,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const created = canvas.getByTestId("restock-created-by-501");

    await waitFor(() => expect(created).toHaveTextContent("by Fajar Nugroho"));
    await expect(within(created).getByTestId("root-team-badge")).toHaveTextContent("by Root team");
    await expect(within(canvas.getByTestId("restock-inbound-table")).getAllByTestId("root-team-badge")).toHaveLength(1);
  },
};

export const MobileRaisedByRootFromOutside: Story = {
  name: "Raised by Root from outside (phone)",
  globals: { viewport: { value: "mobile2" } },
  beforeEach: raisedByRoot,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const created = await canvas.findByTestId("restock-created-by-501");

    await waitFor(() => expect(created).toHaveTextContent("Fajar Nugroho"));
    await expect(within(created).getByTestId("root-team-badge")).toBeVisible();
    await expect(within(canvas.getByTestId("restock-inbound-table")).getAllByTestId("root-team-badge")).toHaveLength(1);
  },
};

// SIGNED FOR BY ROOT FROM OUTSIDE (an-override-shows-a-platform-badge): Fajar, a Root, signed for 502 at Gudang Pusat,
// which he is not in — its Arrived cell names him with the "by Root team" badge, read from the arrive's own trail row
// (not the edit Ani made after it). Ani's create on the same row stays plain: the badge is that one step's.
const signedByRoot = () => {
  restockStepByForStory(502n, "arrived", 66n);
  restockLogByForStory(502n, 2n, 66n, true);
};

export const ArrivedByRootFromOutside: Story = {
  name: "Arrived by Root from outside",
  beforeEach: signedByRoot,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const arrived = canvas.getByTestId("restock-arrived-502-by");

    await waitFor(() => expect(arrived).toHaveTextContent("by Fajar Nugroho"));
    await expect(within(arrived).getByTestId("root-team-badge")).toHaveTextContent("by Root team");
    await expect(within(canvas.getByTestId("restock-inbound-table")).getAllByTestId("root-team-badge")).toHaveLength(1);
    await expect(within(canvas.getByTestId("restock-created-by-502")).queryByTestId("root-team-badge")).toBeNull();
  },
};

// A phone block's Arrived line says only WHEN — it names nobody, so it carries no badge; who signed is the detail's
// timeline, a tap away.
export const MobileArrivedByRootFromOutside: Story = {
  name: "Arrived by Root from outside (phone)",
  globals: { viewport: { value: "mobile2" } },
  beforeEach: signedByRoot,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const arrived = await canvas.findByTestId("restock-arrived-502");

    await expect(arrived).toHaveTextContent("Arrived");
    await expect(arrived).not.toHaveTextContent("Fajar");
    await expect(within(canvas.getByTestId("restock-inbound-table")).queryAllByTestId("root-team-badge")).toHaveLength(0);
  },
};

// THE FIRST ROWS ARRIVE NAMED (#133) — the list reads no people of its own any more (the page names them in one read with
// its person filter's), and its first rows wait for that read: never a beat of "User #61" before the name.
export const TheFirstRowsArriveNamed: Story = {
  name: "First rows arrive named",
  // The people answer late — a row drawn before them would say "User #61" for that long.
  beforeEach: () => {
    const named = userClient.userByIDs.bind(userClient);
    const spy = spyOn(userClient, "userByIDs").mockImplementation((async (...args: Parameters<typeof named>) => {
      await new Promise((resolve) => setTimeout(resolve, 300));

      return named(...args);
    }) as typeof named);

    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // As the row is drawn — no wait.
    await expect(canvas.getByTestId("restock-created-by-501")).toHaveTextContent("by Ani Rahayu");
    await expect(canvas.getByTestId("restock-arrived-502-by")).toHaveTextContent("by Budi Santoso");
  },
};

// PAST THE 6-MONTH LINE a table date drops its clock for its year (a-table-date-is-short-and-every-time-is-wib, 🔄
// 2026-12-12), and the cell gives the full moment back on hover (#403). Today held at 10:00 WIB on 2 Jan 2027: 502 was
// raised last week, inside the line; 501 in June, past it — so over every date (`?range=all`), past the queue's 7 days.
// restockFixtures dates its rows when its module LOADS, before any held clock — so the two are set here, absolute.
const RAISED_OLD = BigInt(Date.parse("2026-06-14T02:10:00Z") / 1000);
const RAISED_LAST_WEEK = BigInt(Date.parse("2026-12-30T03:00:00Z") / 1000);

const AllDates = routedPage([{ path: "/inventories/restock", element: <RestockWarehousePage /> }], "/inventories/restock?range=all");

/** Raised in June reads `14 Jun 2026`, its full moment on hover; raised last week reads `30 Dec 10:00`, nothing on hover. */
export const AnOldRestockGivesItsClockOnHover: Story = {
  name: "A date past 6 months — its year, the clock on hover",
  render: () => <AllDates />,
  beforeEach: () => {
    const restoreClock = moveTheClock("2027-01-02T03:00:00Z");
    const raised = [restockFixture(501n), restockFixture(502n)];
    const was = raised.map((r) => r.createdAtUnix);
    raised[0]!.createdAtUnix = RAISED_OLD;
    raised[1]!.createdAtUnix = RAISED_LAST_WEEK;
    resetRestockStub();

    return () => {
      raised.forEach((r, i) => (r.createdAtUnix = was[i]!));
      resetRestockStub();
      restoreClock();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const old = canvas.getByTestId("restock-created-501-when");
    await expect(old).toHaveTextContent(/^14 Jun 2026$/);
    await expect(old).toHaveAttribute("title", formatUnixDateTime(RAISED_OLD));
    await expect(formatUnixDateTime(RAISED_OLD)).toMatch(/09:10/);

    const recent = canvas.getByTestId("restock-created-502-when");
    await expect(recent).toHaveTextContent(/^30 Dec 10:00$/);
    await expect(recent).not.toHaveAttribute("title");
  },
};

// THE PRODUCTS DIALOG NAMES ITS RESTOCK IN ITS TITLE (a-product-dialog-is-titled-by-its-record — 🔄 the identity card of
// a-product-dialog-names-its-record): *Products of Restock #501*, no card over the lines.
export const TheProductsDialogNamesItsRestock: Story = {
  name: "Products dialog — names its restock",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(within(canvas.getByTestId("restock-row-501")).getByTestId("restock-items-more"));
    const dialog = await screen.findByTestId("restock-items-dialog", {}, { timeout: 3000 });
    await waitFor(() => expect(dialog).toBeVisible());

    await expect(within(dialog).getByTestId("restock-items-title")).toHaveTextContent(/^Products of Restock #501$/);
    await expect(within(dialog).queryByTestId("restock-items-identity-501")).toBeNull();
    await expect(within(dialog).getByTestId("restock-items")).toBeVisible();
  },
};

const EveryDate = routedPage([{ path: "/inventories/restock", element: <RestockWarehousePage /> }], "/inventories/restock?range=all");

// WHAT THE WAREHOUSE PAID AT THE DOOR sits under the status, grey — "COD" and the amount, its hover saying the warehouse
// paid it; a restock with no such charge draws nothing there (the-door-charge-is-a-grey-badge-under-the-status).
export const TheDoorChargeUnderTheStatus: Story = {
  name: "The door charge under the status",
  render: () => <EveryDate />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const badge = await canvas.findByTestId("restock-door-charge-503", {}, { timeout: 4000 });

    await expect(badge).toHaveTextContent(/^COD Rp 5\.000$/);
    await userEvent.hover(badge);
    await waitFor(() => expect(screen.getByText("Paid by the warehouse")).toBeVisible());
    await expect(canvas.queryByTestId("restock-door-charge-502")).toBeNull();
  },
};
