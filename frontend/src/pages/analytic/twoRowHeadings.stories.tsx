import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { dayKey } from "../../../.storybook/fixtures";
import { asTeam, besideTheOpenSidebar, routedPage } from "../../../.storybook/pageStory";
import { userEvent } from "../../lib/userEventStory";
import { AnalyticPage } from "./index";

// THE TABLE HEADS EACH METRIC ONCE, ITS FIELDS UNDER IT (the-analytic-table-heads-each-metric-over-its-fields — owner:
// *"each metric bring the field, so in table we have table header first metric name and the field"*):
//
//   ┃      ┃      Orders created      ┃ Ads expense ┃   the first row: each metric's name, across its fields
//   ┃ Shop ┃ Count · Total · MP total ┃   Amount    ┃   the second: its fields, the metric's words dropped
//
//   - the group's own column (Shop, Period, …) spans both rows                      ⚠ my spec
//   - a field's heading drops what its metric already says (analytic.fieldShort)   ⚠ my spec
//   - the sort stays on the field headings — the same sort ids and test ids         ⚠ my spec
//   - a thin rule opens each metric's columns, from its name down every row         ⚠ my spec
//   - on a phone, each row's figures sit under the metric's name, a small muted subheading   ⚠ my spec
// At most two lines a heading, on either row: headings.stories.tsx measures both rows. The Excel file's two rows:
// exportSheet.test.ts and lib/xlsxFile.test.ts.

const at = (search: string) => routedPage([{ path: "/analytic", element: <AnalyticPage /> }], `/analytic${search}`);

const CREATED = "metrics/orders/created";
const ADS = "metrics/ads";
const CHANGES = "metrics/financial_accounts";

const OrdersAndAdsByShop = at(`?g=shop&m=${CREATED},${ADS}&s=${CREATED}:created_count:desc`);
const AdsByDay = at(`?g=daily&m=${ADS}&r=2026-10-01..2026-10-07`);
const ChangesByAccount = at(`?g=account&m=${CHANGES}&r=${dayKey(44)}..${dayKey(0)}&s=${CHANGES}:closing_balance:desc`);

const AT_1440 = { viewport: { value: "desktop1440" } };
const PHONE = { viewport: { value: "mobile2" } };

const meta = {
  title: "Pages/Every Team/Analytic/Two-row headings",
  component: OrdersAndAdsByShop,
  parameters: { dataRouter: true, signedIn: true },
  beforeEach: asTeam(12n),
} satisfies Meta<typeof OrdersAndAdsByShop>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getAllByTestId(/^analytic-row-/).length).toBeGreaterThan(0), { timeout: 4000 });

  return canvas;
}

const words = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();

/** The table's two heading rows, as cells. */
function headRows(table: HTMLElement): { top: HTMLTableCellElement[]; under: HTMLTableCellElement[] } {
  const rows = [...table.querySelectorAll<HTMLTableRowElement>(":scope > thead > tr")];
  expect(rows).toHaveLength(2);

  return { top: [...rows[0]!.cells], under: [...rows[1]!.cells] };
}

/** A cell's left edge — the thin rule that opens a metric's columns, or none. */
const ruleOf = (cell: Element) => getComputedStyle(cell).borderLeftWidth;

/** Orders created by shop, then Ads expense: the two rows, the spans, the short words, the sort, the rule. */
async function ordersAndAds(canvasElement: HTMLElement, w: { group: string; orders: string; ads: string; fields: string[] }) {
  const canvas = await loaded(canvasElement);
  const table = canvas.getByTestId("analytic-table");
  const { top, under } = headRows(table);

  // The first row: the group's column down both rows, then each metric ONCE, across its fields.
  await expect(top.map(words)).toEqual([w.group, w.orders, w.ads]);
  await expect(top[0]).toHaveAttribute("rowspan", "2");
  const orders = canvas.getByTestId("analytic-head-metric-metrics-orders-created");
  const ads = canvas.getByTestId("analytic-head-metric-metrics-ads");
  await expect([top[1], top[2]]).toEqual([orders, ads]);
  await expect(orders).toHaveAttribute("colspan", "3");
  await expect(ads).toHaveAttribute("colspan", "1");

  // The second: the fields under their metric, in the short words — not *Orders created · Created total · …*.
  await expect(under.map(words)).toEqual(w.fields);

  // The sort stays on the field headings, under the same test ids.
  for (const [i, field] of ["created_count", "created_total", "mp_total", "amount"].entries()) {
    await expect(under[i]!.contains(canvas.getByTestId(`analytic-sort-${field}`))).toBe(true);
  }

  // Every row's cells line up under them: the row's name, then each field's figure in the heading's order.
  const row = canvas.getAllByTestId(/^analytic-row-/)[0] as HTMLTableRowElement;
  const cells = [...row.cells];
  await expect(cells).toHaveLength(1 + 3 + 1);
  await expect(cells.slice(1).map((c) => c.dataset.testid?.split("-").at(-1))).toEqual(["created_count", "created_total", "mp_total", "amount"]);

  // A thin rule opens each metric's columns — its name, its first field, and its first figure on every row.
  await expect(top.map(ruleOf)).toEqual(["0px", "1px", "1px"]);
  await expect(under.map(ruleOf)).toEqual(["1px", "0px", "0px", "1px"]);
  for (const r of canvas.getAllByTestId(/^analytic-row-/) as HTMLTableRowElement[]) {
    await expect([...r.cells].map(ruleOf)).toEqual(["0px", "1px", "0px", "0px", "1px"]);
  }

  // Each metric's name is CENTRED over its columns (owner, 2026-12-14: "its centered, not align to left") — its middle
  // within a few pixels of its heading's middle, not at the columns' start beside the rule.
  for (const th of [orders, ads]) {
    const name = nameIn(th);
    const mid = (r: DOMRect) => r.left + r.width / 2;
    await expect(Math.abs(mid(name.getBoundingClientRect()) - mid(th.getBoundingClientRect()))).toBeLessThan(4);
  }
  // The long one leaves room on both sides — a start-aligned name would sit against the rule.
  await expect(nameIn(orders).getBoundingClientRect().left - orders.getBoundingClientRect().left).toBeGreaterThan(16);

  return canvas;
}

