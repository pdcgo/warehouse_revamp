import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, besideTheOpenSidebar, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { LiabilityDetailPage } from "../index";

// THE FOUR VIEWS ARE A LEFT NAV (the-team-page-tabs-are-a-left-nav — owner: *"layouting vertical tab like other
// detail"*): Semua · Piutang · Hutang · Perubahan batas since the payment views left for Kewajiban ▸ Pembayaran
// (the-team-page-links-its-payments-to-pembayaran). The other details' SectionNav, in its `select` shape:
//
//   | story                                   | rule                                                                     |
//   | --------------------------------------- | ------------------------------------------------------------------------ |
//   | TheViewsAreALeftNav / At1024            | the nav the page's left column from the top; right of it the header, the |
//   |                                         | cards, the date range and the chosen view — one at a time; the labels    |
//   | TheChosenItemIsLit                      | SectionNav's look: the chosen item's left line, the others clear         |
//   | NoItemCarriesACount                     | what waits is the waiting CARDS' now (stories/Waiting) — no item counts  |
//   | TheViewIsNotWrittenToTheAddress         | as the tabs never were: the range stays in the URL, the view does not    |
//   | TheArrowKeysMoveBetweenViews            | the tabs' keyboard: ↓ ↑ wrap, Home, End                                  |
//   | APickFromDeepOpensAtItsTop (+ Mobile)   | the sticky nav picked far down a table opens the new view at its top     |
//   | MobileTheViewsAreChipsUnderTheHeader    | a phone: the chip strip under the header, scrolling in one row           |
//   | InIndonesian / MobileInIndonesian       | the labels and the nav's name in Bahasa Indonesia                        |
//
// Gudang Pusat (11, the warehouse) reads its pair with Toko Melati (12), which owes it and has one payment waiting.
// ⚠ The phone's chips no longer scroll: four fit the row — the rule kept is ONE row, never a wrap.

const COUNTERPARTY = 12n;
const VIEWS = ["all", "receivable", "payable", "limits"] as const;
const PANELS = VIEWS.map((view) => `liability-detail-${view}`);

const Routed = routedPage(
  [
    { path: "/liability/:counterpartyId", element: <><LiabilityDetailPage /><LocationProbe /></> },
    marker("/liability", "at-liability-list"),
  ],
  `/liability/${COUNTERPARTY}`,
);

const AtAWeek = routedPage(
  [
    { path: "/liability/:counterpartyId", element: <><LiabilityDetailPage /><LocationProbe /></> },
    marker("/liability", "at-liability-list"),
  ],
  `/liability/${COUNTERPARTY}?range=7d`,
);

const meta = {
  title: "Pages/Every Team/Liability/Detail/Nav",
  component: LiabilityDetailPage,
  render: () => <Routed />,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_OWNER)();
  },
} satisfies Meta<typeof LiabilityDetailPage>;

export default meta;
type Story = StoryObj<typeof meta>;

type Canvas = ReturnType<typeof within>;

// The page with its first view drawn — the ledger's first row in All.
async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("liability-detail-page")).toBeInTheDocument(), { timeout: 3000 });
  await waitFor(() => expect(within(canvas.getByTestId("liability-detail-all")).getByTestId("liability-detail-entry-501")).toBeVisible(), {
    timeout: 5000,
  });
  return canvas;
}

const rect = (canvas: Canvas, testId: string) => canvas.getByTestId(testId).getBoundingClientRect();

// The panels mounted now — exactly one, the chosen view's.
const mounted = (canvas: Canvas) => PANELS.filter((id) => canvas.queryByTestId(id) !== null);

// Picks a view from the nav and waits for its panel — the only one there.
async function pick(canvas: Canvas, view: (typeof VIEWS)[number]) {
  await userEvent.click(canvas.getByTestId(`liability-detail-tab-${view}`));
  await waitFor(() => expect(mounted(canvas)).toEqual([`liability-detail-${view}`]));
  await expect(canvas.getByTestId(`liability-detail-tab-${view}`)).toHaveAttribute("aria-selected", "true");
}

