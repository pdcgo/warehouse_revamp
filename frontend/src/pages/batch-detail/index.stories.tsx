import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { escapeFrom } from "../../components/chrome/layerStory";
import { userEvent } from "../../lib/userEventStory";
import { BATCH_DETAIL_META, loaded } from "./stories/kit";

// BATCH DETAIL — the screen as it opens: Default and Mobile sit FIRST, straight under BatchDetail. The same title also
// holds the folders below. Its rules are grouped by the part of the screen they are about, one file each in ./stories
// (stories-are-grouped-by-the-part-of-the-screen):
//
//   Adjust     Sesuaikan from this batch — the batch and its racks given, the product's places read once
//   Header     the title that sticks, the product as one card, back to the list, not found
//   History    Riwayat — its filters, the kinds as badges, every rack named
//   Info       Dari — a return and its order, a restock
//   Placement  Penempatan — the racks named, the last count a badge, never counted
//   Sections   one page of sections under a nav, how it arrives, its reads side by side

const meta = {
  title: "Pages/Warehouse/Inventories/Batches/Detail",
  ...BATCH_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THE SCREEN RULES (the-batches-follow-the-screen-rules) — the title is the batch's OWN number, where it came from and
 * that it expires soon beside it, Koreksi with its icon; the product and whose it is; the lifecycle as the card strip,
 * Tiba = Rusak + Hilang + Terpakai + Siap; the racks it was put on. The browser tab names the batch by its number
 * (the-browser-tab-names-the-page-and-its-record).
 */
export const Default: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("batch-detail-name")).toHaveTextContent("Batch #5031");
    await tabTitleIs("#5031 · PDC Warehouse");
    await expect(canvas.getByTestId("batch-detail-origin")).toHaveTextContent("Restock");
    await expect(canvas.getByTestId("batch-detail-expiring")).toBeVisible();
    // Where it came from is Info's *From*, as a way there, no resi (a-batch-opens-where-it-came-from).
    await expect(canvas.getByTestId("batch-detail-order")).toHaveTextContent(/^Restock #503$/);
    await expect(canvas.getByTestId("batch-info-panel")).not.toHaveTextContent("SCP5544332211");
    await expect(canvas.getByTestId("batch-detail-back")).toHaveTextContent("");
    await expect(canvas.getByTestId("batch-detail-adjust").querySelector("svg")).not.toBeNull();

    await expect(canvas.getByTestId("batch-detail-arrived")).toHaveTextContent("10");
    await expect(canvas.getByTestId("batch-detail-broken")).toHaveTextContent("2");
    await expect(canvas.getByTestId("batch-detail-lost")).toHaveTextContent("1");
    await expect(canvas.getByTestId("batch-detail-ready")).toHaveTextContent("7");

    // SIAP LEADS, AND EVERY FIGURE SAYS WHAT IT COUNTS (ready-leads-and-each-figure-says-what-it-counts).
    const cards = [...canvas.getByTestId("batch-detail-lifecycle").querySelectorAll<HTMLElement>('[data-testid$="-card"]')];
    await expect(cards.map((el) => el.dataset.testid)).toEqual([
      "batch-detail-ready-card",
      "batch-detail-arrived-card",
      "batch-detail-broken-card",
      "batch-detail-lost-card",
      "batch-detail-used-card",
    ]);
    // WHAT IT IS WORTH, UNDER THE COUNT (tiba-keeps-its-date-in-info) — the Rp the small line under each count, as it
    // always was; Tiba's date is Info's *Arrived at* now, not after its Rp.
    await expect(canvas.getByTestId("batch-detail-ready-amount")).toHaveTextContent(/^Rp/);
    await expect(canvas.getByTestId("batch-detail-ready-amount").getBoundingClientRect().top).toBeGreaterThanOrEqual(
      canvas.getByTestId("batch-detail-ready-card-value").getBoundingClientRect().bottom - 1,
    );
    await expect(canvas.getByTestId("batch-detail-arrived-amount")).toHaveTextContent(/^Rp [\d.]+$/);
    await expect(canvas.getByTestId("batch-detail-arrived-card")).not.toHaveTextContent(/\d{1,2} \w{3} \d{2}:\d{2}/);
    await expect(canvas.getByTestId("batch-info-panel")).toHaveTextContent("Arrived at");
    await expect(canvas.getByTestId("batch-detail-arrived-date")).toHaveTextContent(/\d{1,2} \w{3} \d{2}:\d{2}/);

    // The owner's words for each (*"Siap, stok di rak, bisa untuk transaksi …"*), two lines where a fifth of the row cuts one.
    await expect(canvas.getByTestId("batch-detail-ready-card-note")).toHaveTextContent("Stock on the shelf, available for transactions");
    await expect(canvas.getByTestId("batch-detail-arrived-card-note")).toHaveTextContent("Stock received in this batch");
    await expect(canvas.getByTestId("batch-detail-broken-card-note")).toHaveTextContent("Stock that was damaged");
    await expect(canvas.getByTestId("batch-detail-lost-card-note")).toHaveTextContent("Stock that never arrived or was lost");
    await expect(canvas.getByTestId("batch-detail-used-card-note")).toHaveTextContent(/^Stock already transacted$/);

    await waitFor(() => expect(canvas.getByTestId("batch-detail-shelf-41")).toHaveTextContent("A-01-1"));
    await expect(canvas.getByTestId("batch-detail-shelf-43")).toHaveTextContent("2");

    // THE SKU COPIES (sku-is-copyable).
    await expect(canvas.getByTestId("product-list-item-sku-74")).toHaveTextContent("SKU-BERAS-5K");

    // Whose goods: the small avatar and the name, no type badge (a-team-of-a-known-type-shows-no-badge).
    const owner = await canvas.findByTestId("batch-detail-owner");
    await expect(owner).toHaveTextContent("Toko Melati");
    await expect(owner).not.toHaveTextContent("Selling");
  },
};

