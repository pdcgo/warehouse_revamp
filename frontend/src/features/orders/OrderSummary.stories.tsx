import { Badge } from "@chakra-ui/react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, screen, waitFor, within } from "storybook/test";

import { layerHears } from "../../components/chrome/layerStory";
import { userEvent } from "../../lib/userEventStory";
import { OrderSummary } from "./OrderSummary";
import { formatRupiahCompact } from "../../lib/money";
import type { OrderSummaryRow } from "./stat";
import { orderSummaryTotal } from "./stat";

// THE SUMMARY ABOVE THE ORDER LIST — a card per pile under All, one status's figures as cards under its tab, and the dialog a
// card opens (a-statistics-card-opens-its-figures).
//
// The rules pinned here are the ones that make it safe to put money over a work queue: a cost that
// was never recorded must never render as a zero, the margin must come off the GOODS and not off the
// total, and the strip picks and filters nothing — a card only opens its own figures.
//
// ⚠ THE ROWS ARE KEYED BY THE CALLER'S OWN NAMES, not by the proto enum — the screen's vocabulary is
// the owner's eight statuses and the contract carries six, differently named. That is why the badge
// arrives as a prop: naming and colouring a pile is the page's job, not this component's.

function priced(key: string, count: number, value: number): OrderSummaryRow {
  // What the platform actually paid sits a little under our quote, which is the whole reason the
  // margin is measured against it rather than against `value`.
  const mpValue = Math.trunc((value * 98) / 100);

  return {
    key,
    onTheWire: true,
    count,
    value,
    mpValue,
    goodsCost: Math.trunc((mpValue * 62) / 100),
    fees: 3_000 * count,
    marginUnknown: 0,
    itemCount: count * 3,
  };
}

const ROWS: OrderSummaryRow[] = [
  priced("pending", 2, 430_000),
  // ⚠ THE ONE NOTHING IS PRICED IN. Its revenue, cost and fees are 0 because there is nothing to add,
  // and `marginUnknown === count` is what tells the screen that 0 is an absence rather than an amount.
  {
    key: "processed",
    onTheWire: true,
    count: 1,
    value: 420_000,
    mpValue: 0,
    goodsCost: 0,
    fees: 0,
    marginUnknown: 1,
    itemCount: 3,
  },
  priced("shipped", 2, 640_000),
  priced("cancel", 1, 360_000),
  // ⚠ A STAGE THE CONTRACT HAS NO STATUS FOR — `completed` is one of the owner's eight and the enum
  // has no value for it, so every figure is unknown rather than zero.
  {
    key: "completed",
    onTheWire: false,
    count: 0,
    value: 0,
    mpValue: null,
    goodsCost: null,
    fees: null,
    marginUnknown: null,
    itemCount: null,
  },
];

const TOTAL = orderSummaryTotal(ROWS);

const BLANK = ROWS.map((row) => ({
  ...row,
  mpValue: null,
  goodsCost: null,
  fees: null,
  marginUnknown: null,
  itemCount: null,
}));

const badge = (row: OrderSummaryRow) => <Badge colorPalette="gray">{row.key}</Badge>;

const nameOf = (row: OrderSummaryRow) => row.key;

/** The dialog a card opens, once it hears. */
async function figuresOf(canvasElement: HTMLElement, card: string) {
  await userEvent.click(within(canvasElement).getByTestId(card));
  const dialog = await screen.findByTestId("order-summary-dialog");
  await layerHears(dialog);

  return within(dialog);
}

const meta = {
  title: "Features/Orders/OrderSummary",
  component: OrderSummary,
  parameters: {
    docs: {
      description: {
        component:
          "The order list's summary. Under All it is a card per pile plus a total — how many orders, their pieces and what they are worth, the amount short; a card opens its seven figures as a dialog (a phone's drawer), with a pill per pile inside it. Under one status it is that status's own figures as cards: Tx, items, UPT, value, ATV, purchase value, gross margin. Every full figure copies as the bare number. It sits below the status tabs and picks nothing; no card is highlighted. A figure the contract does not carry is an em-dash, never a zero, and a pile where no order has a recorded cost shows no margin at all rather than a confident 100%.",
      },
    },
  },
  args: { rows: ROWS, total: TOTAL, badge, nameOf },
} satisfies Meta<typeof OrderSummary>;

export default meta;
type Story = StoryObj<typeof meta>;

// ── The states worth looking at ─────────────────────────────────────────────────────────────────