// THE LAYOUT at a desktop width: the nav is the page's LEFT COLUMN FROM THE TOP, as rack, batch and order detail place
// theirs (owner *"yes"* to it); to its right the header, the position cards, then the History row (the date range) and
// the chosen view.
async function laidOutAsTheOtherDetails(canvas: Canvas) {
  const header = rect(canvas, "liability-detail-header");
  const body = rect(canvas, "liability-detail-body");
  const nav = rect(canvas, "section-nav");
  const summary = rect(canvas, "liability-detail-summary");
  const history = rect(canvas, "liability-detail-history");
  const view = rect(canvas, "liability-detail-all");

  // The nav is the left column, from the page's top: at its left edge, level with the header, nothing above it.
  await expect(Math.abs(nav.left - body.left)).toBeLessThan(2);
  await expect(Math.abs(nav.top - body.top)).toBeLessThan(2);
  await expect(Math.abs(nav.top - header.top)).toBeLessThan(4);
  // Everything else is wholly right of it — the header too.
  for (const right of [header, summary, history, view]) {
    await expect(right.left).toBeGreaterThan(nav.right);
  }
  // Down the right column: the header, the cards, then the History row with its range, then the view.
  await expect(header.bottom).toBeLessThanOrEqual(summary.top);
  await expect(summary.bottom).toBeLessThanOrEqual(history.top);
  await expect(history.bottom).toBeLessThanOrEqual(view.top);
  await expect(canvas.getByTestId("liability-detail-history")).toContainElement(canvas.getByTestId("liability-detail-range"));

  // A vertical list of four tabs, in the tabs' order, All chosen.
  const list = within(canvas.getByTestId("section-nav")).getByRole("tablist");
  await expect(list).toHaveAttribute("aria-orientation", "vertical");
  await expect(within(list).getAllByRole("tab").map((tab) => tab.dataset.testid)).toEqual(VIEWS.map((v) => `liability-detail-tab-${v}`));
  await expect(canvas.getByTestId("liability-detail-tab-all")).toHaveAttribute("aria-selected", "true");
  await expect(canvas.queryByTestId("section-nav-strip")).toBeNull();
}

// The page as the app draws it at 1440, beside the open sidebar. Every item switches the ONE view on the right — never a
// long page of four tables (three are cuts of one ledger, so every entry would be listed twice).
export const TheViewsAreALeftNav: Story = {
  name: "The views are a left nav",
  globals: { viewport: { value: "desktop1440" } },
  decorators: [besideTheOpenSidebar],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await laidOutAsTheOtherDetails(canvas);
    await expect(mounted(canvas)).toEqual(["liability-detail-all"]);
    // The fourth is the pair's limit log (the-team-page-links-its-payments-to-pembayaran's point 3).
    await expect(VIEWS.map((view) => canvas.getByTestId(`liability-detail-tab-${view}`).textContent)).toEqual([
      "All",
      "Receivable",
      "Payable",
      "Limit changes",
    ]);
    await itemsFitTheColumn(canvas);
    // At 1440 the column is wide: the figures and the limit card share one row, the two waiting cards a row under it.
    await figuresAreWhole(canvas);
    await waitFor(() => expect(Math.abs(rect(canvas, "limit-you-set").top - rect(canvas, "liability-detail-position").top)).toBeLessThan(2));

    for (const view of ["receivable", "payable", "limits", "all"] as const) {
      await pick(canvas, view);
      const panel = canvas.getByTestId(`liability-detail-${view}`);
      await expect(panel).toHaveAttribute("role", "tabpanel");
      await expect(panel).toHaveAttribute("aria-labelledby", `liability-detail-tab-${view}`);
      await expect(canvas.getByTestId(`liability-detail-tab-${view}`)).toHaveAttribute("id", `liability-detail-tab-${view}`);
      // Still beside the nav after the switch.
      await expect(panel.getBoundingClientRect().left).toBeGreaterThan(rect(canvas, "section-nav").right);
    }
  },
};

// A 1024 screen beside the open sidebar — the narrowest desktop: the same arrangement, and nothing runs past the page
// (the ledger, ~560px wide, scrolls in its own box beside the nav). The column there is under 44rem, so the cards fit
// their figures to it — *Rp 8.700.000* and the limit whole, never "Rp…" — wrapping to a second row.
export const At1024: Story = {
  name: "At 1024",
  globals: { viewport: { value: "desktop1024" } },
  decorators: [besideTheOpenSidebar],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await laidOutAsTheOtherDetails(canvas);

    const page = canvas.getByTestId("liability-detail-page");
    await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth + 1);
    await figuresAreWhole(canvas);

    await pick(canvas, "limits");
    await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth + 1);
  },
};

