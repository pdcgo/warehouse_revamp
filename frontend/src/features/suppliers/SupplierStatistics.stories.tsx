import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, pickTeam, routedPage } from "../../../.storybook/pageStory";
import { teams } from "../../../.storybook/fixtures";
import { dayAgo } from "../../../.storybook/supplierFigureFixtures";
import { supplierExportScenario } from "../../../.storybook/supplierExportScenario";
import { supplierAnalyticClient } from "../../api/clients";
import { toastSays } from "../../components/feedback/toastStory";
import { GroupType } from "../../gen/warehouse/analytic_base/v1/analytic_pb";
import { jakartaWindowOf } from "../../lib/jakartaDay";
import { formatRupiah } from "../../lib/money";
import { userEvent } from "../../lib/userEventStory";
import { SupplierStatistics, description } from "./SupplierStatistics";

// A SUPPLIER'S STATISTICS TAB (the-figures-are-a-statistics-tab-and-a-supplier-report, the-figures-screens-are-accepted)
// — on both supplier details. The stub serves supplier_service's figures from supplierFigureFixtures.ts.
//
// PT Sumber Makmur (31) in the last month — three accepts, and a fourth 40 days back that no default window counts:
//
//   2 days ago   Toko Melati    Beras  40 good  Rp 2.000.000 · 1 short Rp 50.000 · 2 broken Rp 100.000
//   5 days ago   Toko Kenanga   Gula   60 good  Rp   900.000 ·                    · 3 broken Rp  45.000
//   12 days ago  Toko Melati    Beras  30 good  Rp 1.500.000 ·                    · 1 broken Rp  50.000
//   ─────────────────────────────────────────────────────────────────────────────────────────────────
//   the window                         130 good Rp 4.400.000 · 1 short Rp 50.000 · 6 broken Rp 195.000 — 4,4% broken
//
// …and sold, on the same days (Penjualan, penjualan-is-the-selling-value-on-the-order-day): 30 Beras Rp 1.950.000, 50 Gula
// Rp 975.000, 20 Beras Rp 1.300.000 — 100 units, Rp 4.225.000 in the window.
//
// By warehouse (the-supplier-reports-carry-the-warehouse): the Beras was received at, and sold from, Gudang Pusat (11) —
// 70 · Rp 3.500.000, 1 short, 3 broken, 50 sold for Rp 3.250.000; the Gula at Gudang Cabang (14) — 60 · Rp 900.000,
// 3 broken, 50 sold for Rp 975.000.

const MELATI = teams.find((t) => t.id === 12n)!;

// formatRupiah uses a no-break space; toHaveTextContent normalises the element's whitespace.
const rp = (amount: bigint) => formatRupiah(amount).replace(/\s/g, " ");

const meta = {
  title: "Features/Suppliers/SupplierStatistics",
  component: SupplierStatistics,
  args: { supplierId: 31n },
  parameters: { signedIn: true, docs: { description: { component: description } } },
  beforeEach: asTeam(MELATI.id),
} satisfies Meta<typeof SupplierStatistics>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("statistics-summary-restocked-value")).not.toHaveTextContent("—"), {
    timeout: 3000,
  });
  return canvas;
}

// The By Product view — its own page within the tab (the-statistics-tab-is-two-views).
async function openByProduct(canvas: ReturnType<typeof within>) {
  await userEvent.click(canvas.getByTestId("statistics-view-product"));
  await waitFor(() => expect(canvas.getByTestId("statistics-view-product")).toHaveAttribute("aria-selected", "true"));
  return canvas.findByTestId("statistics-products", {}, { timeout: 3000 });
}

// ── The states worth looking at ─────────────────────────────────────────────────────────────────

export const Default: Story = {};

export const OneTeamPicked: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await pickTeam(canvas.getByTestId("statistics-team"), MELATI.teamCode);
  },
};

export const Monthly: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("statistics-grain-month"));
  },
};

// Another team keeps it — Toko Kenanga's UD Makmur Jaya, as read from Discover.
export const AnotherTeamsSupplier: Story = { args: { supplierId: 34n } };

