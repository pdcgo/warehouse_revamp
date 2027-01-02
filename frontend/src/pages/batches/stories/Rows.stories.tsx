import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor } from "storybook/test";

import { moveTheClock } from "../../../../.storybook/heldClock";
import { inventoryClient } from "../../../api/clients";
import { formatUnixDateTime } from "../../../lib/datetime";
import { userEvent } from "../../../lib/userEventStory";
import { searchMarks } from "../../../components/chrome/searchMarkStory";
import { BATCHES_META, loaded } from "./kit";

// BATCH LIST — a row: the SKU copies, the expiry a badge under Tiba, the row lighting up, Habis red and Tersedia
// green, where it came from as a column and a way there, what a search marks, and the row opens its batch.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Batches/List/Rows",
  ...BATCHES_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A badge's palette is the theme's tone: its fg is that tone's fg.
const toneOf = (badge: HTMLElement) => getComputedStyle(badge).getPropertyValue("--chakra-colors-color-palette-fg");
const tone = (name: "error" | "success" | "warning" | "blue" | "purple") =>
  getComputedStyle(document.documentElement).getPropertyValue(`--chakra-colors-${name}-fg`);
// What a colour resolves to, as the browser writes a background (rgb…) — a probe that is gone again at once.
const colourOf = (css: string) => {
  const probe = document.createElement("div");
  probe.style.backgroundColor = css;
  document.body.append(probe);
  const colour = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return colour;
};

// THE SKU COPIES (sku-is-copyable) — a click on it reports ✓ or ⚠ and does not open the batch.
export const SkuCopies: Story = {
  name: "SKU copies",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const sku = canvas.getByTestId("batches-sku-5031");

    await expect(sku).toHaveTextContent("SKU-BERAS-5K");
    await userEvent.click(sku);
    await waitFor(() => expect(sku.hasAttribute("data-copied") || sku.hasAttribute("data-copy-failed")).toBe(true));
    await expect(screen.queryByTestId("location-search")).toBeNull();
  },
};

// THE EXPIRY IS A BADGE UNDER TIBA (the-batch-expiry-is-an-icon-under-tiba) — no Kedaluwarsa column; under the
// arrival, the hourglass where the word was and the day beside it; what it means and how long is left in its tooltip.
// Always a badge: grey while far off, amber within 30 days, red once past; a batch that never expires says so.
// A day within 6 months carries no year (a-day-without-a-time-is-shown-alone, 🔄 2026-12-12): on the held 15 Jun
// (kit.tsx, #393), 5031's 20 days are *5 Jul* and 5032's 150 are *12 Nov*.
export const ExpiryCell: Story = {
  name: "Expiry · a badge under Tiba",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const arrivedCell = (id: string) => canvas.getByTestId(`batches-row-${id}`).querySelectorAll("td")[4]!;

    // Soon — the icon and the day in an amber badge, in the arrival's own cell; no word, no days left on the row.
    const soon = canvas.getByTestId("batches-expiry-5031-mark");
    await expect(arrivedCell("5031")).toContainElement(soon);
    await expect(soon).toHaveAttribute("data-band", "soon");
    await expect(soon.querySelector("svg.lucide-hourglass")).not.toBeNull();
    await expect(soon.querySelector("svg")).toHaveAttribute("aria-label", "Expiring");
    await expect(soon).toHaveTextContent(/^5 Jul$/);
    await expect(soon.classList.contains("chakra-badge")).toBe(true);
    await expect(toneOf(soon)).toBe(tone("warning"));
    await expect(canvas.getByTestId("batches-expiry-5031")).toHaveTextContent(/^5 Jul$/);
    await expect(getComputedStyle(canvas.getByTestId("batches-expiry-5031")).fontSize).toBe("12px");
    await expect(canvas.queryByTestId("batches-expiry-5031-left")).toBeNull();
    // What it means on hover — Chakra's tooltip: the word, the full day and how long is left.
    await userEvent.hover(soon);
    const hint = await screen.findByTestId("batches-expiry-5031-hint");
    await waitFor(() => expect(hint).toBeVisible());
    await expect(hint).toHaveTextContent(/^Expiring .*\d{4} · 20 days left$/);
    await userEvent.unhover(soon);

    // Past — a red badge.
    const past = canvas.getByTestId("batches-expiry-3981-mark");
    await expect(past).toHaveAttribute("data-band", "past");
    await expect(toneOf(past)).toBe(tone("error"));

    // Later — the same badge, grey.
    const later = canvas.getByTestId("batches-expiry-5032-mark");
    await expect(arrivedCell("5032")).toContainElement(later);
    await expect(later).toHaveAttribute("data-band", "later");
    await expect(later.classList.contains("chakra-badge")).toBe(true);
    await expect(later.querySelector("svg.lucide-hourglass")).not.toBeNull();
    await expect(later).toHaveTextContent(/^12 Nov$/);

    // None — said, with no time left.
    const never = canvas.getByTestId("batches-expiry-5071-mark");
    await expect(never).toHaveAttribute("data-band", "none");
    await expect(never).toHaveTextContent(/^No expiry$/);

    // No column of its own.
    const headers = [...canvas.getByTestId("batches-table").querySelectorAll("th")].map((h) => h.textContent);
    await expect(headers).not.toContain("Expiring");
  },
};

