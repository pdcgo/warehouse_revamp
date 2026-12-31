import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";
import { fillIn } from "../../../components/inputs/fillInStory";
import { aWordIsOneRead } from "../../../components/chrome/settledSearchStory";
import { orderClient } from "../../../api/clients";
import { callsOf } from "../../../../.storybook/holdRpc";
import { LocationProbe, routedPage } from "../../../../.storybook/pageStory";
import { testsAt } from "../../../../.storybook/testViewport";
import { teams } from "../../../../.storybook/fixtures";
import { escapeFrom } from "../../../components/chrome/layerStory";
import { Marketplace } from "../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { OrderDateField, OrderDeadlineWindow } from "../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../lib/userEventStory";
import { PickQueuePage } from "../index";
import { LIST_META, HERE, NEW_HERE, filterControls, rowOf } from "./kit";

// THE WAREHOUSE'S ORDER LIST — the filters: the crew's, in the URL, the seller narrowing the rows, and an empty list
// that says why.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/List/Filters",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The ship-by window the last list read asked for — read off the `orderList` spy a story's `beforeEach` sets. */
const deadlineAsked = () =>
  (callsOf(orderClient.orderList).at(-1)! as [{ filter: { shipmentDeadline: OrderDeadlineWindow } }])[0].filter.shipmentDeadline;

/** The crew's filters — search, date, team, marketplace, courier. No "filter type", no second status. */
export const TheFiltersAreTheCrews: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await expect(canvas.getByTestId("warehouse-orders-search")).toBeInTheDocument();
    // On a desktop the date and the team are in the strip; on a phone, in the sheet with the rest.
    const date = canvas.queryByTestId("warehouse-orders-date");
    const team = canvas.queryByTestId("warehouse-orders-team-filter");
    const controls = await filterControls(canvasElement);
    await expect(date ?? controls.getByTestId("warehouse-orders-date")).toBeInTheDocument();
    await expect(team ?? controls.getByTestId("warehouse-orders-team-filter")).toBeInTheDocument();
    await expect(controls.getByTestId("warehouse-orders-marketplace-filter")).toBeInTheDocument();
    await expect(controls.getByTestId("warehouse-orders-courier-filter")).toBeInTheDocument();
  },
};

/**
 * THE SEARCH, THE TEAM AND THE DATE STAY; THE REST ARE A PANEL OF CHIPS
 * (the-warehouse-filters-fold-behind-one-button). On a desktop the strip is the search, the team, the date and Filter;
 * the panel is Batas Kirim, Marketplace, Jasa kirim, Tag and Cetak ulang as chips. A click is a draft — the list does not move;
 * Terapkan applies it and closes the panel, Reset empties the panel and applies nothing.
 */
const AtTheList = routedPage(
  [{ path: "/warehouse-orders", element: <><PickQueuePage /><LocationProbe /></> }],
  "/warehouse-orders",
);