// The page's Gudang terkait chip on Gudang Pusat — the tab reads that warehouse's rows only.
export const UnderAWarehouseChip: Story = { args: { warehouseId: 11n } };

// ── The rules worth failing on ──────────────────────────────────────────────────────────────────

// The headline is the WHOLE window — every team's restocks by default (every-selling-team-sees-every-teams-figures) —
// never the page of periods under it, and never the accept 40 days back.
export const TheHeadlineIsTheWholeWindow: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("statistics-summary-restocked-value")).toHaveTextContent(rp(4_400_000n));
    await expect(canvas.getByTestId("statistics-summary-restocked-units")).toHaveTextContent("130 units");
    await expect(canvas.getByTestId("statistics-summary-lost-value")).toHaveTextContent(rp(50_000n));
    await expect(canvas.getByTestId("statistics-summary-broken-value")).toHaveTextContent(rp(195_000n));
    // 6 broken of 137 received — broken beside restocked, never inside it — and 1 lost of 137. Each rate sits in its own
    // card, beside its figure, in its tone (the-loss-rates-sit-in-their-cards).
    await expect(canvas.getByTestId("statistics-summary-broken-rate")).toHaveTextContent("4,4%");
    await expect(canvas.getByTestId("statistics-summary-lost-rate")).toHaveTextContent("0,7%");
    await expect(canvas.queryByTestId("statistics-summary-rate")).toBeNull();
  },
};

// Every day of the window is a row, NEWEST first — a quiet day included, or it reads as a day that did not load.
export const EveryDayIsARowNewestFirst: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const table = canvas.getByTestId("statistics-series");
    const rows = within(table).getAllByRole("row").slice(1);
    await expect(rows).toHaveLength(10);
    await expect(rows[0]).toHaveAttribute("data-testid", `statistics-series-row-${dayAgo(0)}`);

    // Today is quiet — a muted 0 per figure, no "Rp 0" under it; two days ago is Toko Melati's 40 Beras.
    await expect(within(rows[0]!).queryByText("Rp 0")).toBeNull();
    await expect(
      within(canvas.getByTestId(`statistics-series-row-${dayAgo(2)}`)).getByText(rp(2_000_000n)),
    ).toBeVisible();
  },
};

// A coarser grain is the same figures rolled up — each month of the window holds its own accepts.
export const TheMonthsAddUpToTheWindow: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("statistics-grain-month"));

    // Each fixture accept, filed under its own month.
    const byMonth = new Map<string, bigint>();
    for (const [daysAgo, value] of [
      [2, 2_000_000n],
      [5, 900_000n],
      [12, 1_500_000n],
    ] as const) {
      const month = `${dayAgo(daysAgo).slice(0, 7)}-01`;
      byMonth.set(month, (byMonth.get(month) ?? 0n) + value);
    }

    for (const [month, value] of byMonth) {
      const row = await canvas.findByTestId(`statistics-series-row-${month}`);
      await expect(within(row).getByText(rp(value))).toBeInTheDocument();
    }
  },
};

// Picking a team narrows every number to its restocks (the-team-filter-picks-any-selling-team) — Toko Melati's two
// Beras accepts — and the by-product table drops its Team column, which would say that one name on every row.
export const PickingATeamNarrowsEveryNumber: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(within(await openByProduct(canvas)).getByText("Team")).toBeInTheDocument();

    await pickTeam(canvas.getByTestId("statistics-team"), MELATI.teamCode);

    await waitFor(() =>
      expect(canvas.getByTestId("statistics-summary-restocked-value")).toHaveTextContent(rp(3_500_000n)),
    );
    await expect(within(canvas.getByTestId("statistics-products")).queryByText("Team")).not.toBeInTheDocument();
  },
};

// Product Grouped: the restocking team's product, the largest value first, each row naming its team
// (every-accepted-line-links-its-own-product) — Toko Melati's Beras, then Toko Kenanga's Gula.
export const EachProductNamesItsTeam: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const table = await openByProduct(canvas);

    await waitFor(() => expect(within(table).getByText("Beras Pandan Wangi 5kg")).toBeVisible());

    const rows = within(table).getAllByRole("row").slice(1);
    await expect(rows.map((r) => r.getAttribute("data-testid"))).toEqual([
      "statistics-product-row-12|74",
      "statistics-product-row-13|73",
    ]);
    await expect(
      within(table)
        .getAllByTestId("statistics-product-team")
        .map((cell) => cell.textContent),
    ).toEqual(["Toko Melati", "Toko Kenanga"]);
  },
};