// AN EXPIRY IN NEXT YEAR, WITHIN 6 MONTHS, CARRIES NO YEAR (a-day-without-a-time-is-shown-alone takes the table date's
// 6-month line — a-table-date-is-short-and-every-time-is-wib, 🔄 2026-12-12, owner A on #397) — today held at 10:00 WIB
// on 12 Dec 2026, the day the real clock first put 5031's 20 days into the next year (#393): 5031 reads *1 Jan*, never
// *1 Jan 2027* (the old line's year, the one that widened every row in January), and 3982, nine days out, *21 Dec*. The
// year past 6 months, either way, is pinned in src/lib/datetime.test.ts — no batch here is that far off.
export const ExpiryNextYear: Story = {
  name: "Expiry next year",
  beforeEach: () => moveTheClock("2026-12-12T03:00:00Z"),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("batches-expiry-5031")).toHaveTextContent(/^1 Jan$/);
    await expect(canvas.getByTestId("batches-expiry-3982")).toHaveTextContent(/^21 Dec$/);
  },
};

// …AND ONE LAST YEAR — today held at 10:00 WIB on 2 Jan 2027: 3981, expired three days ago, reads *30 Dec*, not
// *30 Dec 2026*, and 5031, twenty days out, *22 Jan*.
export const ExpiryLastYear: Story = {
  name: "Expiry last year",
  beforeEach: () => moveTheClock("2027-01-02T03:00:00Z"),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("batches-expiry-3981")).toHaveTextContent(/^30 Dec$/);
    await expect(canvas.getByTestId("batches-expiry-5031")).toHaveTextContent(/^22 Jan$/);
  },
};

// AN ARRIVAL PAST THE 6-MONTH LINE drops its clock for its year (a-table-date-is-short-and-every-time-is-wib, 🔄
// 2026-12-12), and Tiba gives the full moment back on hover (#403). Today held at 10:00 WIB on 2 Jan 2027. The stub dates
// a batch by its age in whole days, so the story sets the two arrivals it reads itself, as the list answers them:
// 5031 came in on 14 Jun 2026 at 09:10 WIB, past the line; 5032 on 30 Dec at 10:00, inside it.
const ARRIVED_IN_JUNE = BigInt(Date.parse("2026-06-14T02:10:00Z") / 1000);
const ARRIVED_LAST_WEEK = BigInt(Date.parse("2026-12-30T03:00:00Z") / 1000);