/** A metric heading's name — the words inside it, held in view while a wide metric's columns scroll. */
function nameIn(th: HTMLElement): HTMLElement {
  const name = th.querySelector<HTMLElement>("[data-metric-name]");
  expect(name).not.toBeNull();

  return name!;
}

export const SeveralMetrics: Story = {
  name: "Several metrics · each named once over its fields · English",
  play: async ({ canvasElement }) => {
    const canvas = await ordersAndAds(canvasElement, {
      group: "Shop",
      orders: "Orders created",
      ads: "Ads expense",
      fields: ["Count", "Total", "MP total", "Amount"],
    });

    // Sorting from a field heading still sorts: MP total, largest first, then flipped.
    const mp = canvas.getByTestId("analytic-sort-mp_total");
    await userEvent.click(mp);
    await waitFor(() => expect(canvas.getByTestId("analytic-sort-mp_total")).toHaveAttribute("data-sort", "desc"));
    await userEvent.click(canvas.getByTestId("analytic-sort-mp_total"));
    await waitFor(() => expect(canvas.getByTestId("analytic-sort-mp_total")).toHaveAttribute("data-sort", "asc"));
    await expect(canvas.getByTestId("analytic-sort-created_count")).not.toHaveAttribute("data-sort");
  },
};

export const SeveralMetricsInIndonesian: Story = {
  name: "Several metrics · each named once over its fields · Indonesian",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await ordersAndAds(canvasElement, {
      group: "Toko",
      orders: "Pesanan dibuat",
      ads: "Biaya iklan",
      fields: ["Jumlah", "Total", "Total MP", "Jumlah"],
    });
  },
};

// A ONE-FIELD METRIC heads its one column; by day, the Period heading spans both rows and still sorts.
export const AOneFieldMetric: Story = {
  name: "A one-field metric · its name over its one column",
  render: () => <AdsByDay />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const { top, under } = headRows(canvas.getByTestId("analytic-table"));

    await expect(top.map(words)).toEqual(["Period", "Ads expense"]);
    await expect(canvas.getByTestId("analytic-head-metric-metrics-ads")).toHaveAttribute("colspan", "1");
    await expect(under.map(words)).toEqual(["Amount"]);

    // The period's sort heading spans both rows, and sorts as before: oldest first, then newest.
    const period = canvas.getByTestId("analytic-sort-key");
    await expect(period.closest("th")).toBe(top[0]);
    await expect(top[0]).toHaveAttribute("rowspan", "2");
    const firstRow = () => canvas.getAllByTestId(/^analytic-row-/)[0]!.dataset.testid;
    const before = firstRow();
    await expect(period).toHaveAttribute("data-sort", "desc");
    await userEvent.click(period);
    await waitFor(() => expect(canvas.getByTestId("analytic-sort-key")).toHaveAttribute("data-sort", "asc"));
    await waitFor(() => expect(firstRow()).not.toBe(before));
  },
};

// FOURTEEN COLUMNS AT 1440 BESIDE THE SIDEBAR — Account changes by account (the account and thirteen figures), the
// widest table the page draws figure by figure (PAST TWELVE FIGURES the cells tighten). The name across the figures is
// one short line, and the fields under it keep their words, so the table is exactly as wide as before: measured 1380 px
// in a 1141 px box both with one heading row and with two. Beside the open sidebar it scrolls inside its own box, as it
// did; the page never scrolls sideways (without the sidebar it fits: finance.stories.tsx FitsA1440Screen).
export const FourteenColumnsBesideTheSidebar: Story = {
  name: "Fourteen columns at 1440 beside the sidebar",
  render: () => <ChangesByAccount />,
  decorators: [besideTheOpenSidebar],
  globals: AT_1440,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(1440);
    const table = canvas.getByTestId("analytic-table");
    const scroller = table.parentElement!;
    const page = canvas.getByTestId("analytic-page");
    console.log(`FOURTEEN table=${table.scrollWidth} box=${scroller.clientWidth} page=${page.scrollWidth}/${page.clientWidth}`);
    const { top, under } = headRows(table);

    await expect(top.map(words)).toEqual(["Account", "Account changes"]);
    // The account's column and thirteen figures.
    await expect(under).toHaveLength(13);
    await expect(canvas.getByTestId("analytic-head-metric-metrics-financial_accounts")).toHaveAttribute("colspan", "13");

    // The page never scrolls sideways; the table scrolls inside its own box.
    await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth);
    await expect(getComputedStyle(scroller).overflowX).toMatch(/auto|scroll/);
  },
};