// A supplier nothing was restocked from in the window says so once — no headline of zeroes over a table of zeroes.
export const NothingRestockedSaysSo: Story = {
  args: { supplierId: 33n },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId("statistics-empty", {}, { timeout: 3000 })).toHaveTextContent(
      "Nothing was restocked from this supplier in this period.",
    );
  },
};

// ── Two views (`the-statistics-tab-is-two-views`) ────────────────────────────────────────────────────────────

// OVER TIME AND BY PRODUCT ARE TWO VIEWS — one open at a time, Over Time first. The grain belongs to Over Time only.
export const TwoViewsOverTimeFirst: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("statistics-view-time")).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getByTestId("statistics-series")).toBeVisible();
    await expect(canvas.queryByTestId("statistics-products")).toBeNull();
    await expect(canvas.getByTestId("statistics-grain")).toBeVisible();

    await openByProduct(canvas);
    // The grain is drawn by the view itself — gone in the render that switched it, so one read holds.
    await expect(canvas.queryByTestId("statistics-grain")).toBeNull();
    // The Over Time panel leaves on its exit (unmountOnExit): a frame or more after the switch, later on a loaded PC —
    // wait for it to go rather than read it once.
    await waitFor(() => expect(canvas.queryByTestId("statistics-series")).toBeNull(), { timeout: 3000 });
    // The headline is the window, on both views.
    await expect(canvas.getByTestId("statistics-summary")).toBeVisible();
  },
};

// SWITCHING VIEW KEEPS THE QUESTION — the team picked on Over Time still narrows By Product.
export const SwitchingViewKeepsTheTeam: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await pickTeam(canvas.getByTestId("statistics-team"), MELATI.teamCode);
    await waitFor(() =>
      expect(canvas.getByTestId("statistics-summary-restocked-value")).toHaveTextContent(rp(3_500_000n)),
    );

    const table = await openByProduct(canvas);
    await waitFor(() => expect(within(table).getAllByRole("row").slice(1)).toHaveLength(1));
    await expect(within(table).queryByText("Team")).not.toBeInTheDocument();
  },
};

// ── The total, the rates, the grain, the hover (`the-total-leads-the-figures`, `a-figures-row-lights-up`) ─────────────

// A RATE IS IN ITS FIGURE'S TONE — broken red, lost amber, the same colour as the number beside it.
export const ARateWearsItsFiguresTone: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const brokenValue = canvas.getByTestId("statistics-summary-broken-value").querySelector("span")!;
    const brokenRate = canvas.getByTestId("statistics-summary-broken-rate");
    await expect(getComputedStyle(brokenRate).color).toBe(getComputedStyle(brokenValue).color);

    const lostValue = canvas.getByTestId("statistics-summary-lost-value").querySelector("span")!;
    const lostRate = canvas.getByTestId("statistics-summary-lost-rate");
    await expect(getComputedStyle(lostRate).color).toBe(getComputedStyle(lostValue).color);
    await expect(getComputedStyle(lostRate).color).not.toBe(getComputedStyle(brokenRate).color);
  },
};

// THE TOTAL LEADS — every unit received, good, short and broken, and its value — so a percentage has its whole on
// screen, and says so: "1 unit · 0,7% of total" (the-total-leads-the-figures).
export const TheTotalLeads: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const total = canvas.getByTestId("statistics-summary-total");
    await expect(total).toHaveAttribute("data-emphasis");
    await expect(canvas.getByTestId("statistics-summary").firstElementChild).toBe(total);
    // 130 + 1 + 6 units; Rp 4.400.000 + 50.000 + 195.000.
    await expect(canvas.getByTestId("statistics-summary-total-value")).toHaveTextContent(rp(4_645_000n));
    await expect(canvas.getByTestId("statistics-summary-total-units")).toHaveTextContent("137 units");

    await expect(canvas.getByTestId("statistics-summary-lost")).toHaveTextContent("1 unit · 0,7% of total");
    await expect(canvas.getByTestId("statistics-summary-broken")).toHaveTextContent("6 units · 4,4% of total");
  },
};