export const TheSearchTheDateAndTheTeamStay: Story = {
  name: "Desktop — the panel's chips apply on Terapkan",
  render: () => <AtTheList />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    const strip = canvas.getByTestId("warehouse-orders-filters");
    // The runner's canvas decides the shell: on a phone the date is in the sheet too (the Mobile story).
    if (!within(strip).queryByTestId("warehouse-orders-date")) return;

    // The strip: search, team, date, Filter — and none of the folded ones.
    await expect(within(strip).getByTestId("warehouse-orders-search")).toBeVisible();
    await expect(within(strip).getByTestId("warehouse-orders-team-filter")).toBeVisible();
    const open = within(strip).getByTestId("warehouse-orders-filters-open");
    await expect(open).toHaveTextContent("Filters");
    for (const id of ["marketplace", "courier", "tag", "reprint"]) {
      await expect(within(strip).queryByTestId(`warehouse-orders-${id}-filter`)).toBeNull();
    }

    // The panel: five groups of chips, each starting at All.
    await userEvent.click(open);
    const panel = await screen.findByTestId("warehouse-orders-filters-sheet");
    await waitFor(() => expect(panel).toBeVisible());
    const groups = [...panel.querySelectorAll("[data-testid$='-filter']")].map((el) => el.getAttribute("data-testid"));
    await expect(groups).toEqual([
      "warehouse-orders-deadline-filter",
      "warehouse-orders-marketplace-filter",
      "warehouse-orders-courier-filter",
      "warehouse-orders-tag-filter",
      "warehouse-orders-reprint-filter",
    ]);
    await expect(within(panel).queryByRole("combobox")).toBeNull();
    // Each All chip is named by what "no narrowing" is held as — 0 for the marketplace and the courier.
    for (const all of ["deadline-chip-all", "marketplace-chip-0", "courier-chip-0", "tag-chip-all", "reprint-chip-all"]) {
      await expect(within(panel).getByTestId(`warehouse-orders-${all}`)).toHaveAttribute("aria-pressed", "true");
    }
    // A marketplace's chip and a courier's carry the logo their badge carries; All carries none
    // (a-marketplace-and-a-courier-carry-their-logo).
    const shopeeChip = within(panel).getByTestId(`warehouse-orders-marketplace-chip-${Marketplace.SHOPEE}`);
    await expect(within(shopeeChip).getByTestId(`brand-logo-marketplace-${Marketplace.SHOPEE}`)).toBeVisible();
    await expect(within(within(panel).getByTestId("warehouse-orders-courier-chip-91")).getByTestId("brand-logo-courier-jne")).toBeVisible();
    await expect(within(within(panel).getByTestId("warehouse-orders-courier-chip-0")).queryByTestId(/^brand-logo-/)).toBeNull();

    // A click is a draft: the chip is chosen, the list and the button's number are not moved.
    const needsReprint = within(panel).getByTestId("warehouse-orders-reprint-chip-on");
    await userEvent.click(needsReprint);
    await expect(needsReprint).toHaveAttribute("aria-pressed", "true");
    await expect(within(strip).queryByTestId("warehouse-orders-filters-count")).toBeNull();
    await expect(canvas.getByTestId("location-search")).not.toHaveTextContent("reprint");

    // Terapkan: applied, the panel closes, the button counts it.
    await userEvent.click(within(panel).getByTestId("warehouse-orders-filters-apply"));
    await waitFor(() => expect(screen.queryByTestId("warehouse-orders-filters-sheet")).not.toBeVisible());
    await waitFor(() => expect(within(strip).getByTestId("warehouse-orders-filters-count")).toHaveTextContent("1"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("reprint=1"));

    // Reopened, it shows what is applied; Reset empties the panel and applies nothing…
    await userEvent.click(open);
    await waitFor(() => expect(screen.getByTestId("warehouse-orders-reprint-chip-on")).toHaveAttribute("aria-pressed", "true"));
    await userEvent.click(screen.getByTestId("warehouse-orders-filters-reset"));
    await expect(screen.getByTestId("warehouse-orders-reprint-chip-all")).toHaveAttribute("aria-pressed", "true");
    await expect(within(strip).getByTestId("warehouse-orders-filters-count")).toHaveTextContent("1");

    // …until Terapkan.
    await userEvent.click(screen.getByTestId("warehouse-orders-filters-apply"));
    await waitFor(() => expect(within(strip).queryByTestId("warehouse-orders-filters-count")).toBeNull());
    await waitFor(() => expect(canvas.getByTestId("location-search")).not.toHaveTextContent("reprint"));
  },
};

/**
 * WHAT THE PANEL IS NARROWING, NAMED (active-filters-are-a-line-of-chips-under-the-strip) — applied, the panel's picks are small chips under the strip in its
 * order, a logo where there is one, each with an × that sets it back at once. The search is not one of them — it fills the
 * strip (the-search-fills-the-strip). Reset is in the strip, after Filter, there from the start and off until something
 * narrows. The panel's foot has Reset and Terapkan both on the right, Terapkan at the end
 * (a-filter-panels-buttons-sit-on-the-right).
 */