export const NoStatusFilter: Story = {};

export const AStatusSelected: Story = {
  args: { selectedKey: "shipped" },
};

// Every figure the contract does not carry, as `orderSummaryRows` returns them before any sample
// filler runs. This is what the strip looks like honestly.
export const NothingButTheCensus: Story = {
  args: { rows: BLANK, total: orderSummaryTotal(BLANK) },
};

// ── The rules worth failing on ──────────────────────────────────────────────────────────────────

// UNDER ALL STATUS, THE PILES — every status side by side with the total, and no measure strip.
export const AllStatusShowsEveryPile: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("order-summary")).toHaveAttribute("data-pile", "total");
    await expect(canvas.getByTestId("order-summary-total")).toBeInTheDocument();
    for (const row of ROWS) {
      await expect(canvas.getByTestId(`order-summary-row-${row.key}`)).toBeInTheDocument();
    }
    await expect(canvas.queryByTestId("order-summary-measures")).toBeNull();
  },
};

// ⚠ UNDER ONE STATUS, ITS OWN FIGURES AS CARDS — and the other piles are gone (owner: *"statistik untuk
// setiap status cuma ada di all status"*). There is no line under the cards any more: on a status tab
// its measures ARE the cards.
export const AStatusShowsItsOwnFiguresAsCards: Story = {
  args: { selectedKey: "shipped" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("order-summary")).toHaveAttribute("data-pile", "shipped");
    await expect(canvas.getByTestId("order-summary-measure-value")).toHaveTextContent("Rp 640.000");
    await expect(canvas.getByTestId("order-summary-measure-tx")).toHaveTextContent("2");
    await expect(canvas.getByTestId("order-summary-measure-atv")).toHaveTextContent("Rp 320.000");

    await expect(canvas.queryByTestId("order-summary-total")).toBeNull();
    for (const row of ROWS) {
      await expect(canvas.queryByTestId(`order-summary-row-${row.key}`)).toBeNull();
    }
  },
};

// ⚠ A COST THAT WAS NEVER RECORDED IS NOT ZERO. `order.proto` says a goods_cost of 0 means the goods were
// never restocked through this system — unknown, not free. Rendered as a number it produced a pile
// reading "Rp 0 · margin 100%", which is the most confident wrong figure this screen could print.
export const APileWithNoRecordedCostShowsNoMargin: Story = {
  args: { selectedKey: "processed" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("order-summary-measure-spend")).toHaveTextContent("—");
    const margin = canvas.getByTestId("order-summary-measure-margin");
    await expect(margin).toHaveTextContent("—");
    // …and never a percentage, which is what made the zero look measured.
    await expect(margin).not.toHaveTextContent("%");

    // The note says there is no margin, rather than pointing at "the rest" when there is no rest.
    await expect(canvas.getByTestId("order-summary-cost-unknown")).toHaveTextContent(
      /no margin to show/i,
    );
  },
};

// …and when SOME are priced the margin stands, with the note saying how many it left out. The reader
// needs the figure AND its population; either alone is misleading.
export const APartlyPricedTotalSaysHowManyItLeftOut: Story = {
  play: async ({ canvasElement }) => {
    // Under the piles there is no margin to qualify — the note is in the dialog, under the total's.
    await expect(within(canvasElement).queryByTestId("order-summary-cost-unknown")).toBeNull();

    const note = (await figuresOf(canvasElement, "order-summary-total")).getByTestId("order-summary-dialog-cost-unknown");
    await expect(note).toHaveTextContent("1");
    await expect(note).toHaveTextContent(String(TOTAL.count));
    await expect(note).not.toHaveTextContent(/no margin to show/i);
  },
};

// ⚠ THE MARGIN IS MEASURED AGAINST WHAT THE PLATFORM PAID, AND THE FEES ARE INSIDE THE COST
// (owner, 2026-09-28): `margin = harga MP − total beli`, `persentase = margin ÷ harga MP`.
//
// The shipped pile is 2 orders worth 640.000 of our own quote, of which the marketplace took 98%
// (627.200); the goods cost 62% of that (388.864) and the warehouse charges 3.000 an order (6.000).
// So the margin is 232.336 and the share is 37%.
//
// ⚠ THE TWO WRONG ANSWERS ARE BOTH CLOSE ENOUGH TO LOOK RIGHT, which is why this is pinned:
//
//   38%    → the fees were left out of total beli
//   36,3%  → it divided by OUR total instead of the marketplace's
//
// This replaced an assertion of 36% for `subtotal − cogs` over `subtotal` (the old columns) — a formula that also
// happens to be `order.proto`'s own, and answered a question the owner had not asked.
export const TheMarginIsMeasuredAgainstTheMarketplacePrice: Story = {
  args: { selectedKey: "shipped" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const margin = canvas.getByTestId("order-summary-measure-margin");
    await expect(margin).toHaveTextContent("Rp 232.336");
    await expect(margin).toHaveTextContent("37%");
    await expect(margin).not.toHaveTextContent("38%");
    await expect(margin).not.toHaveTextContent("36,3%");
  },
};