// The grain sits RIGHT of the window it cuts.
export const TheGrainIsRightOfTheWindow: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const range = canvas.getByTestId("statistics-range").getBoundingClientRect();
    const grain = canvas.getByTestId("statistics-grain").getBoundingClientRect();
    await expect(grain.left).toBeGreaterThan(range.left);
  },
};

// NO ROW LIGHTS UP under the pointer (a-table-row-lights-up, reversed — the owner: *"i change my mind, no hover"*):
// the pointed row's cells keep the ground they rest on, the band or the surface. Driven by `data-hover`, which
// Chakra's `_hover` honours — a synthetic pointer sets no CSS `:hover`.
export const AFiguresRowDoesNotLightUp: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const row = canvas.getByTestId(`statistics-series-row-${dayAgo(2)}`);
    const cells = within(row).getAllByRole("cell");
    const resting = cells.map((cell) => getComputedStyle(cell).backgroundColor);
    row.setAttribute("data-hover", "");
    // A beat past the hover's 120ms, so a light easing in would have landed.
    await new Promise((r) => setTimeout(r, 300));
    await expect(cells.map((cell) => getComputedStyle(cell).backgroundColor)).toEqual(resting);
  },
};

// The view is picked FIRST — its tab row sits over the filters, since it decides which filters there are.
export const TheViewIsOverTheFilters: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const views = canvas.getByTestId("statistics-views").getBoundingClientRect();
    const team = canvas.getByTestId("statistics-team").getBoundingClientRect();
    await expect(views.bottom).toBeLessThanOrEqual(team.top);
  },
};

// EACH RATE IS ITS OWN COLUMN, right after its figure — Hilang · Tingkat hilang · Rusak · Tingkat rusak — in the figure's
// tone once there is any (the-loss-rates-are-their-own-columns).
export const EachRateFollowsItsFigure: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const headers = within(canvas.getByTestId("statistics-series"))
      .getAllByRole("columnheader")
      .map((h) => h.textContent);
    // Sales sits right after Restocked (sales-sit-beside-restocked) — real, unmarked.
    await expect(headers).toEqual([
      "Period",
      "Restocked",
      "Sales",
      "Lost in shipping",
      "Lost rate",
      "Broken in shipping",
      "Broken rate",
    ]);

    // 2 broken of 43 received on that day; 1 lost.
    const row = canvas.getByTestId(`statistics-series-row-${dayAgo(2)}`);
    const broken = within(row).getByTestId("figure-broken-rate");
    await expect(broken).toHaveTextContent("4,7%");
    await expect(within(row).getByTestId("figure-lost-rate")).toHaveTextContent("2,3%");
    await expect(getComputedStyle(broken).color).not.toBe(getComputedStyle(within(row).getByTestId("figure-lost-rate")).color);
  },
};

// ── On a phone ────────────────────────────────────────────────────────────────────────────────────

// A PHONE: a period is a block that reads the desktop's columns — restocked, then lost and broken each with its rate
// beside it (a-phone-figures-block-reads-the-columns); a quiet period is one thin line (a-quiet-period-is-one-line-on-a-phone);
// the cards carry no note (a-phone-card-shows-no-note).
export const Mobile: Story = {
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const busy = canvas.getByTestId(`statistics-series-row-${dayAgo(2)}`);
    await expect(busy).toHaveTextContent("Restocked 40");
    await expect(within(busy).getByTestId(`statistics-series-row-${dayAgo(2)}-lost`)).toHaveTextContent("Lost 1 · 2,3%");
    await expect(within(busy).getByTestId(`statistics-series-row-${dayAgo(2)}-broken`)).toHaveTextContent("Broken 2 · 4,7%");
    await expect(busy).not.toHaveTextContent("% broken");

    const quiet = canvas.getByTestId(`statistics-series-row-${dayAgo(0)}`);
    await expect(quiet).toHaveAttribute("data-quiet", "true");
    await expect(quiet).toHaveTextContent("nothing restocked");

    await expect(canvas.queryByTestId("statistics-summary-total-note")).toBeNull();
  },
};

