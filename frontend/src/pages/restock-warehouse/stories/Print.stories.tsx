import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { marker, markerWithSearch, routedPage } from "../../../../.storybook/pageStory";
import { restockRequestService } from "../../../../.storybook/restockStub";
import { RestockWarehousePage } from "../index";
import { WAREHOUSE_META, loaded } from "./kit";

// RESTOCK WAREHOUSE — TICKED, THEN PRINTED AT ONCE (owner: *"listnya ada cekbox dan bisa cetak sekaligus yang
// dicheck"*, the-list-prints-the-ticked-restocks). The page's stories are grouped by the part of the screen they are
// about (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.
//
// Every date (`?range=all`), so the queue's whole history is on the page: 502 arrived, 503 and 507 accepted — the three
// with labels — and 501, 506 on their way, 504 lost, 505 cancelled, whose boxes are there and disabled.

const AllDates = routedPage(
  [
    { path: "/inventories/restock", element: <RestockWarehousePage /> },
    markerWithSearch("/inventories/restock/labels", "at-restock-labels"),
    marker("/inventories/restock/:requestId", "at-restock-detail"),
  ],
  "/inventories/restock?range=all",
);

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/List/Print",
  ...WAREHOUSE_META,
  component: AllDates,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const box = (canvas: ReturnType<typeof within>, id: string) =>
  canvas.getByTestId(`restock-pick-${id}`).querySelector("input")!;

// Only what has labels can be ticked; ticking opens nothing; two ticked print as one run, in the order ticked.
export const TickAndPrint: Story = {
  name: "Tick and print",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    for (const id of ["502", "503", "507"]) await expect(box(canvas, id)).toBeEnabled();
    for (const id of ["501", "504", "505", "506"]) await expect(box(canvas, id)).toBeDisabled();
    await expect(canvas.queryByTestId("restock-print-picked")).toBeNull();

    await userEvent.click(box(canvas, "503"));
    await userEvent.click(box(canvas, "502"));
    // A tick is not a click on the row — the restock did not open.
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();

    // The count is the card's badge, read against the limit; Cetak Label carries no number of its own.
    await waitFor(() => expect(canvas.getByTestId("restock-bulk-count")).toHaveTextContent(/^2 selected$/));
    await expect(canvas.getByTestId("restock-bulk-of")).toHaveTextContent("of at most 50");
    const print = canvas.getByTestId("restock-print-picked");
    await expect(print).toHaveTextContent(/^Print Labels$/);
    await userEvent.click(print);
    await canvas.findByTestId("at-restock-labels");
    await expect(canvas.getByTestId("location-search")).toHaveTextContent("?ids=503,502");
  },
};

// The header's box ticks every restock on the page that has labels; one un-ticked leaves it a dash; Batalkan Pilihan
// clears them all, and the card is back to its instruction.
export const TickEveryOneOnThePage: Story = {
  name: "Tick all on the page",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const all = canvas.getByTestId("restock-pick-all");

    await userEvent.click(all.querySelector("input")!);
    await waitFor(() => expect(canvas.getByTestId("restock-bulk-count")).toHaveTextContent(/^3 selected$/));
    await expect(all).toHaveAttribute("data-state", "checked");
    await expect(box(canvas, "501")).not.toBeChecked();

    await userEvent.click(box(canvas, "507"));
    await waitFor(() => expect(canvas.getByTestId("restock-bulk-count")).toHaveTextContent(/^2 selected$/));
    await expect(all).toHaveAttribute("data-state", "indeterminate");

    await userEvent.click(canvas.getByTestId("restock-bulk-clear"));
    await waitFor(() => expect(canvas.queryByTestId("restock-print-picked")).toBeNull());
    await expect(all).toHaveAttribute("data-state", "unchecked");
    await expect(canvas.getByTestId("restock-bulk-hint")).toBeVisible();
    await expect(canvas.queryByTestId("restock-bulk-clear")).toBeNull();
  },
};