/** June's arrival reads `14 Jun 2026`, its full moment on hover; last week's reads `30 Dec 10:00`, nothing on hover. */
export const AnOldArrivalGivesItsClockOnHover: Story = {
  name: "Arrived past 6 months — its year, the clock on hover",
  beforeEach: () => {
    const realClock = moveTheClock("2027-01-02T03:00:00Z");
    const real = inventoryClient.batchList;
    const spy = spyOn(inventoryClient, "batchList").mockImplementation(async (req, options) => {
      const res = await real(req, options);
      for (const it of res.items) {
        if (it.d.case !== "batch") continue;
        const rows = it.d.value.mapData;
        if (rows["5031"]) rows["5031"].createdAtUnix = ARRIVED_IN_JUNE;
        if (rows["5032"]) rows["5032"].createdAtUnix = ARRIVED_LAST_WEEK;
      }

      return res;
    });

    return () => {
      spy.mockRestore();
      realClock();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const old = canvas.getByTestId("batches-when-5031");
    await expect(old).toHaveTextContent(/^14 Jun 2026$/);
    await expect(old).toHaveAttribute("title", formatUnixDateTime(ARRIVED_IN_JUNE));
    await expect(formatUnixDateTime(ARRIVED_IN_JUNE)).toMatch(/09:10/);

    const recent = canvas.getByTestId("batches-when-5032");
    await expect(recent).toHaveTextContent(/^30 Dec 10:00$/);
    await expect(recent).not.toHaveAttribute("title");
  },
};

// A PHONE — the block's foot carries the same badge with how long is left, no day; a batch that never expires says so.
export const ExpiryOnAPhone: Story = {
  name: "Phone · expiry as the days left",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const soon = canvas.getByTestId("batches-expiry-5031-line");
    await expect(soon.querySelector("svg.lucide-hourglass")).not.toBeNull();
    await expect(soon).toHaveTextContent(/^20 days left$/);
    await expect(canvas.getByTestId("batches-expiry-3981-line")).toHaveTextContent(/^expired 3 days ago$/);
    await expect(canvas.getByTestId("batches-expiry-5032-line")).toHaveTextContent(/^150 days left$/);
    await expect(canvas.queryByTestId("batches-expiry-5031")).toBeNull();
    await expect(soon.classList.contains("chakra-badge")).toBe(true);
    await expect(toneOf(soon)).toBe(tone("warning"));
    await expect(toneOf(canvas.getByTestId("batches-expiry-3981-line"))).toBe(tone("error"));
    const later = canvas.getByTestId("batches-expiry-5032-line");
    await expect(later).toHaveAttribute("data-band", "later");
    await expect(later.classList.contains("chakra-badge")).toBe(true);
    await expect(canvas.getByTestId("batches-expiry-5071-line")).toHaveTextContent(/^No expiry$/);
    await expect(canvas.queryByTestId("batches-expiry-5031-mark")).toBeNull();
  },
};

// A ROW LIGHTS UP UNDER THE POINTER (a-row-that-opens-its-record-lights-up) — every cell in bg.muted. A synthetic pointer sets no CSS
// :hover, so the story drives it with data-hover, which Chakra's _hover honours.
export const RowLightsUp: Story = {
  name: "Row lights up",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const row = canvas.getByTestId("batches-row-5031");
    const cells = [...row.querySelectorAll("td")];
    const muted = colourOf("var(--chakra-colors-bg-muted)");

    await expect(getComputedStyle(cells[0]!).backgroundColor).not.toBe(muted);
    row.setAttribute("data-hover", "");
    await waitFor(() => {
      for (const cell of cells) expect(getComputedStyle(cell).backgroundColor).toBe(muted);
    });
    // Only that row.
    const other = canvas.getByTestId("batches-row-5032").querySelector("td")!;
    await expect(getComputedStyle(other).backgroundColor).not.toBe(muted);
    row.removeAttribute("data-hover");
  },
};

// WHETHER ANYTHING IS LEFT (habis-is-red-and-tersedia-green) — every row says it under its ready count: Habis in red at
// 0, Tersedia in green while units are left. A badge's palette is the theme's tone: its fg is that tone's fg.
export const HabisRedTersediaGreen: Story = {
  name: "Depleted red · Available green",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const depleted = canvas.getByTestId("batches-depleted-5071");
    await expect(depleted).toHaveTextContent(/^Depleted$/);
    await expect(toneOf(depleted)).toBe(tone("error"));
    await expect(canvas.queryByTestId("batches-available-5071")).toBeNull();

    for (const id of ["5031", "5032", "9101", "3982", "3981"]) {
      const available = canvas.getByTestId(`batches-available-${id}`);
      await expect(available).toHaveTextContent(/^Available$/);
      await expect(toneOf(available)).toBe(tone("success"));
      await expect(canvas.queryByTestId(`batches-depleted-${id}`)).toBeNull();
    }
  },
};

// The phone's card says how many are left in its place — *Ready 7* in green, under the money.
export const HabisRedTersediaGreenOnAPhone: Story = {
  name: "Phone · depleted red · ready green",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(toneOf(canvas.getByTestId("batches-depleted-5071"))).toBe(tone("error"));
    await expect(toneOf(canvas.getByTestId("batches-ready-5031"))).toBe(tone("success"));
    await expect(canvas.queryByTestId("batches-available-5031")).toBeNull();
  },
};