// A PHONE (every-page-has-a-mobile-story) — the title's row is one row, Koreksi its icon (a-phone-header-action-is-an-
// icon); the sections' chips stick at the top in place of the nav; nothing runs past the screen's edge.
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("batch-detail-adjust")).toHaveAccessibleName("Adjust");
    await expect(canvas.getByTestId("batch-detail-adjust")).toHaveTextContent("");
    // Penempatan's last count is one word over its badge on a phone.
    await expect(canvas.getByTestId("batch-detail-opname-header")).toHaveTextContent(/^Opname$/);

    // RIWAYAT'S TWO FILTERS OPEN AS DRAWERS FROM THE BOTTOM on a phone (a-phone-filter-opens-from-the-bottom): Kegiatan is a
    // button over a sheet, not a field to type into; the date's panel is a dialog at the screen's foot.
    await expect(canvas.getByTestId("batch-detail-kind").tagName).toBe("BUTTON");
    await userEvent.click(canvas.getByTestId("batch-detail-date"));
    const datePanel = await screen.findByTestId("batch-detail-date-panel");
    await waitFor(() => expect(datePanel).toBeVisible());
    await expect(datePanel).toHaveAttribute("role", "dialog");
    // Esc once the panel hears it (escapeFrom): pressed before its layer armed, the Esc went to the page and the panel
    // stayed open — red under the batched late-frame probe (#409).
    await escapeFrom(datePanel);
    await waitFor(() => expect(screen.queryByTestId("batch-detail-date-panel")).toBeNull());

    // RIWAYAT'S BLOCK LEADS WITH THE RACK (riwayat-on-a-phone-leads-with-the-rack) — its pill on top, the code bold and
    // the name in it on a phone too (the-batch-pages-racks-are-pills), the kind's badge and the day under them.
    const block = (
      await within(canvas.getByTestId("batch-history-panel")).findAllByTestId(/^batch-detail-history-row-\d+$/, {}, { timeout: 4000 })
    )[0]!;
    const place = within(block).getByTestId(/-place$/);
    const pill = within(place).getByTestId(/-rack$/);
    await expect(pill).toHaveTextContent(/^[AB]-0\d-1Aisle [AB] bawah$/);
    await expect(pill).toHaveAttribute("data-rack-code", expect.stringMatching(/^[AB]-0\d-1$/));
    await expect(getComputedStyle(pill.querySelector("span") as HTMLElement).fontWeight).toBe("700");
    // Penempatan's pills keep their names on a phone too.
    await expect(canvas.getByTestId("batch-detail-shelf-rack-41-name")).toHaveTextContent("Aisle A bawah");
    const kind = within(block).getByTestId(/-kind$/);
    await expect(kind).toHaveTextContent("Received");
    await expect(kind.getBoundingClientRect().top).toBeGreaterThan(place.getBoundingClientRect().bottom - 1);

    // NO SECTION NAV ON A PHONE — neither chips nor the column; the title bar alone sticks, at the very top
    // (the-phone-batch-page-has-no-section-chips).
    await expect(canvas.queryByTestId("section-nav-strip")).toBeNull();
    await expect(canvas.queryByTestId("section-nav")).toBeNull();
    window.scrollTo(0, 600);
    const bar = canvas.getByTestId("batch-detail-name-bar");
    await waitFor(() => expect(bar).toHaveAttribute("data-shown", "true"));
    await expect(Math.round(bar.getBoundingClientRect().top)).toBe(0);
    window.scrollTo(0, 0);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

    // Info is the lowest priority, so on a narrow screen it is the LAST section, under Riwayat (info-batch-comes-last).
    const history = canvas.getByTestId("batch-history-panel");
    const info = canvas.getByTestId("batch-info-panel");
    await expect(history.compareDocumentPosition(info) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  },
};