// ⚠ A CARD IS A HEADLINE, NOT SEVEN FIGURES — how many orders, then their pieces and what they are worth, the amount short
// enough to stand beside the pieces. The rest is one click away.
export const ACardIsAHeadline: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const card = canvas.getByTestId("order-summary-row-shipped");
    await expect(within(card).getByTestId("order-summary-row-shipped-value")).toHaveTextContent("2");
    await expect(card).toHaveTextContent(/tx/);
    await expect(within(card).getByTestId("order-summary-row-shipped-items")).toHaveTextContent("6");
    await expect(within(card).getByTestId("order-summary-row-shipped-worth")).toHaveTextContent(formatRupiahCompact(640_000));
    // Not the supporting measures.
    await expect(card).not.toHaveTextContent("UPT");
    await expect(card).not.toHaveTextContent("%");
  },
};

// A CARD OPENS ITS SEVEN FIGURES, a line each, in the strip's own order; the total reads any pile from its pills. Each copies
// as the bare number — 640000, never "Rp 640.000" — for a sheet.
export const ACardOpensItsFigures: Story = {
  play: async ({ canvasElement }) => {
    const figures = await figuresOf(canvasElement, "order-summary-total");

    for (const key of ["tx", "items", "upt", "value", "atv", "spend", "margin"]) {
      await expect(figures.getByTestId(`order-summary-dialog-${key}`)).toBeVisible();
    }
    await expect(figures.getByTestId("order-summary-dialog-tx")).toHaveTextContent(String(TOTAL.count));

    await userEvent.click(figures.getByTestId("order-summary-pick-shipped"));
    await expect(figures.getByTestId("order-summary-dialog-value")).toHaveTextContent("Rp 640.000");
    await expect(figures.getByTestId("order-summary-dialog-value-copy")).toHaveAccessibleName("Copy: 640000");
    await expect(figures.getByTestId("order-summary-dialog-margin-copy")).toHaveAccessibleName("Copy: 232336");
    await expect(figures.getByTestId("order-summary-dialog-upt-copy")).toHaveAccessibleName("Copy: 3");

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("order-summary-dialog")).toBeNull());

    // Opened again it starts at the whole card, whatever was picked before.
    const again = await figuresOf(canvasElement, "order-summary-total");
    await expect(again.getByTestId("order-summary-dialog-tx")).toHaveTextContent(String(TOTAL.count));
  },
};

// A card that is ONE status has nothing to choose between: no pills, its own figures.
export const ACardOfOneStatusHasNoPills: Story = {
  play: async ({ canvasElement }) => {
    const figures = await figuresOf(canvasElement, "order-summary-row-shipped");

    await expect(figures.getByTestId("order-summary-dialog-value")).toHaveTextContent("Rp 640.000");
    await expect(figures.queryByTestId(/^order-summary-pick-/)).toBeNull();
  },
};

// A CARD THAT ADDS UP SEVERAL STATUSES — Proses Gudang — offers its own piles, and no others.
export const ACardOfSeveralStatusesOffersThem: Story = {
  args: { underOf: (row) => (row.key === "shipped" ? [priced("packed", 1, 200_000), priced("handed", 1, 440_000)] : undefined) },
  play: async ({ canvasElement }) => {
    const figures = await figuresOf(canvasElement, "order-summary-row-shipped");

    await expect(figures.getAllByTestId(/^order-summary-pick-/).map((pill) => pill.textContent)).toEqual(["All", "packed", "handed"]);
    await userEvent.click(figures.getByTestId("order-summary-pick-packed"));
    await expect(figures.getByTestId("order-summary-dialog-value")).toHaveTextContent("Rp 200.000");
  },
};

