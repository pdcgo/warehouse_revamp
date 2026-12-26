import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { moveTheClock } from "../../../.storybook/heldClock";
import { besideTheOpenSidebar } from "../../../.storybook/pageStory";
import { orderClient } from "../../api/clients";
import { fitsTheScreen } from "../../features/warehouseTransfer/storyPhone";
import i18n from "../../i18n/config";
import { formatUnixDateTime } from "../../lib/datetime";
import { userEvent } from "../../lib/userEventStory";
import {
  ACCEPTED_HERE,
  GOING_ELSEWHERE,
  PHONE,
  RETURNS_META,
  WAITING_HERE,
  counts,
  listedIds,
  noRowOf,
  orderById,
  rowOf,
} from "./stories/kit";

// INVENTARIS › RETUR — the warehouse's real list of returns (the-retur-menu-is-the-warehouses-return-list, accepted as
// drawn in the-retur-list-prototype-is-accepted), on the real OrderList / OrderStat stubs. Gudang Pusat (11), its Admin.
// Default and Mobile lead; the rules are grouped by the part of the screen they are about, one file each in ./stories
// (stories-are-grouped-by-the-part-of-the-screen):
//
//   Rows      its columns, what a row opens — every row → its return page, Terima → the accept page, Kembali ke …, the monitor,
//             Receive a Return
//   Filters   the tabs and filters in the URL, an address reopening the same list, the filters narrowing rows and counts
//   States    the empty tab, nothing matching, the pager, a selling team

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/List",
  ...RETURNS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THE WAITING RETURNS — Gudang Pusat's own and the one its seller sends back to it — newest order first, each with its
 * number, seller, courier + resi, order id, buyer, products, state and since when it waits. Two cards count the waiting ones
 * and those past a week; the tabs count the two states; an order that is no return is not here; no money is shown.
 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    for (const id of WAITING_HERE) await rowOf(canvasElement, id);
    await counts(canvasElement, WAITING_HERE.length, ACCEPTED_HERE.length);
    await expect(canvas.getByTestId("return-list-tab-waiting")).toHaveAttribute("aria-selected", "true");

    // Newest order first, as OrderList answers.
    await waitFor(() => expect(listedIds(canvasElement)).toEqual(WAITING_HERE.map(String)));

    const row = within(canvas.getByTestId("return-list-row-101"));
    const o = orderById(101n);
    await expect(canvas.getByTestId("return-list-order-101")).toHaveTextContent("#101");
    await expect(row.getByText(o.customerName)).toBeInTheDocument();
    await waitFor(() => expect(canvas.getByTestId("return-list-seller-101")).toHaveTextContent("Toko Melati"));
    await expect(row.getByText(o.orderExternalRefId!)).toBeInTheDocument();
    await expect(row.getByText(o.receiptCode)).toBeInTheDocument();
    // What is in it — the order's three lines, 2 + 1 + 1 pieces.
    await waitFor(() => expect(canvas.getByTestId("return-list-items-101")).toHaveTextContent("3 products · 4 pcs"));
    await expect(canvas.getByTestId("return-list-state-101")).toHaveTextContent(/^Waiting$/);
    await expect(canvas.getByTestId("return-list-stat-waiting")).toHaveTextContent(String(WAITING_HERE.length));
    await expect(canvas.getByTestId("return-list-stat-late")).toBeVisible();
    // WHEN IT WAS ASKED — the date the read's date_field (ENTERED_RETURN) fills; never the "—" of a row without it.
    await expect(canvas.getByTestId("return-list-asked-101")).toBeInTheDocument();
    await expect(canvas.queryByTestId("return-list-asked-101-none")).toBeNull();
    // The waiting tab has no Accepted column — nothing on it was accepted.
    await expect(canvas.queryByRole("columnheader", { name: "Accepted" })).toBeNull();

    // An order that is no return (106, shipping) is on the warehouse's order list, never here.
    await noRowOf(canvasElement, 106n);
    await noRowOf(canvasElement, 107n);
    await expect(canvasElement.textContent).not.toMatch(/Rp/);
    await expect(canvas.getByTestId("return-list-pager")).toBeInTheDocument();
  },
};

/**
 * ON A PHONE a return is a block, as a restock's — its number and state, whose it is and who bought it, the courier and its
 * resi with what is in it, the order id, where it goes when not here, since when it waits, and Terima at its foot. Receive a
 * Return is the header's icon, and nothing runs past the 390 px screen.
 */