export const TheActiveFiltersAreNamed: Story = {
  name: "Desktop — the active filters are a line of chips",
  render: () => <AtTheList />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    const strip = canvas.getByTestId("warehouse-orders-filters");
    // The runner's canvas decides the shell: a phone keeps Reset in its sheet (the Mobile story) — the desktop's rule.
    if (!within(strip).queryByTestId("warehouse-orders-date")) return;
    await expect(canvas.queryByTestId("warehouse-orders-filters-applied")).toBeNull();
    // Reset is there from the start, off; the search takes the room the team, the date and Filter leave, in that order.
    const resetButton = within(strip).getByTestId("warehouse-orders-filters-clear");
    await expect(resetButton).toBeDisabled();
    await expect(resetButton).toHaveTextContent(/^Reset$/);
    const search = within(strip).getByTestId("warehouse-orders-search").parentElement!.getBoundingClientRect();
    const team = within(strip).getByTestId("warehouse-orders-team-filter").getBoundingClientRect();
    const date = within(strip).getByTestId("warehouse-orders-date").getBoundingClientRect();
    await expect(team.left - search.right).toBeLessThan(24);
    await expect(date.left).toBeGreaterThanOrEqual(team.right);
    await expect(strip.getBoundingClientRect().right - resetButton.getBoundingClientRect().right).toBeLessThan(2);

    // The search narrows the list: Reset comes on, but no line — the field already shows what it holds.
    await fillIn(within(strip).getByTestId("warehouse-orders-search"), "INV");
    await waitFor(() => expect(resetButton).toBeEnabled());
    await expect(canvas.queryByTestId("warehouse-orders-filters-applied")).toBeNull();

    await userEvent.click(within(strip).getByTestId("warehouse-orders-filters-open"));
    const panel = await screen.findByTestId("warehouse-orders-filters-sheet");
    await waitFor(() => expect(panel).toBeVisible());
    // Reset and Terapkan, both in the panel's right half, Terapkan at the end.
    const box = panel.getBoundingClientRect();
    const apply = within(panel).getByTestId("warehouse-orders-filters-apply");
    const reset = within(panel).getByTestId("warehouse-orders-filters-reset");
    await expect(reset.getBoundingClientRect().left).toBeGreaterThan(box.left + box.width / 2);
    await expect(reset.getBoundingClientRect().right).toBeLessThan(apply.getBoundingClientRect().left);

    await userEvent.click(within(panel).getByTestId(`warehouse-orders-marketplace-chip-${Marketplace.SHOPEE}`));
    await userEvent.click(within(panel).getByTestId("warehouse-orders-courier-chip-91"));
    await userEvent.click(within(panel).getByTestId("warehouse-orders-reprint-chip-on"));
    await userEvent.click(apply);

    const line = await within(strip).findByTestId("warehouse-orders-filters-applied");
    const chips = [...line.querySelectorAll("[data-testid^='warehouse-orders-filters-applied-']")]
      .map((el) => el.getAttribute("data-testid")!.replace("warehouse-orders-filters-applied-", ""))
      .filter((id) => !id.endsWith("-remove"));
    await expect(chips).toEqual(["marketplace", "courier", "reprint"]);
    const jne = within(line).getByTestId("warehouse-orders-filters-applied-courier");
    await expect(jne).toHaveTextContent("Courier: JNE");
    await expect(within(jne).getByTestId("brand-logo-courier-jne")).toBeVisible();
    await expect(line).not.toHaveTextContent("INV");
    // Small, but not tight: a 24px chip, its logo clear of the round end, a gap between chips.
    const shopee = within(line).getByTestId("warehouse-orders-filters-applied-marketplace").getBoundingClientRect();
    await expect(Math.round(shopee.height)).toBe(24);
    await expect(within(jne).getByTestId("brand-logo-courier-jne").getBoundingClientRect().left - jne.getBoundingClientRect().left).toBeGreaterThanOrEqual(8);
    await expect(jne.getBoundingClientRect().left - shopee.right).toBeGreaterThanOrEqual(8);
    // Reset is not in the line — it is in the strip, after Filter, on the strip's row.
    await expect(within(line).queryByTestId("warehouse-orders-filters-clear")).toBeNull();
    const open = within(strip).getByTestId("warehouse-orders-filters-open").getBoundingClientRect();
    const resetAll = within(strip).getByTestId("warehouse-orders-filters-clear").getBoundingClientRect();
    await expect(resetAll.left).toBeGreaterThan(open.right);
    await expect(Math.abs(resetAll.top - open.top)).toBeLessThan(8);

    // An × sets that one back at once — the address and the button's number follow.
    await userEvent.click(within(line).getByTestId("warehouse-orders-filters-applied-courier-remove"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).not.toHaveTextContent("courier"));
    await waitFor(() => expect(within(strip).getByTestId("warehouse-orders-filters-count")).toHaveTextContent("2"));

    // Reset clears every one — the search too — the line goes, and Reset turns itself off where it is.
    await userEvent.click(within(strip).getByTestId("warehouse-orders-filters-clear"));
    await waitFor(() => expect(canvas.queryByTestId("warehouse-orders-filters-applied")).toBeNull());
    await waitFor(() => expect(resetButton).toBeDisabled());
    await expect(within(strip).getByTestId("warehouse-orders-search")).toHaveValue("");
    await waitFor(() => expect(canvas.getByTestId("location-search")).not.toHaveTextContent("marketplace"));
  },
};