// ⚠ THE STRIP PICKS NOTHING (owner). On a status tab the figures are the cards: the only thing to press in one is its copy,
// and there is no dialog behind it.
export const AStatussCardsOnlyCopy: Story = {
  args: { selectedKey: "shipped" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("order-summary-measure-value-copy")).toHaveAccessibleName("Copy: 640000");
    for (const button of within(canvas.getByTestId("order-summary")).getAllByRole("button")) {
      await expect(button.dataset.testid).toMatch(/^order-summary-measure-.*-copy$/);
    }
    fireEvent.click(canvas.getByTestId("order-summary-measure-value"));
    await expect(screen.queryByTestId("order-summary-dialog")).toBeNull();
  },
};

// ⚠ NO CARD IS HIGHLIGHTED EITHER (owner). Every card draws identically whatever the tab says — the
// active tab sits directly above the strip and already names the pile, so marking the card as well
// says it twice.
export const NoCardIsHighlighted: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const cards = [
      canvas.getByTestId("order-summary-total"),
      ...ROWS.map((row) => canvas.getByTestId(`order-summary-row-${row.key}`)),
    ];

    const backgrounds = new Set(cards.map((el) => getComputedStyle(el).backgroundColor));
    const borders = new Set(cards.map((el) => getComputedStyle(el).borderColor));

    await expect(backgrounds.size).toBe(1);
    await expect(borders.size).toBe(1);
  },
};

// ⚠ A PILE THE CONTRACT CANNOT HOLD IS UNKNOWN, NOT ZERO. `completed` is one of the owner's eight
// statuses and the enum has no value for it — so "0 orders are completed" is a claim the contract
// cannot make, and printing it would be the confident-zero mistake one level up from a goods_cost of 0.
export const APileTheContractCannotHoldIsUnknown: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const card = canvas.getByTestId("order-summary-row-completed");
    await expect(card).toHaveTextContent("—");
    await expect(card).not.toHaveTextContent("Rp 0");
    await expect(card).not.toHaveTextContent("0 tx");
  },
};

// …and its own tab refuses every figure, the count and the value included.
export const ItsOwnTabRefusesEveryFigure: Story = {
  args: { selectedKey: "completed" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    for (const key of ["value", "tx", "items", "upt", "atv", "spend", "margin"]) {
      await expect(canvas.getByTestId(`order-summary-measure-${key}`)).toHaveTextContent("—");
    }
  },
};

// The total is the rows added up, so it cannot disagree with the cards beside it. Read off the
// rendering rather than recomputed here — a test doing its own arithmetic would pass while the
// screen showed something else.
export const TheTotalAgreesWithTheCardsBesideIt: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("order-summary-total-value")).toHaveTextContent(String(TOTAL.count));
    // 430 + 420 + 640 + 360, summed from the rows rather than sent separately by the server.
    const figures = await figuresOf(canvasElement, "order-summary-total");
    await expect(figures.getByTestId("order-summary-dialog-value")).toHaveTextContent("Rp 1.850.000");
  },
};

// A figure the contract does not carry is an em-dash everywhere it appears — never a 0 that reads as
// a measured result.
export const AFigureTheContractDoesNotCarryIsADash: Story = {
  args: { rows: BLANK, total: orderSummaryTotal(BLANK) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The count and the transaction value are real and still render.
    await expect(canvas.getByTestId("order-summary-total-items")).toHaveTextContent("—");
    const figures = await figuresOf(canvasElement, "order-summary-total");
    await expect(figures.getByTestId("order-summary-dialog-value")).toHaveTextContent("Rp 1.850.000");
    const margin = figures.getByTestId("order-summary-dialog-margin");
    await expect(margin).toHaveTextContent("—");
    // Nothing to copy where there is no figure.
    await expect(figures.queryByTestId("order-summary-dialog-margin-copy")).toBeNull();

    // …and with no cost recorded anywhere, there is no note to write either.
    await expect(figures.queryByTestId("order-summary-dialog-cost-unknown")).toBeNull();
  },
};

// The same refusal on a status tab: the count and the value are real, everything built on a cost is a
// dash.
export const OnAStatusTabTheMissingFiguresAreDashes: Story = {
  args: { rows: BLANK, total: orderSummaryTotal(BLANK), selectedKey: "shipped" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("order-summary-measure-value")).toHaveTextContent("Rp 640.000");
    for (const key of ["items", "upt", "spend", "margin"]) {
      await expect(canvas.getByTestId(`order-summary-measure-${key}`)).toHaveTextContent("—");
    }
  },
};