// A PRODUCT SHOWS ITS PICTURE — the app's product item: the picture, the name, the SKU under it; a product with no
// picture shows the placeholder (a-figures-product-shows-its-picture). Beras has a picture in the fixtures, Gula none.
export const AProductShowsItsPicture: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const table = await openByProduct(canvas);

    const beras = within(table).getByTestId("statistics-product-row-12|74");
    await waitFor(() => expect(within(beras).getByRole("img")).toBeInTheDocument());
    await expect(beras).toHaveTextContent("SKU-BERAS-5K");

    const gula = within(table).getByTestId("statistics-product-row-13|73");
    await expect(within(gula).queryByRole("img")).toBeNull();
  },
};

// ── A period reads at its grain (`a-period-reads-as-its-grain`) ────────────────────────────────────────────

const monthName = (at: string) =>
  new Date(Number(at.slice(0, 4)), Number(at.slice(5, 7)) - 1, 1).toLocaleDateString("en", { month: "long", year: "numeric" });

// MONTHLY: the month's name and its year — "October 2026", never "2026-10-01".
export const AMonthReadsAsItsName: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("statistics-grain-month"));

    const month = `${dayAgo(2).slice(0, 7)}-01`;
    const row = await canvas.findByTestId(`statistics-series-row-${month}`);
    await expect(row).toHaveTextContent(monthName(month));
    await expect(row).not.toHaveTextContent(month);
  },
};

// YEARLY: the year alone.
export const AYearReadsAsTheYear: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("statistics-grain-year"));

    const year = `${dayAgo(2).slice(0, 4)}-01-01`;
    const row = await canvas.findByTestId(`statistics-series-row-${year}`);
    await waitFor(() => expect(within(row).getAllByRole("cell")[0]).toHaveTextContent(new RegExp(`^${year.slice(0, 4)}$`)));
  },
};

// THE FILTERS LIVE IN THE URL (a-lists-filters-live-in-the-url), `stat.`-prefixed so the detail page's other tabs keep
// theirs — opened at a URL, the grain is read from it; a grain picked is written back. The view is not a filter: it
// stays out of the URL.
const AtFilteredUrl = routedPage(
  [
    {
      path: "/inventories/suppliers/:supplierId",
      element: (
        <>
          <SupplierStatistics supplierId={31n} />
          <LocationProbe />
        </>
      ),
    },
  ],
  "/inventories/suppliers/31?stat.grain=month",
);

export const FiltersLiveInTheUrl: Story = {
  parameters: { dataRouter: true },
  render: () => <AtFilteredUrl />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const location = canvas.getByTestId("location-search");

    await expect(within(canvas.getByTestId("statistics-grain")).getByRole("radio", { name: "Monthly" })).toBeChecked();
    await canvas.findByTestId(`statistics-series-row-${dayAgo(2).slice(0, 7)}-01`);

    await userEvent.click(canvas.getByTestId("statistics-grain-year"));
    await waitFor(() => expect(location).toHaveTextContent("stat.grain=year"));

    await openByProduct(canvas);
    await expect(location).toHaveTextContent(/^\?stat\.grain=year$/);
  },
};

// THE TWO VIEWS ARE PER PERIODE AND PER PRODUK — a pair of names (the-first-view-is-per-periode).
export const TheViewsArePerPeriodAndPerProduct: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(within(canvas.getByTestId("statistics-views")).getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "By Period",
      "By Product",
    ]);
  },
};

