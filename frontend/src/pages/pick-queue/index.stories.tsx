import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";
import { userEvent } from "../../lib/userEventStory";
import { LIST_META, LIVE, NEW_HERE, rowOf } from "./stories/kit";

// THE WAREHOUSE'S ORDER LIST — /warehouse-orders, laid out as the restock list
// (the-warehouse-list-is-laid-out-as-the-restock-list), live since its gaps were closed
// (the-warehouse-order-list-is-accepted). Default and Mobile sit FIRST, straight under List; its rules are grouped by the part of the screen they are about, one file each in ./stories
// (stories-are-grouped-by-the-part-of-the-screen, the-list-stories-are-in-folders-by-part):
//
//   Access          a selling team turned away; a monitor reads, prints and exports — never moves
//   Bulk Bar        the card from the start; each action counts what it takes; Export every row of the filters
//   BulkForce       Paksa Selesai Dikemas for the ticked orders
//   Change Step     never a plain move to packed, only the pick or forced; back asks a reason; forward runs
//   Filters         the crew's filters, in the URL; the seller narrows; nothing matches says so
//   Find Parcel     a wrong label is not it, the right one is a match
//   Handover        the scanned parcels handed over in one go; per courier; its sounds; its CSV
//   Header          a desktop shows three actions at most — the two scans, Export and Find in the Pile behind ⋯
//   PickStation     the scanned orders gathered for one pick; the table, the summary, the tabs and Input Manual
//   Find in the Pile  the resi written down, crossed off as their labels are scanned
//   Print           Cetak Resi and a row's Print Label land on the print page
//   ReprintLabel    Cetak ulang label on the rows, its filter, the handover refusing it
//   RowActions      a row's ⋯ by its status; the active line
//   Rows            every column's fact, late is loud, copying stays, the #id opens the order, a phone's card, no ⚠
//   Scan Label      one opens, several listed, a cancelled twin skipped, none, only cancelled
//   StatusPopup     the Status cell's boxes
//   Summary         the cards: what is still owed, following the Team filter alone
//   Tabs            the warehouse's steps, then Dibatalkan; no Retur — a return is under Semua
//                   (Receive a Return is Retur's: Pages/Warehouse/ReturnsPage/Receive Return)
//   TagEdit         an order's tags edited from its cell and its ⋯
//   Tags            the order's tags on the rows and their filter
//   Ticks           a click on a row, a range from Shift, a tap on a phone's card
//
// Default and Mobile are LIVE (the-list-story-is-live) — the real pages behind the list, every move kept; the part
// files land on markers and check a move was sent.

const meta = {
  title: "Pages/Warehouse/Orders/List",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * LIVE (the-list-story-is-live): every page the list opens is the real one and every move stays — confirm an order, scan
 * its resi into *Pindai untuk Kemas* (or type it in *Input Manual*), *Ambil*, scan its goods (103 and 104: KPH-M), *Selesai
 * dikemas*: it is in that tab once the pick closes.
 */
export const Default: Story = {
  ...LIVE,
  play: async ({ canvasElement }) => {
    for (const o of NEW_HERE) {
      await rowOf(canvasElement, o.id);
    }
    // The growing pager, on screen on one page too (every-list-pages-with-the-growing-pager).
    await expect(within(canvasElement).getByTestId("pick-queue-pager")).toBeInTheDocument();
  },
};

/**
 * A PHONE (every-page-has-a-mobile-story) — the header stays one row: the title, then Pindai untuk Kemas as its own icon —
 * pinned, the crew's action on almost every order (scan-label-stays-an-icon-on-a-phone) — and one ⋯ holding Export (export-is-a-header-action), Scan Handover and Find in the Pile
 * by name (a-phone-header-action-is-an-icon). Receive a Return is Retur's (returns-are-handled-by-retur-not-the-order-list).
 */
export const Mobile: Story = {
  ...LIVE,
  name: "Mobile",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    // The runner's canvas decides the shell: on a desktop-width canvas it is a labelled button, not an icon.
    const scan = canvas.getByTestId("warehouse-orders-pick-station");
    if (!scan.hasAttribute("aria-label")) {
      await expect(scan).toHaveTextContent("Scan to Pack");
      return;
    }
    const menu = canvas.getByTestId("warehouse-orders-actions");

    const title = canvas.getByRole("heading", { name: "Orders" });
    const centre = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      return r.top + r.height / 2;
    };
    await expect(Math.abs(centre(title) - centre(menu))).toBeLessThan(8);

    // An icon on the title's row, named for a screen reader — not a line of the menu.
    await expect(scan).toHaveAttribute("aria-label", "Scan to Pack");
    await expect(Math.abs(centre(title) - centre(scan))).toBeLessThan(8);

    await userEvent.click(menu);
    for (const [id, name] of [
      ["pick-queue-bulk-export", "Export All"],
      ["warehouse-orders-handover", "Scan to Hand Over"],
      ["warehouse-orders-pile", "Find in the Pile"],
    ] as const) {
      const item = await screen.findByTestId(id);
      await waitFor(() => expect(item).toBeVisible());
      await expect(item).toHaveTextContent(name);
    }
    await expect(screen.queryByTestId("pick-queue-receive")).toBeNull();
  },
};
