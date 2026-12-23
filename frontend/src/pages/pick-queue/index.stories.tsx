import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";
import { userEvent } from "../../lib/userEventStory";
import { LIST_META, LIVE, NEW_HERE, rowOf } from "./stories/kit";

// THE WAREHOUSE'S ORDER LIST — /warehouse-orders, the old system's columns
// (`the-warehouse-row-is-the-old-systems-columns`),
// live since its gaps were closed (`the-warehouse-order-list-is-accepted`). Default and Mobile sit FIRST, straight
// under
// List; its rules are grouped by the part of the screen they are about, one file each in ./stories
// (stories-are-grouped-by-the-part-of-the-screen, the-list-stories-are-in-folders-by-part):
//
//   Access          a selling team turned away; a monitor reads, prints and exports — never moves
//   Bulk Bar        the bar from the start; Hand Over takes the packed only; Export the ticked rows
//   Change Step     a row's menu never offers packed, Change Step only Paksa Selesai Dikemas; back asks a reason; forward
//                   runs
//   Filters         the crew's filters, in the URL; the seller narrows; nothing matches says so
//   Find Parcel     a wrong label is not it, the right one is a match
//   Handover        mass and one by one; per courier; several on one label; a cancelled twin skipped
//   Header          a desktop shows three actions at most — the two scans, Export and Find in the Pile behind ⋯
//   Print           Cetak Resi and a row's Print Label land on the print page
//   ReprintLabel    Cetak ulang label on the rows, its filter, the handover refusing it
//   Rows            every column's fact, late is loud, copying stays, a row opens its pick page, no ⚠
//   Scan Label      one opens, several listed, a cancelled twin skipped, none, only cancelled
//   Tabs            the warehouse's steps counted, Dikemas then Selesai dikemas; no Retur — a return is under Semua
//                   (Receive a Return is Retur's: Pages/Warehouse/ReturnsPage/Receive Return)
//   Tags            the order's tags on the rows and their filter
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
 * its resi into *Pindai untuk Kemas*, *Ambil Pesanan*, scan its goods (103 and 104: KPH-M), *Selesai dikemas*: it is in
 * that tab when you come back.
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
 * A PHONE (every-page-has-a-mobile-story) — the header stays one row: the title, the team, then Kemas Pesanan as its own
 * icon — pinned, the crew's action on almost every order (scan-label-stays-an-icon-on-a-phone, its 🔄: the pinned icon is
 * Kemas Pesanan since #182) — and one ⋯ holding Export (export-is-a-header-action), Scan Handover and Find in the Pile
 * by name (a-phone-header-action-is-an-icon). Receive a Return is Retur's (returns-are-handled-by-retur-not-the-order-list).
 */
export const Mobile: Story = {
  ...LIVE,
  name: "Mobile",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    // The runner's canvas decides the shell: on a desktop-width canvas Kemas Pesanan is a labelled button, not an icon.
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

    // Kemas Pesanan is an icon on the title's row, named for a screen reader — not a line of the menu.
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