// SALES SIT BESIDE RESTOCKED (sales-sit-beside-restocked) — a Penjualan card right after Direstok, rupiah over units as
// Direstok's; and a Penjualan column right after Direstok, units over rupiah as Direstok's. REAL since 2026-11-07
// (penjualan-is-the-selling-value-on-the-order-day): `metrics/suppliers`' sales fields, no mark.
export const SalesSitBesideRestocked: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const cards = within(canvas.getByTestId("statistics-summary")).getAllByText(/^(Total|Restocked|Sales|Lost in shipping|Broken in shipping)$/);
    await expect(cards.map((c) => c.textContent)).toEqual(["Total", "Restocked", "Sales", "Lost in shipping", "Broken in shipping"]);
    const sales = canvas.getByTestId("statistics-summary-sales");
    await expect(within(sales).queryByTestId("not-implemented-sales")).toBeNull();
    // The window's three sale days: 100 units for Rp 4.225.000 — the headline the server summed.
    await expect(canvas.getByTestId("statistics-summary-sales-value")).toHaveTextContent(rp(4_225_000n));
    await expect(canvas.getByTestId("statistics-summary-sales-units")).toHaveTextContent("100 units");

    const headers = within(canvas.getByTestId("statistics-series")).getAllByRole("columnheader").map((h) => h.textContent ?? "");
    await expect(headers[headers.indexOf("Restocked") + 1]).toBe("Sales");
    // Two days ago 30 Beras sold for Rp 1.950.000; yesterday sold nothing — one muted 0, as Direstok's.
    const busy = canvas.getByTestId(`statistics-series-row-${dayAgo(2)}`);
    await expect(within(busy).getByTestId("figure-sales")).toHaveTextContent(`30${rp(1_950_000n)}`);
    const quiet = canvas.getByTestId(`statistics-series-row-${dayAgo(1)}`);
    await expect(within(quiet).getByTestId("figure-sales")).toHaveTextContent(/^0$/);
  },
};

// PER PRODUK READS PENJUALAN TOO, beside Direstok (sales-sit-beside-restocked): Beras 30 + 20 = 50 units, Rp 3.250.000;
// Gula 50, Rp 975.000 — each product its own sales, summed over the window.
export const ByProductReadsItsSales: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const products = await openByProduct(canvas);

    const headers = within(products).getAllByRole("columnheader").map((h) => h.textContent ?? "");
    await expect(headers[headers.indexOf("Restocked") + 1]).toBe("Sales");

    const beras = await canvas.findByTestId("statistics-product-row-12|74");
    await expect(within(beras).getByTestId("figure-sales")).toHaveTextContent(`50${rp(3_250_000n)}`);
    const gula = canvas.getByTestId("statistics-product-row-13|73");
    await expect(within(gula).getByTestId("figure-sales")).toHaveTextContent(`50${rp(975_000n)}`);
  },
};

// ── Under a warehouse chip (the-supplier-reports-carry-the-warehouse) ─────────────────────────────────────────────

// A CHIP NARROWS EVERY FIGURE: under Gudang Pusat the headline is its Beras alone — received there, sold from there, at
// the same line prices — and Per Produk lists the Beras only; Toko Kenanga's Gula went to Gudang Cabang.
export const AWarehouseChipNarrowsEveryFigure: Story = {
  args: { warehouseId: 11n },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("statistics-summary-restocked-value")).toHaveTextContent(rp(3_500_000n));
    await expect(canvas.getByTestId("statistics-summary-restocked-units")).toHaveTextContent("70 units");
    await expect(canvas.getByTestId("statistics-summary-sales-value")).toHaveTextContent(rp(3_250_000n));
    await expect(canvas.getByTestId("statistics-summary-sales-units")).toHaveTextContent("50 units");
    await expect(canvas.getByTestId("statistics-summary-broken-value")).toHaveTextContent(rp(150_000n));
    // Five days ago was the Gula's day — at Gudang Cabang, so a quiet day here.
    await expect(within(canvas.getByTestId(`statistics-series-row-${dayAgo(5)}`)).queryByText(rp(900_000n))).toBeNull();

    const table = await openByProduct(canvas);
    await waitFor(() => {
      const rows = within(table).getAllByRole("row").slice(1);
      expect(rows.map((r) => r.getAttribute("data-testid"))).toEqual(["statistics-product-row-12|74"]);
    });
  },
};

