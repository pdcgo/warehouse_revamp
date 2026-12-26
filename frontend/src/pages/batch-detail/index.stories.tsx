import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { withHistoryRecords } from "../../../.storybook/historyRecords";
import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { escapeFrom } from "../../components/chrome/layerStory";
import { marksIn } from "../../components/chrome/searchMarkStory";
import { fillIn } from "../../components/inputs/fillInStory";
import { userEvent } from "../../lib/userEventStory";
import { BATCH_DETAIL_META, loaded } from "./stories/kit";

// BATCH DETAIL — the screen as it opens: Default and Mobile sit FIRST, straight under BatchDetail. The same title also
// holds the folders below. Its rules are grouped by the part of the screen they are about, one file each in ./stories
// (stories-are-grouped-by-the-part-of-the-screen):
//
//   Adjust     Sesuaikan from this batch — the batch and its racks given, the product's places read once
//   Header     the title that sticks, the product as one card, back to the list, not found
//   History    Riwayat — its filters, the kinds as badges, every rack named
//   Info       where it came from, under the title — a return and its order, a restock; Info Batch beside the rest
//   Placement  Penempatan — the racks named, the last count a badge, never counted
//   Sections   one page of sections under a nav, how it arrives, its reads side by side

const meta = {
  title: "Pages/Warehouse/Inventories/Batches/Detail",
  ...BATCH_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THE SCREEN RULES (the-batches-follow-the-screen-rules) — the title is the batch's OWN number, whether any of it is left
 * and that it expires soon beside it, where it came from under it; the product and whose it is; the lifecycle as the card strip,
 * Tiba = Rusak + Hilang + Terpakai + Siap; the racks it was put on. The browser tab names the batch by its number
 * (the-browser-tab-names-the-page-and-its-record).
 */
export const Default: Story = {
  decorators: [withHistoryRecords(), inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("batch-detail-name")).toHaveTextContent("Batch #5031");
    await tabTitleIs("#5031 · PDC Warehouse");
    await expect(canvas.getByTestId("batch-detail-available-5031")).toHaveTextContent("Available");
    await expect(canvas.getByTestId("batch-detail-expiring")).toBeVisible();
    // Where it came from is a way there under the title, no resi (a-batch-opens-where-it-came-from) — Info does not say it
    // again.
    const source = canvas.getByTestId("batch-detail-order");
    await expect(source).toHaveTextContent(/^Restock #503$/);
    await expect(source.getBoundingClientRect().top).toBeGreaterThan(
      canvas.getByTestId("batch-detail-name").getBoundingClientRect().bottom - 1,
    );
    await expect(canvas.getByTestId("batch-info-panel")).not.toHaveTextContent(/Restock|From|SCP5544332211/);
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
    await expect(canvas.getByTestId("batch-detail-arrived-date")).toHaveTextContent("Jun 9, 2026, 10:00 AM");

    // What each one counts, two lines where a fifth of the row cuts one.
    await expect(canvas.getByTestId("batch-detail-ready-card-note")).toHaveTextContent("Stock on the shelf, available for transactions");
    await expect(canvas.getByTestId("batch-detail-arrived-card-note")).toHaveTextContent("Stock received in this batch");
    await expect(canvas.getByTestId("batch-detail-broken-card-note")).toHaveTextContent("Stock that was damaged");
    await expect(canvas.getByTestId("batch-detail-lost-card-note")).toHaveTextContent("Stock that never arrived or was lost");
    await expect(canvas.getByTestId("batch-detail-used-card-note")).toHaveTextContent(/^Stock already transacted$/);

    await waitFor(() => expect(canvas.getByTestId("batch-detail-shelf-41")).toHaveTextContent("A-01-1"));
    await expect(canvas.getByTestId("batch-detail-shelf-43")).toHaveTextContent("2");

    // THE SKU COPIES (sku-is-copyable).
    await expect(canvas.getByTestId("product-list-item-sku-74")).toHaveTextContent("SKU-BERAS-5K");

    // Whose goods: the avatar and the name over the team's code, no type badge (a-team-of-a-known-type-shows-no-badge).
    const owner = await canvas.findByTestId("batch-detail-owner");
    await expect(owner).toHaveTextContent("Toko Melati");
    await expect(canvas.getByTestId("batch-detail-owner-code")).toHaveTextContent("SL-01");
    await expect(owner).not.toHaveTextContent("Selling");
  },
};

/**
 * A PHONE (every-page-has-a-mobile-story, the-phone-batch-page-is-in-tabs) — the title and where it came from, then *Stok*,
 * *Riwayat* and *Info*, one shown at a time; Sesuaikan the bordered button at the foot of the first; nothing runs past the
 * screen's edge.
 */
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  decorators: [withHistoryRecords()],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("batch-detail-order")).toHaveTextContent(/^Restock #503$/);
    // How long is left, beside its number — no day on a phone.
    await expect(canvas.getByTestId("batch-detail-expiring-line")).toHaveTextContent(/^in 20 days$|^20 days left$/);
    const nav = canvas.getByRole("navigation", { name: "Batch sections" });
    await expect([...nav.querySelectorAll("[data-section]")].map((el) => el.getAttribute("data-section"))).toEqual([
      "stock",
      "history",
      "info",
    ]);

    // STOK — the product, its five cards, its racks, and the act at the foot, bordered: an occasional one, not the page's
    // next step.
    const foot = within(canvas.getByTestId("batch-detail-foot"));
    await expect(foot.getByTestId("batch-detail-adjust")).toHaveTextContent("Adjust");
    await expect(getComputedStyle(foot.getByTestId("batch-detail-adjust")).borderTopWidth).toBe("1px");
    await expect(canvas.getByTestId("batch-detail-product-card")).toBeVisible();
    await expect(canvas.getByTestId("batch-detail-lifecycle")).toBeVisible();
    // Siap tall at the left, two of the other four beside it (an-odd-strip-stands-its-lead-tall).
    const at = (id: string) => canvas.getByTestId(`batch-detail-${id}`).getBoundingClientRect();
    await expect(at("ready-card").height).toBeGreaterThan(at("broken-card").height * 1.8);
    // Penempatan's last count is a line of its own under the rack (a-placement-is-a-line-of-a-list), the pills keep their names.
    await waitFor(() => expect(canvas.getByTestId("batch-detail-shelf-rack-41-name")).toHaveTextContent("Aisle A bawah"));
    await expect(at("shelf-opname-41").top).toBeGreaterThanOrEqual(at("shelf-rack-41").bottom);
    await expect(canvas.queryByTestId("batch-history-panel")).toBeNull();
    await expect(canvas.queryByTestId("batch-info-panel")).toBeNull();

    // The title bar alone sticks, at the very top — the tabs scroll away with the title.
    window.scrollTo(0, 600);
    const bar = canvas.getByTestId("batch-detail-name-bar");
    await waitFor(() => expect(bar).toHaveAttribute("data-shown", "true"));
    await expect(Math.round(bar.getBoundingClientRect().top)).toBe(0);
    window.scrollTo(0, 0);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/**
 * RIWAYAT ON A PHONE — its two filters one under the other, each opening a drawer from the bottom
 * (a-phone-filter-opens-from-the-bottom): Kegiatan is a button over a sheet, not a field to type into; the date's panel is a
 * dialog at the screen's foot. Each block leads with the rack (riwayat-on-a-phone-leads-with-the-rack), its pill on top, the
 * kind's badge and the day under it. The act is Stok's: no foot here.
 */
export const MobileHistory: Story = {
  name: "Mobile · History",
  globals: { viewport: { value: "mobile1" } },
  decorators: [withHistoryRecords()],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("batch-detail-tab-history"));

    const panel = within(await canvas.findByTestId("batch-history-panel"));
    await expect(canvas.queryByTestId("batch-detail-foot")).toBeNull();
    await expect(panel.getByTestId("batch-detail-kind").tagName).toBe("BUTTON");
    await expect(panel.getByTestId("batch-detail-date").getBoundingClientRect().top).toBeGreaterThan(
      panel.getByTestId("batch-detail-kind").getBoundingClientRect().bottom,
    );
    await userEvent.click(panel.getByTestId("batch-detail-date"));
    const datePanel = await screen.findByTestId("batch-detail-date-panel");
    await waitFor(() => expect(datePanel).toBeVisible());
    await expect(datePanel).toHaveAttribute("role", "dialog");
    // Esc once the panel hears it (escapeFrom): pressed before its layer armed, the Esc went to the page and the panel
    // stayed open — red under the batched late-frame probe (#409).
    await escapeFrom(datePanel);
    await waitFor(() => expect(screen.queryByTestId("batch-detail-date-panel")).toBeNull());

    const block = (await panel.findAllByTestId(/^batch-detail-history-row-\d+$/, {}, { timeout: 4000 }))[0]!;
    const place = within(block).getByTestId(/-place$/);
    const pill = within(place).getByTestId(/-rack$/);
    await expect(pill).toHaveTextContent(/^[AB]-0\d-1Aisle [AB] bawah$/);
    await expect(pill).toHaveAttribute("data-rack-code", expect.stringMatching(/^[AB]-0\d-1$/));
    await expect(getComputedStyle(pill.querySelector("span") as HTMLElement).fontWeight).toBe("700");
    const kind = within(block).getByTestId(/-kind$/);
    await expect(kind).toHaveTextContent("Received");
    await expect(kind.getBoundingClientRect().top).toBeGreaterThan(place.getBoundingClientRect().bottom - 1);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/** INFO ON A PHONE — the batch's own record as a list by icons, a tab of its own. */
export const MobileInfo: Story = {
  name: "Mobile · Info",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("batch-detail-tab-info"));

    const info = within(await canvas.findByTestId("batch-info-panel"));
    await waitFor(() => expect(info.getByTestId("batch-detail-received-by")).not.toHaveTextContent(/^$/));
    await expect(info.getByTestId("batch-detail-arrived-date")).toHaveTextContent("Jun 9, 2026, 10:00 AM");
    await expect(info.getByTestId("batch-detail-unit-cost")).toHaveTextContent(/^Rp/);
    await expect(info.getByTestId("batch-detail-expiry-left")).toHaveAttribute("data-band", "soon");
    await expect(canvas.queryByTestId("batch-detail-foot")).toBeNull();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/** PENEMPATAN'S SEARCH — by the code on the shelf or the rack's name, and what it found is marked (a-search-marks-what-it-found). */
export const TheRackSearchMarksWhatItFound: Story = {
  name: "The search marks what it found",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("batch-detail-shelf-41")).toHaveTextContent("Aisle A bawah"));

    await fillIn(canvas.getByTestId("batch-detail-rack-search"), "aisle a");
    await waitFor(() => expect(marksIn(canvas.getByTestId("batch-detail-shelf-41"))).toEqual(["Aisle A"]));
    await expect(canvas.queryByTestId("batch-detail-shelf-43")).toBeNull();
    await fillIn(canvas.getByTestId("batch-detail-rack-search"), "b-02");
    await waitFor(() => expect(marksIn(canvas.getByTestId("batch-detail-shelf-43"))).toEqual(["B-02"]));
  },
};