/**
 * BATAS KIRIM IN THE PANEL (the-warehouse-list-filters-by-ship-by-deadline) — All, Overdue, Today, Tomorrow & later as chips,
 * unmarked: the server narrows by it (`shipment_deadline`, #576). Applied it is in the address, a chip under the strip
 * whose × sets it back — and the list read asks for that window.
 */
export const TheDeadlineIsChips: Story = {
  name: "Desktop — ship by, as chips",
  globals: testsAt("desktop1440"),
  beforeEach: () => {
    const spy = spyOn(orderClient, "orderList");
    return () => spy.mockRestore();
  },
  render: () => <AtTheList />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    await expect(deadlineAsked()).toBe(OrderDeadlineWindow.UNSPECIFIED);

    const panel = await filterControls(canvasElement);
    const group = panel.getByTestId("warehouse-orders-deadline-filter");
    await expect(within(group).queryAllByTestId(/^not-implemented-/)).toHaveLength(0);
    const chips = within(group).getAllByTestId(/^warehouse-orders-deadline-chip-/);
    await expect(chips.map((chip) => chip.textContent)).toEqual(["All", "Overdue", "Today", "Tomorrow & later"]);

    await userEvent.click(panel.getByTestId("warehouse-orders-deadline-chip-today"));
    await userEvent.click(panel.getByTestId("warehouse-orders-filters-apply"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("deadline=today"));
    await waitFor(() => expect(deadlineAsked()).toBe(OrderDeadlineWindow.TODAY));
    await expect(await canvas.findByTestId("warehouse-orders-filters-applied-deadline")).toHaveTextContent("Ship-by deadline: Today");
    await userEvent.click(canvas.getByTestId("warehouse-orders-filters-applied-deadline-remove"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).not.toHaveTextContent("deadline"));
    await waitFor(() => expect(deadlineAsked()).toBe(OrderDeadlineWindow.UNSPECIFIED));
  },
};

/** …AND ON A PHONE it is a select like the sheet's others, first of them, a pick reading after its name — and sent. */
export const OnAPhoneTheDeadlineIsASelect: Story = {
  name: "Phone — ship by, as a select",
  globals: { viewport: { value: "mobile2" } },
  beforeEach: () => {
    const spy = spyOn(orderClient, "orderList");
    return () => spy.mockRestore();
  },
  render: () => <AtTheList />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    const sheet = await filterControls(canvasElement);
    const select = sheet.getByTestId("warehouse-orders-deadline");
    await expect(select).toHaveTextContent("All ship-by deadlines");
    await expect(sheet.queryByTestId("warehouse-orders-deadline-chip-all")).toBeNull();
    await expect(within(sheet.getByTestId("warehouse-orders-deadline-filter")).queryAllByTestId(/^not-implemented-/)).toHaveLength(0);

    await userEvent.click(select);
    const overdue = await sheet.findByTestId("warehouse-orders-deadline-option-overdue");
    await waitFor(() => expect(overdue).toBeVisible());
    await userEvent.click(overdue);
    await waitFor(() => expect(select).toHaveTextContent("Ship-by deadline · Overdue"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("deadline=overdue"));
    await waitFor(() => expect(deadlineAsked()).toBe(OrderDeadlineWindow.OVERDUE));
  },
};