// …WITH NO CHIP, THE SUM OVER EVERY WAREHOUSE — Gudang Pusat's and Gudang Cabang's together are the tab's figures as
// they read before the reports carried the warehouse (TheHeadlineIsTheWholeWindow).
export const NoChipIsTheSumOfTheWarehouses: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("statistics-summary-restocked-value")).toHaveTextContent(rp(3_500_000n + 900_000n));
    await expect(canvas.getByTestId("statistics-summary-sales-value")).toHaveTextContent(rp(3_250_000n + 975_000n));
  },
};

// THE CHIP REACHES THE SERVER — every read and the Export carry it as a warehouse filter, after the window.
export const TheExportCarriesTheChip: Story = {
  args: { warehouseId: 14n },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("statistics-summary-restocked-value")).toHaveTextContent(rp(900_000n));

    await userEvent.click(canvas.getByTestId("statistics-export"));
    await waitFor(() => expect(supplierExportScenario.figures).toHaveLength(1));

    const asked = supplierExportScenario.figures[0]!;
    await expect(asked.filters.map((f) => f.f.case)).toEqual(["dateRangeFilter", "warehouseFilter", "supplierFilter"]);
    await expect(asked.filters[1]!.f.value).toMatchObject({ warehouseId: 14n });
  },
};

// THE VIEW AS A FILE (each-supplier-tab-exports-its-own-table): Export asks for the view on screen over the tab's own
// filters — Per Periode at its grain, then, switched, Per Produk — and the file downloads as the stream ends.
export const ExportsTheViewOnScreen: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("statistics-export"));
    await waitFor(() => expect(supplierExportScenario.figures).toHaveLength(1));

    const byPeriod = supplierExportScenario.figures[0]!;
    await expect(byPeriod.groupBy).toBe(GroupType.DAILY);
    await expect(byPeriod.teamId).toBe(MELATI.id);
    await expect(byPeriod.filters.map((f) => f.f.case)).toEqual(["dateRangeFilter", "supplierFilter"]);
    await expect(byPeriod.filters[1]!.f.value).toMatchObject({ supplierId: 31n });
    await toastSays("Export ready — the file is downloading");

    await openByProduct(canvas);
    await userEvent.click(canvas.getByTestId("statistics-export"));
    await waitFor(() => expect(supplierExportScenario.figures).toHaveLength(2));
    await expect(supplierExportScenario.figures[1]!.groupBy).toBe(GroupType.PRODUCT);
  },
};

// ── A year at most (a-metric-reads-at-most-a-year; backlog #131) ──────────────────────────────────────────────────

// Each figures read is watched — MetricData and MetricSearch, passed through to the stub — so a story can say which
// windows the tab asked supplier_service for.
function watchTheReads() {
  const data = spyOn(supplierAnalyticClient, "metricData");
  const search = spyOn(supplierAnalyticClient, "metricSearch");

  return () => {
    data.mockRestore();
    search.mockRestore();
  };
}

type WatchedRead = { mock: { calls: [{ filters?: { f: { case?: string; value?: { dateMin?: string } } }[] }][] } };

/** The first day of every window the tab asked for, one per read — MetricData's, then MetricSearch's. */
function windowsAsked(): string[] {
  return [supplierAnalyticClient.metricData, supplierAnalyticClient.metricSearch]
    .flatMap((read) => (read as unknown as WatchedRead).mock.calls)
    .map(([req]) => req.filters?.find((item) => item.f.case === "dateRangeFilter")?.f.value?.dateMin ?? "");
}

const HEADLINE_CARDS = ["total", "restocked", "sales", "lost", "broken"] as const;

/** Nothing of a window on screen: every headline card `—`, not one period row. */
async function nothingOfAWindowIsShown(canvas: ReturnType<typeof within>) {
  for (const card of HEADLINE_CARDS) {
    await waitFor(() => expect(canvas.getByTestId(`statistics-summary-${card}-value`)).toHaveTextContent("—"));
  }
  await expect(canvas.queryAllByTestId(/^statistics-series-row-/)).toHaveLength(0);
}