// A WIDE METRIC'S NAME STAYS IN VIEW — Expenses by day, its 33 figures far wider than the table's box at 1440 beside the
// sidebar. Centred across them, *Expenses* sat off-screen and the first heading row read empty; at its columns' start
// and held at the box's edge (sticky inside its heading), it reads before and after the columns scroll.
const ExpensesByDay = at("?g=daily&m=metrics/expenses&r=2026-10-01..2026-10-10");

export const AWideMetricsNameStaysInView: Story = {
  name: "A wide metric's name stays in view while its columns scroll",
  render: () => <ExpensesByDay />,
  decorators: [besideTheOpenSidebar],
  globals: AT_1440,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const table = canvas.getByTestId("analytic-table");
    const scroller = table.parentElement!;
    const name = nameIn(canvas.getByTestId("analytic-head-metric-metrics-expenses"));
    await expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth * 1.5);

    /** The name lies wholly inside the table's box, as the person sees it. */
    const inView = () => {
      const box = scroller.getBoundingClientRect();
      const r = name.getBoundingClientRect();
      return r.left >= box.left - 1 && r.right <= box.right + 1 && r.width > 0;
    };

    await expect(words(name)).toBe("Expenses");
    await expect(inView()).toBe(true);
    for (const x of [scroller.scrollWidth / 3, scroller.scrollWidth - scroller.clientWidth]) {
      scroller.scrollLeft = x;
      await waitFor(() => expect(scroller.scrollLeft).toBeGreaterThan(0));
      await waitFor(() => expect(inView()).toBe(true));
    }

    // Centred on the part of its columns in view: a third of the way along, Expenses' columns fill the box, and its
    // name sits in the box's middle (owner, 2026-12-14: "its centered, not align to left").
    scroller.scrollLeft = scroller.scrollWidth / 3;
    await waitFor(() => {
      const box = scroller.getBoundingClientRect();
      const r = name.getBoundingClientRect();
      expect(Math.abs(r.left + r.width / 2 - (box.left + box.width / 2))).toBeLessThan(12);
    });
  },
};

/** A phone's row block: each metric's name as a small muted subheading over its figures, in the short words. */
async function phoneBlocks(canvasElement: HTMLElement, w: { orders: string; ads: string; fields: string[] }) {
  const canvas = await loaded(canvasElement);
  await expect(within(canvas.getByTestId("analytic-table")).queryAllByRole("columnheader")).toHaveLength(0);

  for (const block of canvas.getAllByTestId(/^analytic-row-/)) {
    const key = block.dataset.testid!.replace("analytic-row-", "");
    const inBlock = within(block);
    const orders = inBlock.getByTestId("analytic-sub-metric-metrics-orders-created");
    const ads = inBlock.getByTestId("analytic-sub-metric-metrics-ads");
    await expect([words(orders), words(ads)]).toEqual([w.orders, w.ads]);

    // Each figure sits under its own metric's name, in the table's order.
    const order = [
      orders,
      inBlock.getByTestId(`analytic-cell-${key}-created_count`),
      inBlock.getByTestId(`analytic-cell-${key}-mp_total`),
      ads,
      inBlock.getByTestId(`analytic-cell-${key}-amount`),
    ];
    for (let i = 1; i < order.length; i++) {
      await expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }

    // The figures' labels are the short words.
    const labels = [...block.querySelectorAll('[data-testid^="analytic-cell-"]')].map((cell) => words(cell.previousElementSibling!));
    await expect(labels).toEqual(w.fields);

    // Small and muted beside the figures' labels: smaller, and in the same quiet colour.
    const label = inBlock.getByTestId(`analytic-cell-${key}-created_count`).previousElementSibling!;
    await expect(parseFloat(getComputedStyle(orders).fontSize)).toBeLessThan(parseFloat(getComputedStyle(label).fontSize));
    await expect(getComputedStyle(orders).color).toBe(getComputedStyle(label).color);
  }
}

export const OnAPhone: Story = {
  name: "On a phone · figures under each metric's name · English",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    await phoneBlocks(canvasElement, {
      orders: "Orders created",
      ads: "Ads expense",
      fields: ["Count", "Total", "MP total", "Amount"],
    });
  },
};

export const OnAPhoneInIndonesian: Story = {
  name: "On a phone · figures under each metric's name · Indonesian",
  globals: { ...PHONE, locale: "id" },
  play: async ({ canvasElement }) => {
    await phoneBlocks(canvasElement, {
      orders: "Pesanan dibuat",
      ads: "Biaya iklan",
      fields: ["Jumlah", "Total", "Total MP", "Jumlah"],
    });
  },
};