/**
 * THE DATE HAS A TYPE PER STATUS (the-warehouse-lists-date-has-a-type-per-status) — created, then the day an order entered
 * each status, named as its tab. Every one is read by the server now (Packing and Cancelled since #576): none is marked,
 * and each sends its window with its own date.
 */
export const TheDateHasATypePerStatus: Story = {
  name: "Desktop — a date type per status",
  globals: testsAt("desktop1440"),
  beforeEach: () => {
    const spy = spyOn(orderClient, "orderList");
    return () => spy.mockRestore();
  },
  render: () => <AtTheList />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    const type = (id: string) => screen.getByTestId(`warehouse-orders-date-field-${id}`);
    /** The window's start and the date it reads, as the last list read asked for them. */
    const asked = () => {
      const [{ filter }] = callsOf(orderClient.orderList).at(-1)! as [{ filter: { createdFromUnix: bigint; dateField: OrderDateField } }];
      return { windowed: filter.createdFromUnix > 0n, by: filter.dateField };
    };

    await userEvent.click(canvas.getByTestId("warehouse-orders-date"));
    const pills = await screen.findByTestId("warehouse-orders-date-field");
    await waitFor(() => expect(pills).toBeVisible());
    const types = [...pills.querySelectorAll("[data-testid^='warehouse-orders-date-field-']")];
    await expect(types.map((el) => el.getAttribute("data-testid")!.replace("warehouse-orders-date-field-", ""))).toEqual([
      "created",
      "confirm",
      "picked",
      "packed",
      "handover",
      "cancelled",
    ]);
    await expect(pills.querySelectorAll('[data-testid^="not-implemented-"]')).toHaveLength(0);

    // Packed: the window goes with it.
    await userEvent.click(type("packed"));
    await userEvent.click(screen.getByTestId("warehouse-orders-date-quick-1m"));
    await waitFor(() => expect(canvas.getByTestId("warehouse-orders-date")).toHaveTextContent("Packed · Last 1 month"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("date=packed"));
    await waitFor(() => expect(asked()).toEqual({ windowed: true, by: OrderDateField.ENTERED_PACKED }));

    // Packing too — the day it entered Pengemasan.
    await userEvent.click(canvas.getByTestId("warehouse-orders-date"));
    await waitFor(() => expect(type("picked")).toBeVisible());
    await userEvent.click(type("picked"));
    await waitFor(() => expect(canvas.getByTestId("warehouse-orders-date")).toHaveTextContent("Packing · Last 1 month"));
    await waitFor(() => expect(asked()).toEqual({ windowed: true, by: OrderDateField.ENTERED_PICKED }));

    // …and Cancelled — the day it was called off. A type does not close the panel: Cancelled is picked in it at once.
    await waitFor(() => expect(type("cancelled")).toBeVisible());
    await userEvent.click(type("cancelled"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("date=cancelled"));
    await waitFor(() => expect(asked()).toEqual({ windowed: true, by: OrderDateField.ENTERED_CANCEL }));
  },
};

/** Closed without Terapkan, the panel's clicks are thrown away — reopened, it shows what is applied. */
export const ClosingThrowsTheDraftAway: Story = {
  name: "Desktop — closing without Terapkan throws the draft away",
  render: () => <AtTheList />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    const strip = canvas.getByTestId("warehouse-orders-filters");
    if (!within(strip).queryByTestId("warehouse-orders-date")) return;

    const open = within(strip).getByTestId("warehouse-orders-filters-open");
    await userEvent.click(open);
    const shopee = await screen.findByTestId(`warehouse-orders-marketplace-chip-${Marketplace.SHOPEE}`);
    await waitFor(() => expect(shopee).toBeVisible());
    await userEvent.click(shopee);
    await expect(shopee).toHaveAttribute("aria-pressed", "true");

    await escapeFrom(screen.getByTestId("warehouse-orders-filters-sheet"));
    await waitFor(() => expect(screen.getByTestId("warehouse-orders-filters-sheet")).not.toBeVisible());
    await expect(canvas.getByTestId("location-search")).not.toHaveTextContent("marketplace");

    await userEvent.click(open);
    await waitFor(() =>
      expect(screen.getByTestId("warehouse-orders-marketplace-chip-0")).toHaveAttribute("aria-pressed", "true"),
    );
  },
};