// AT MOST 50 A PRINT (at-most-fifty-restocks-a-print) — with 50 more boxes at the door, the head's box ticks a page of
// 20, then 20, then only the 10 that fit; every box not ticked is then off, the line under the card says why, and the
// print takes 50.
export const AtMostFifty: Story = {
  name: "At most 50",
  beforeEach: async () => {
    for (let i = 0; i < 50; i++) {
      const { request } = await restockRequestService.restockRequestCreate!(
        {
          teamId: 12n,
          warehouseId: 11n,
          receipt: `JNE-LIMIT-${i}`,
          receiptFile: "",
          shipmentId: 91n,
          invoiceRefId: "",
          financeAccountId: 1301n,
          shipmentCost: 0,
          note: "",
          items: [
            { productId: 71n, productCode: "SKU-KOPI-250", name: "Kopi Arabika 250g", count: 1n, total: 40000, supplierId: 0n, supplierChannelId: 0n, note: "" },
          ],
        } as never,
        {} as never,
      );
      await restockRequestService.restockRequestArrive!({ teamId: 11n, requestId: request!.id } as never, {} as never);
    }
  },
  play: async ({ canvasElement }) => {
    // The newest first: 557 heads page 1 (the 50 are 508–557), and 501 is on page 3.
    const canvas = within(canvasElement);
    await canvas.findByTestId("restock-row-557", {}, { timeout: 4000 });
    const head = () => canvas.getByTestId("restock-pick-all").querySelector("input")!;
    const nextPage = () => userEvent.click(canvas.getByTestId("restock-inbound-pager-next"));

    await userEvent.click(head());
    await waitFor(() => expect(canvas.getByTestId("restock-bulk-count")).toHaveTextContent(/^20 selected$/));
    await nextPage();
    await waitFor(() => expect(head()).not.toBeChecked());
    await userEvent.click(head());
    await waitFor(() => expect(canvas.getByTestId("restock-bulk-count")).toHaveTextContent(/^40 selected$/));
    await nextPage();
    await waitFor(() => expect(head()).not.toBeChecked());
    await userEvent.click(head());
    await waitFor(() => expect(canvas.getByTestId("restock-bulk-count")).toHaveTextContent(/^50 selected$/));

    // Full: what is not ticked cannot be — 507 and 503 on this page — and the line says why.
    await expect(canvas.getByTestId("restock-pick-full")).toHaveTextContent("At most 50 restocks a print");
    await expect(box(canvas, "507")).toBeDisabled();
    await expect(box(canvas, "503")).toBeDisabled();
  },
};

// A PHONE — the box leads each block, and Cetak Label is in the card above them, in words: the card has the room, the
// header no longer holds it.
export const TickOnAPhone: Story = {
  name: "Tick on a phone",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(box(canvas, "502"));
    const print = await canvas.findByTestId("restock-print-picked");
    await expect(print).toHaveTextContent(/^Print Labels$/);
    await expect(canvas.getByTestId("restock-bulk-bar")).toContainElement(print);
    // The card fits a 320px phone — nothing in it runs past its edge.
    const bar = canvas.getByTestId("restock-bulk-bar");
    await expect(bar.scrollWidth).toBeLessThanOrEqual(bar.clientWidth);
    await userEvent.click(print);
    await canvas.findByTestId("at-restock-labels");
    await expect(canvas.getByTestId("location-search")).toHaveTextContent("?ids=502");
  },
};

// THE CARD ABOVE THE TABLE, NOT THE TITLE'S ROW (owner: *"checkbox action seperti di order, actionnya bukan di atas"* and
// *"action cetak tidak perlu muncul di awal"*, the-warehouse-restock-prints-from-the-bulk-card) — the order list's card:
// with nothing ticked an instruction and no button, between the tabs and the table; a tick brings Cetak Label into it,
// and the card keeps its height, so the table under it does not move.
export const TheCardAboveTheTable: Story = {
  name: "The card above the table",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const bar = canvas.getByTestId("restock-bulk-bar");

    // Nothing ticked: the title and the instruction, no button — Cetak Label is not on screen at the start.
    await expect(canvas.getByTestId("restock-bulk-title")).toHaveTextContent("Select restocks to print at once");
    await expect(canvas.getByTestId("restock-bulk-hint")).toHaveTextContent("Arrived or been Accepted");
    await expect(within(bar).queryByRole("button")).toBeNull();
    await expect(canvas.queryByTestId("restock-print-picked")).toBeNull();

    // Between the status tabs and the rows — never in the title's row.
    const follows = (a: Element, b: Element) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    await expect(follows(canvas.getByTestId("restock-tab-all"), bar)).toBe(true);
    await expect(follows(bar, canvas.getByTestId("restock-row-501"))).toBe(true);
    await expect(canvas.getByRole("heading", { name: "Restocks" }).closest("div")).not.toContainElement(bar);

    const before = bar.getBoundingClientRect().height;
    const rowTop = canvas.getByTestId("restock-row-501").getBoundingClientRect().top;
    await userEvent.click(box(canvas, "502"));
    const print = await canvas.findByTestId("restock-print-picked");
    await expect(bar).toContainElement(print);
    await expect(bar.getBoundingClientRect().height).toBe(before);
    await expect(canvas.getByTestId("restock-row-501").getBoundingClientRect().top).toBe(rowTop);
  },
};