export const Mobile: Story = {
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const block = await canvas.findByTestId("return-list-block-101", {}, { timeout: 4000 });

    await expect(window.innerWidth).toBe(390);
    await expect(canvas.queryByTestId("return-list-table")).toBeNull();
    await expect(canvas.getByTestId("return-list-blocks")).toBeInTheDocument();
    await expect(within(block).getByTestId("return-list-accept-101")).toBeVisible();
    await expect(within(block).getByTestId("return-list-asked-101")).toHaveTextContent("Waiting since");
    await expect(within(block).getByTestId("return-list-order-101")).toHaveTextContent(/^#101$/);
    await waitFor(() => expect(within(block).getByTestId("return-list-seller-101")).toHaveTextContent(/^Toko Melati$/));
    await expect(within(block).getByTestId("return-list-customer-101")).toHaveTextContent(orderById(101n).customerName);
    for (const id of GOING_ELSEWHERE) {
      await waitFor(() => expect(canvas.getByTestId(`return-list-goes-to-${id}`)).toHaveTextContent(/^Gudang Cabang$/));
      await expect(canvas.queryByTestId(`return-list-accept-${id}`)).toBeNull();
    }
    await expect(canvas.getByTestId("return-list-receive")).toHaveAccessibleName("Receive a Return");
    await fitsTheScreen(canvasElement);

    // Sudah diterima: each block adds when it was accepted, and has no Terima.
    await userEvent.click(canvas.getByTestId("return-list-tab-accepted"));
    const accepted = await rowOf(canvasElement, 111n);
    await waitFor(() => expect(within(accepted).getByTestId("return-list-accepted-111")).toHaveTextContent("Accepted"));
    await noRowOf(canvasElement, 101n);
    await expect(canvas.queryAllByTestId(/^return-list-accept-\d+$/)).toHaveLength(0);
    await fitsTheScreen(canvasElement);
  },
};

/** ON A PHONE, A BLOCK'S TERIMA opens the accept page too — carrying the list's address; the block itself opens its return page. */
export const MobileTerimaOpensTheAcceptPage: Story = {
  name: "Mobile Terima opens the accept page",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const block = await rowOf(canvasElement, 109n);

    await userEvent.click(within(block).getByTestId("return-list-accept-109"));
    await waitFor(() => expect(canvas.getByTestId("at-return-accept")).toHaveTextContent("/inventories/returns/109/accept"));
    await expect(canvas.getByTestId("at-return-accept-from")).toHaveTextContent(/^\/inventories\/returns$/);
  },
};

// A RETURN ASKED FOR PAST THE 6-MONTH LINE drops its clock for its year (a-table-date-is-short-and-every-time-is-wib, 🔄
// 2026-12-12), and the block's line gives the full moment back on hover (#403) — the desktop's cell is the order rows'
// own (DateAgoCell, #397's story). Today held at 10:00 WIB on 2 Jan 2027. The orders are dated when their module loads,
// on the real clock, so the story sets the two it reads itself, as OrderList answers them: 101 was asked for on 14 Jun
// 2026 at 09:10 WIB, past the line; 102 on 30 Dec at 10:00, inside it.
const RETURN_ASKED_IN_JUNE = BigInt(Date.parse("2026-06-14T02:10:00Z") / 1000);
const RETURN_ASKED_LAST_WEEK = BigInt(Date.parse("2026-12-30T03:00:00Z") / 1000);

/** On a phone, June's return reads `14 Jun 2026`, its full moment on hover; last week's `30 Dec 10:00`, nothing on hover. */
export const AnOldReturnGivesItsClockOnHover: Story = {
  name: "A return past 6 months — its year, the clock on hover",
  globals: PHONE,
  beforeEach: () => {
    const realClock = moveTheClock("2027-01-02T03:00:00Z");
    const real = orderClient.orderList;
    const spy = spyOn(orderClient, "orderList").mockImplementation(async (req, options) => {
      const res = await real(req, options);
      for (const it of res.items) {
        if (it.d.case !== "order") continue;
        const orders = it.d.value.mapData;
        if (orders["101"]) orders["101"].dateEnteredAtUnix = RETURN_ASKED_IN_JUNE;
        if (orders["102"]) orders["102"].dateEnteredAtUnix = RETURN_ASKED_LAST_WEEK;
      }

      return res;
    });

    return () => {
      spy.mockRestore();
      realClock();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const old = within(await canvas.findByTestId("return-list-block-101", {}, { timeout: 4000 })).getByTestId("return-list-asked-101");
    await expect(old).toHaveTextContent(/^Waiting since 14 Jun 2026$/);
    await expect(old).toHaveAttribute("title", formatUnixDateTime(RETURN_ASKED_IN_JUNE));
    await expect(formatUnixDateTime(RETURN_ASKED_IN_JUNE)).toMatch(/09:10/);

    const recent = within(canvas.getByTestId("return-list-block-102")).getByTestId("return-list-asked-102");
    await expect(recent).toHaveTextContent(/^Waiting since 30 Dec 10:00$/);
    await expect(recent).not.toHaveAttribute("title");
  },
};

/**
 * AT THE APP'S WIDTH — 1366 px beside the open sidebar, on Semua, the widest view (both date columns, a Terima): the
 * table fits its box in English and in Indonesian.
 */
export const BesideTheSidebar: Story = {
  globals: { viewport: { value: "desktop1366" } },
  decorators: [besideTheOpenSidebar],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 101n);
    await userEvent.click(canvas.getByTestId("return-list-tab-all"));
    await rowOf(canvasElement, 103n);

    const fits = async () => {
      const table = canvas.getByTestId("return-list-table");
      const box = table.parentElement!;
      await waitFor(() => expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth));
    };

    await fits();
    // …and in Indonesian, whose headers are the wider. Left in Indonesian: preview.tsx's beforeEach sets the next story's
    // language from its globals.
    await i18n.changeLanguage("id");
    await waitFor(() => expect(canvas.getByTestId("return-list-tab-all")).toHaveTextContent("Semua"));
    await fits();
  },
};