// No card's figure is cut — the pair's three, the limit and the two waiting cards: each value fits its line, in both
// directions.
async function figuresAreWhole(canvas: Canvas) {
  await canvas.findByTestId("limit-you-set", {}, { timeout: 4000 });
  for (const id of [
    "liability-detail-position",
    "liability-detail-receivable-card",
    "liability-detail-payable-card",
    "limit-you-set",
    "liability-detail-waiting-mine",
    "liability-detail-waiting-theirs",
  ]) {
    const card: HTMLElement = canvas.getByTestId(id);
    await waitFor(() => expect(card).toHaveTextContent("Rp"));
    for (const line of Array.from(card.querySelectorAll("p"))) {
      await expect(line.scrollWidth).toBeLessThanOrEqual(line.clientWidth + 1);
      await expect(line.scrollHeight).toBeLessThanOrEqual(line.clientHeight + 1);
    }
  }
  await expect(canvas.getByTestId("liability-detail-position")).toHaveTextContent("Rp 8.700.000");
}

// SectionNav's look: the chosen item marked by its left line (a-lit-section-nav-item-is-a-left-line-only), the others'
// edge clear; the line follows a pick.
const CLEAR = "rgba(0, 0, 0, 0)";

export const TheChosenItemIsLit: Story = {
  name: "The chosen item is lit",
  globals: { viewport: { value: "desktop1440" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const edge = (view: string) => getComputedStyle(canvas.getByTestId(`liability-detail-tab-${view}`)).borderLeftColor;

    await expect(edge("all")).not.toBe(CLEAR);
    await expect(edge("payable")).toBe(CLEAR);

    await pick(canvas, "payable");
    await waitFor(() => expect(edge("payable")).not.toBe(CLEAR));
    await expect(edge("all")).toBe(CLEAR);
    await expect(canvas.getByTestId("liability-detail-tab-all")).toHaveAttribute("aria-selected", "false");
  },
};

// WHAT WAITS FOR THIS TEAM IS A CARD NOW (the-team-page-links-its-payments-to-pembayaran) — the waiting count that sat on
// *Team payment history* left with it; no item carries a count.
export const NoItemCarriesACount: Story = {
  name: "No item carries a count",
  globals: { viewport: { value: "desktop1440" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("liability-detail-waiting-theirs-count")).toHaveTextContent("1 payment"));
    for (const view of VIEWS) {
      await expect(canvas.queryByTestId(`liability-detail-tab-${view}-count`)).toBeNull();
    }
  },
};

// THE ADDRESS — the date range lives in it (a-lists-filters-live-in-the-url) and stays through every pick; the view is
// not written to it, as the tabs never were (a view that switches to a different list is *not in the URL*).
export const TheViewIsNotWrittenToTheAddress: Story = {
  name: "The view is not written to the address",
  globals: { viewport: { value: "desktop1440" } },
  render: () => <AtAWeek />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("liability-detail-page")).toBeInTheDocument(), { timeout: 3000 });
    const location = canvas.getByTestId("location-search");
    await expect(location).toHaveTextContent("?range=7d");

    for (const view of ["payable", "limits", "receivable"] as const) {
      await pick(canvas, view);
      await expect(location.textContent).toBe("?range=7d");
      await expect(canvas.getByTestId("liability-detail-range")).toHaveTextContent("Last 7 days");
    }
  },
};