// A RANGE OVER A YEAR IS NOT SENT — supplier_service refuses it at every grain, so the tab does not ask, as the Supplier
// Report does not. Today and the 400 days before it — 401 days — picked on the calendar AFTER a loaded window: the line
// under the picker says a year at most, nothing is asked for that window, and NOTHING of the last window stays on
// screen — the headline `—`, no period row (a disabled read kept its last answer as its placeholder, so last month's
// figures would stand under a picker naming the 401-day window); the Export is off. A valid range loads again.
const TODAY = dayAgo(0);
const OVER_A_YEAR_FROM = dayAgo(400);

export const ARangeOverAYearIsNotSent: Story = {
  name: "A Range over a Year Is Not Sent",
  beforeEach: watchTheReads,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    // The loaded window the longer range must not keep showing.
    await waitFor(() => expect(canvas.getByTestId(`statistics-series-row-${dayAgo(2)}`)).toBeVisible(), { timeout: 3000 });

    await userEvent.click(canvas.getByTestId("statistics-range"));
    // The panel portals — it is on `screen`, not in the canvas — and animates in before it takes a click.
    const end = await screen.findByTestId(`statistics-range-day-${TODAY}`);
    await waitFor(() => expect(end).toBeVisible());
    await userEvent.click(end);
    for (let i = 0; i < 24 && screen.queryByTestId(`statistics-range-day-${OVER_A_YEAR_FROM}`) === null; i++) {
      await userEvent.click(screen.getByTestId("statistics-range-prev"));
    }
    await userEvent.click(screen.getByTestId(`statistics-range-day-${OVER_A_YEAR_FROM}`));
    await userEvent.click(screen.getByTestId("statistics-range-apply"));

    await waitFor(() =>
      expect(canvas.getByTestId("statistics-range-invalid")).toHaveTextContent(
        "That range covers 401 days. A report reads at most 366 — pick a year at most.",
      ),
    );
    await nothingOfAWindowIsShown(canvas);
    await expect(canvas.getByTestId("statistics-export")).toBeDisabled();
    // Not sent: no read named that window.
    await expect(windowsAsked().filter((from) => from === OVER_A_YEAR_FROM)).toEqual([]);

    // The last year — a valid window — loads again, and is asked for.
    const lastYear = jakartaWindowOf({ kind: "relative", months: 12 });
    await userEvent.click(canvas.getByTestId("statistics-range"));
    const quick = await screen.findByTestId("statistics-range-quick-12m");
    await waitFor(() => expect(quick).toBeVisible());
    await userEvent.click(quick);

    await waitFor(() => expect(canvas.getByTestId("statistics-summary-restocked-value")).not.toHaveTextContent("—"), {
      timeout: 3000,
    });
    await expect(canvas.queryByTestId("statistics-range-invalid")).toBeNull();
    await waitFor(() => expect(canvas.getByTestId(`statistics-series-row-${dayAgo(2)}`)).toBeVisible(), { timeout: 3000 });
    await expect(canvas.getByTestId("statistics-export")).toBeEnabled();
    await expect(windowsAsked()).toContain(lastYear.from);
  },
};

// …AND A HAND-EDITED URL IS THE SAME: `stat.range` naming 2024 and 2025 — 731 days — opens on the line and asks
// nothing. The range is kept as the URL has it, never trimmed to a year.
const AtAUrlOverAYear = routedPage(
  [
    {
      path: "/inventories/suppliers/:supplierId",
      element: (
        <>
          <SupplierStatistics supplierId={31n} />
          <LocationProbe />
        </>
      ),
    },
  ],
  "/inventories/suppliers/31?stat.range=2024-01-01..2025-12-31",
);

export const ARangeOverAYearInTheUrlIsNotSent: Story = {
  name: "A Range over a Year in the URL Is Not Sent",
  parameters: { dataRouter: true },
  beforeEach: watchTheReads,
  render: () => <AtAUrlOverAYear />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(
      () =>
        expect(canvas.getByTestId("statistics-range-invalid")).toHaveTextContent(
          "That range covers 731 days. A report reads at most 366 — pick a year at most.",
        ),
      { timeout: 3000 },
    );
    await nothingOfAWindowIsShown(canvas);
    await expect(canvas.getByTestId("location-search")).toHaveTextContent("stat.range=2024-01-01..2025-12-31");
    await expect(windowsAsked()).toEqual([]);
  },
};