// THE STEP AND THE FILTERS LIVE IN THE URL (a-lists-filters-live-in-the-url) — opened at a URL, the tab and the search
// are its; another tab is written back beside the search.
const AtFilteredUrl = routedPage(
  [{ path: "/warehouse-orders", element: <><PickQueuePage /><LocationProbe /></> }],
  "/warehouse-orders?step=all&q=melati",
);

export const FiltersLiveInTheUrl: Story = {
  render: () => <AtFilteredUrl />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const search = await canvas.findByTestId("warehouse-orders-search", {}, { timeout: 4000 });
    const location = canvas.getByTestId("location-search");

    await expect(search).toHaveValue("melati");
    await expect(canvas.getByTestId("pick-tab-all")).toHaveAttribute("aria-selected", "true");

    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    await waitFor(() => expect(location).toHaveTextContent("step=confirm"));
    await expect(location).toHaveTextContent("q=melati");
  },
};

/**
 * THE SELLER FILTER NARROWS THE ROWS (the-filter-gains-seller-marketplace-and-courier). Gudang Pusat ships for Toko
 * Melati and Toko Kenanga; picking Kenanga leaves Kenanga's order and drops Melati's.
 */
export const TheSellerFilterNarrowsTheRows: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const kenanga = teams.find((t) => t.teamCode === "SL-02")!;
    const kenangaOrder = HERE.find((o) => o.teamId === kenanga.id)!;

    await userEvent.click(canvas.getByTestId("pick-tab-all"));
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    // In the strip on a desktop, in the sheet on a phone.
    const teamFilter =
      canvas.queryByTestId("warehouse-orders-team-filter") ??
      (await filterControls(canvasElement)).getByTestId("warehouse-orders-team-filter");
    await userEvent.click(within(teamFilter).getByRole("combobox"));

    const option = await screen.findByTestId(`team-select-option-${kenanga.teamCode}`);
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() =>
      expect(
        canvas.queryByTestId(`pick-queue-row-${NEW_HERE[0]!.id}`) ?? canvas.queryByTestId(`pick-queue-block-${NEW_HERE[0]!.id}`),
      ).toBeNull(),
    );
    await rowOf(canvasElement, kenangaOrder.id);
    // Every option is a selling team, so the pick reads as its name alone (a-one-type-picker-shows-the-name-alone).
    await expect(within(teamFilter).queryByTestId(`team-type-badge-${kenanga.type}`)).toBeNull();
  },
};

// NOTHING MATCHES (an-empty-list-shows-a-hint) — opened at a search no order has.
const AtNoMatch = routedPage(
  [{ path: "/warehouse-orders", element: <PickQueuePage /> }],
  "/warehouse-orders?step=all&q=zzz-no-such-order",
);

/**
 * AN EMPTY LIST SAYS WHY AND WHAT NEXT (an-empty-list-shows-a-hint): a search that matches nothing shows the hint with
 * its own Clear Filters, the pager stays on screen, and clearing brings the rows back.
 */
export const NothingMatchesSaysSoAndClears: Story = {
  render: () => <AtNoMatch />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByTestId("pick-queue-empty", {}, { timeout: 4000 });

    await expect(empty).toHaveTextContent("No orders match these filters.");
    await expect(canvas.getByTestId("pick-queue-pager")).toBeInTheDocument();

    await userEvent.click(within(empty).getByTestId("pick-queue-empty-clear"));
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    await expect(canvas.getByTestId("warehouse-orders-search")).toHaveValue("");
  },
};

// A TYPED WORD IS ONE READ, AND ITS KEYS DRAW THE SEARCH BOX ALONE (#500,
// the-list-searches-settle-in-their-box-warehouse-first): the box holds the word while it is typed (SettledSearch) and
// hands the list the word once typing pauses — no key draws the strip, so none draws the page or a row, and no prefix
// of the word is ever asked. The cards' figures follow the Team filter alone, so the word is the list's one read.
export const ATypedWordIsOneRead: Story = {
  name: "A typed word is one read",
  play: async ({ canvasElement }) => {
    await aWordIsOneRead(canvasElement, {
      search: "warehouse-orders-search",
      strip: "warehouse-orders-filters",
      word: "raha",
      reads: [[orderClient, "orderList"]],
    });
  },
};