// The tabs' keyboard, kept: ↓ / ↑ move to the next or previous view and choose it (wrapping), Home and End the first and
// last; only the chosen item takes Tab.
export const TheArrowKeysMoveBetweenViews: Story = {
  name: "The arrow keys move between views",
  globals: { viewport: { value: "desktop1440" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const tab = (view: string) => canvas.getByTestId(`liability-detail-tab-${view}`);

    await expect(tab("all")).toHaveAttribute("tabindex", "0");
    await expect(tab("receivable")).toHaveAttribute("tabindex", "-1");

    tab("all").focus();
    await userEvent.keyboard("{ArrowDown}");
    await waitFor(() => expect(tab("receivable")).toHaveAttribute("aria-selected", "true"));
    await expect(tab("receivable")).toHaveFocus();
    await waitFor(() => expect(mounted(canvas)).toEqual(["liability-detail-receivable"]));

    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    await waitFor(() => expect(tab("limits")).toHaveAttribute("aria-selected", "true"));
    await expect(tab("limits")).toHaveFocus();

    await userEvent.keyboard("{Home}");
    await waitFor(() => expect(tab("all")).toHaveAttribute("aria-selected", "true"));
    await userEvent.keyboard("{End}");
    await waitFor(() => expect(tab("limits")).toHaveAttribute("aria-selected", "true"));
    await waitFor(() => expect(mounted(canvas)).toEqual(["liability-detail-limits"]));
  },
};

// THE NAV IS STICKY, so it can be picked with the table's head scrolled away — the new view then opens at its top (the
// History row back in sight under the nav), never part-way down its list. The page is scrolled until the History row is
// 200px above the screen, inside the All table; a spacer under the page keeps the document tall once the shorter view
// is drawn, so the browser's own clamp cannot bring the row back and pass for the rule.
async function pickFromDeep(canvasElement: HTMLElement, line: (canvas: Canvas) => number) {
  const canvas = await loaded(canvasElement);
  const scroller = document.scrollingElement!;
  const spacer = document.body.appendChild(document.createElement("div"));
  spacer.style.height = "2000px";

  try {
    scroller.scrollTop += rect(canvas, "liability-detail-history").top + 200;
    await waitFor(() => expect(rect(canvas, "liability-detail-history").top).toBeLessThan(line(canvas) - 100));

    await userEvent.click(canvas.getByTestId("liability-detail-tab-limits"));
    await waitFor(() => expect(mounted(canvas)).toEqual(["liability-detail-limits"]));
    const top = rect(canvas, "liability-detail-history").top;
    await expect(top).toBeGreaterThanOrEqual(line(canvas) - 1);
    await expect(top).toBeLessThan(line(canvas) + 40);
  } finally {
    spacer.remove();
  }
}

export const APickFromDeepOpensAtItsTop: Story = {
  name: "A pick from deep opens at its top",
  globals: { viewport: { value: "desktop1024" } },
  decorators: [besideTheOpenSidebar],
  play: async ({ canvasElement }) => pickFromDeep(canvasElement, (canvas) => rect(canvas, "section-nav").top),
};

export const MobileAPickFromDeepOpensAtItsTop: Story = {
  name: "Mobile: a pick from deep opens at its top",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => pickFromDeep(canvasElement, (canvas) => rect(canvas, "liability-detail-nav-strip").bottom),
};

// A PHONE has no left: the views are the other details' chip strip under the header (SectionNav `compact`), in one row,
// above the position — and a chip switches the one view as the column does.
export const MobileTheViewsAreChipsUnderTheHeader: Story = {
  name: "Mobile: the views are chips under the header",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("section-nav")).toBeNull();

    const header = rect(canvas, "liability-detail-header");
    const strip = rect(canvas, "liability-detail-nav-strip");
    await expect(strip.top).toBeGreaterThanOrEqual(header.bottom - 1);
    await expect(strip.bottom).toBeLessThanOrEqual(rect(canvas, "liability-detail-position").top);

    const list = within(canvas.getByTestId("section-nav-strip")).getByRole("tablist");
    await expect(list).toHaveAttribute("aria-orientation", "horizontal");
    const first = canvas.getByTestId("liability-detail-tab-all").getBoundingClientRect().top;
    await expect(Math.abs(canvas.getByTestId("liability-detail-tab-limits").getBoundingClientRect().top - first)).toBeLessThan(2);
    // …and nothing runs past the screen.
    const page = canvas.getByTestId("liability-detail-page");
    await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth + 1);

    await pick(canvas, "limits");
  },
};

// BAHASA INDONESIA — the four labels and the nav's spoken name.
async function inIndonesian(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("liability-detail-tab-all")).toHaveTextContent("Semua"), { timeout: 4000 });
  await expect(canvas.getByRole("navigation", { name: "Riwayat dan perubahan batas" })).toBeInTheDocument();
  await expect(VIEWS.map((view) => canvas.getByTestId(`liability-detail-tab-${view}`).textContent)).toEqual([
    "Semua",
    "Piutang",
    "Hutang",
    "Perubahan batas",
  ]);
}

export const InIndonesian: Story = {
  name: "In Indonesian",
  globals: { viewport: { value: "desktop1440" }, locale: "id" },
  decorators: [besideTheOpenSidebar],
  play: async ({ canvasElement }) => {
    await inIndonesian(canvasElement);
    await itemsFitTheColumn(within(canvasElement));
  },
};

// Every item stays inside the 13rem column — a long label wraps onto a second line rather than run past its edge.
async function itemsFitTheColumn(canvas: Canvas) {
  const column = rect(canvas, "section-nav");
  for (const view of VIEWS) {
    const item: HTMLElement = canvas.getByTestId(`liability-detail-tab-${view}`);
    await expect(item.scrollWidth).toBeLessThanOrEqual(item.clientWidth + 1);
    await expect(item.getBoundingClientRect().right).toBeLessThanOrEqual(column.right + 1);
  }
}

export const MobileInIndonesian: Story = {
  name: "Mobile: in Indonesian",
  globals: { viewport: { value: "mobile2" }, locale: "id" },
  play: async ({ canvasElement }) => inIndonesian(canvasElement),
};