// WHERE IT CAME FROM HAS A COLUMN (the-batch-source-is-a-badge) — beside the batch's own number, the record's name over what
// kind it is: a restock in blue with a truck, a return in purple with the undo arrow (the story below opens them).
export const SourceIsItsOwnColumn: Story = {
  name: "Source · the record over its kind",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("batches-source-5031")).toHaveTextContent(/^Restock #503$/);
    const restock = canvas.getByTestId("batches-source-5031-kind");
    await expect(restock).toHaveTextContent(/^Restock$/);
    await expect(restock.classList.contains("chakra-badge")).toBe(true);
    await expect(restock.querySelector("svg")).not.toBeNull();
    await expect(toneOf(restock)).toBe(tone("blue"));
    // Not in the number's cell — the one after it.
    const cells = canvas.getByTestId("batches-row-5031").querySelectorAll("td");
    await expect(cells[0]!).toHaveTextContent(/^#5031$/);
    await expect(cells[1]!).toContainElement(restock);

    await expect(canvas.getByTestId("batches-source-9101")).toHaveTextContent(/^Order #106$/);
    const ret = canvas.getByTestId("batches-source-9101-kind");
    await expect(ret).toHaveTextContent(/^Return$/);
    await expect(toneOf(ret)).toBe(tone("purple"));
    // Two kinds, two looks.
    await expect(toneOf(ret)).not.toBe(toneOf(restock));
  },
};

// WHERE IT CAME FROM, AS A WAY THERE (a-batch-opens-where-it-came-from) — *Restock #503* opens the restock, not the batch;
// a return names its order (a-returns-batch-opens-its-order).
export const OpensItsSource: Story = {
  name: "Opens its source",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("batches-source-5031"));
    await canvas.findByTestId("at-restock-detail");
    await expect(screen.queryByTestId("location-search")).toBeNull();
  },
};

// A RETURN'S BATCH OPENS ITS ORDER (a-returns-batch-opens-its-order) — *Order #106* opens that order's
// warehouse page, /warehouse-orders/106/detail (where the return was accepted), not the batch, carrying the list it was opened
// from — filter and all — so Back returns to it.
export const OpensAReturnsOrder: Story = {
  name: "Opens a return's order",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("batches-source-9101"));

    const at = await canvas.findByTestId("at-warehouse-order");
    await expect(at).toHaveAttribute("data-order-id", "106");
    await expect(at).toHaveAttribute("data-from", "/inventories/batches");
    // The batch's own page did not open under it.
    await expect(screen.queryByTestId("location-search")).toBeNull();
  },
};

// A row opens the batch's page.
export const OpensItsPage: Story = {
  name: "Opens its page",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("batches-row-5031"));
    await expect(await screen.findByTestId("location-search")).toBeInTheDocument();
  },
};

// WHAT THE SEARCH FOUND IS MARKED (a-search-marks-what-it-found) — the restock's number where it is, and its resi, which no
// row draws, beside its kind only while the search found the row by it.
export const ASearchMarksWhatItFound: Story = {
  name: "The search marks what it found",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("batches-source-5031-resi")).toBeNull();
    await searchMarks(canvasElement, { search: "batches-search", term: "SCP5544", row: "batches-row-5031", marks: ["SCP5544"] });
    await expect(canvas.getByTestId("batches-source-5031-resi")).toHaveTextContent("SCP5544332211");
    await searchMarks(canvasElement, { search: "batches-search", term: "503", row: "batches-row-5031", marks: ["503"] });
  },
};

/**
 * WHAT IS READY OF WHAT ARRIVED (a-batch-row-reads-ready-of-arrived) — *17 / 20*, the ready in bold and the rest quiet; what those
 * units are worth, over what the whole arrival was worth under it.
 */
export const ReadyOfWhatArrived: Story = {
  name: "Ready of what arrived",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const ready = canvas.getByTestId("batches-ready-5032");
    const arrived = canvas.getByTestId("batches-arrived-5032");
    await expect(ready.parentElement).toHaveTextContent("17 / 20");
    await expect(Number(getComputedStyle(ready).fontWeight)).toBeGreaterThan(Number(getComputedStyle(arrived).fontWeight));

    await expect(canvas.getByTestId("batches-ready-value-5032")).toHaveTextContent("Rp 274.839");
    const whole = canvas.getByTestId("batches-arrived-value-5032");
    await expect(whole).toHaveTextContent("/ Rp 323.340");
    await expect(whole.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      canvas.getByTestId("batches-ready-value-5032").getBoundingClientRect().bottom - 1,
    );
  },
};
