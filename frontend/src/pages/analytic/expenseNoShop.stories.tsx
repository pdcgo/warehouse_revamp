import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { expenseMetricCalls } from "../../../.storybook/expenseAnalyticStub";
import { asTeam, besideTheOpenSidebar, routedPage } from "../../../.storybook/pageStory";
import { addSampleFactsForStory } from "../../features/analytic/sample";
import { GroupType } from "../../gen/warehouse/analytic_base/v1/analytic_pb";
import { AnalyticPage } from "./index";

// KEY 0 IS A GROUP'S OWN ROW FOR "NONE" (docs/business/analytic/rpc_provide_decision.md —
// the-headline-is-the-sum-of-its-rows, owner 2026-11-30; an-expense-names-a-shop-only-for-ads, backlog #178): Ads
// expense by shop keeps the ads that name no shop — an Iklan marketplace sent without one, every Konten · endorse — as
// ONE row keyed 0, labelled as Biaya labels them (*Tanpa toko* / *No shop*), ranked by its sum like any shop and
// counted in the headline, which stays the sum of the rows. A filter on a real shop leaves them out.
//
// Served by expense_service through .storybook/expenseAnalyticStub.ts over the analytic sample; each story adds Toko
// Melati's two no-shop ads of October beside it — Rp 300.000 on the 18th (Ani) and Rp 80.000 on the 22nd (Budi) — so
// the shared sample every other story reads stays as it is.

const at = (search: string) => routedPage([{ path: "/analytic", element: <AnalyticPage /> }], `/analytic${search}`);

const ADS = "metrics/ads";
const OCTOBER = "r=2026-10-01..2026-10-31";

const AdsByShop = at(`?g=shop&m=${ADS}&${OCTOBER}&s=${ADS}:amount:desc`);
const AdsForSinarByShop = at(`?g=shop&m=${ADS}&shop=16&${OCTOBER}&s=${ADS}:amount:desc`);

const NO_SHOP_ADS = 300_000 + 80_000;

const withNoShopAds = () =>
  addSampleFactsForStory(
    ADS,
    { day: "2026-10-18", shop: "0", team: "12", user: "61", owner: "12", values: { amount: 300_000 } },
    { day: "2026-10-22", shop: "0", team: "12", user: "62", owner: "12", values: { amount: 80_000 } },
  );

const meta = {
  title: "Pages/Every Team/Analytic/Expense No Shop",
  component: AdsByShop,
  parameters: { dataRouter: true, signedIn: true },
  beforeEach: [
    asTeam(12n),
    () => {
      expenseMetricCalls.length = 0;
    },
    withNoShopAds,
  ],
} satisfies Meta<typeof AdsByShop>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("analytic-table")).toBeVisible(), { timeout: 4000 });
  await waitFor(() => expect(canvas.getAllByTestId(/^analytic-row-/).length).toBeGreaterThan(0), { timeout: 4000 });

  return canvas;
}

/** "Rp 1.240.000" / "−Rp 450.000" → 1240000 / −450000 — a figure as id-ID writes it. */
const rupiah = (text: string | null) => {
  const t = (text ?? "").trim();
  const value = Number(t.replace(/[^\d,]/g, "").replace(",", "."));

  return /^[−-]/.test(t) ? -value : value;
};

const cell = (canvas: ReturnType<typeof within>, key: string) => rupiah(canvas.getByTestId(`analytic-cell-${key}-amount`).textContent);

const amounts = (canvas: ReturnType<typeof within>): number[] =>
  canvas.getAllByTestId(/^analytic-cell-\d+-amount$/).map((c: HTMLElement) => rupiah(c.textContent));

const headline = (canvas: ReturnType<typeof within>) => rupiah(canvas.getByTestId("analytic-headline-amount-value").textContent);

const rowKeys = (canvas: ReturnType<typeof within>) =>
  canvas.getAllByTestId(/^analytic-row-/).map((r: HTMLElement) => r.getAttribute("data-testid")!.replace("analytic-row-", ""));

const sum = (values: number[]) => values.reduce((s, a) => s + a, 0);

// THE NO-SHOP ROW — key 0, *No shop*, Rp 380.000, ranked among the shops by its sum; the headline is every row's sum,
// key 0 included, and the headline was read by the table's group (rowsGroup SHOP), as every by-shop headline is.
export const AdsByShopHasANoShopRow: Story = {
  render: () => <AdsByShop />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(rowKeys(canvas)).toContain("0"));
    await expect(canvas.getByTestId("analytic-row-0")).toHaveTextContent("No shop");
    await expect(canvas.getByTestId("analytic-row-0")).not.toHaveTextContent("#0");
    await expect(cell(canvas, "0")).toBe(NO_SHOP_ADS);
    await expect(canvas.getByTestId("analytic-row-16")).toHaveTextContent("Toko Sinar");

    const column = amounts(canvas);
    await expect([...column].sort((a, b) => b - a)).toEqual(column);
    await waitFor(() => expect(headline(canvas)).toBe(sum(column)));
    await expect(expenseMetricCalls.some((c) => c.groupBy === GroupType.SUMMARY && c.rowsGroup === GroupType.SHOP)).toBe(true);
  },
};

// IN INDONESIAN — the row reads Biaya's own words, *Tanpa toko*, beside the open sidebar at 1440.
export const AdsByShopHasATanpaTokoRowInIndonesian: Story = {
  name: "Ads by shop has a Tanpa toko row · Indonesian",
  render: () => <AdsByShop />,
  decorators: [besideTheOpenSidebar],
  globals: { viewport: { value: "desktop1440" }, locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("analytic-row-0")).toHaveTextContent("Tanpa toko"));
    await expect(cell(canvas, "0")).toBe(NO_SHOP_ADS);
    await waitFor(() => expect(headline(canvas)).toBe(sum(amounts(canvas))));
  },
};

// A FILTER ON A REAL SHOP never holds the no-shop ads: filtered to Toko Sinar, the one row is Sinar's Rp 50.000 and so
// is the headline — no *No shop* row.
export const AShopFilterLeavesTheNoShopAdsOut: Story = {
  render: () => <AdsForSinarByShop />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(rowKeys(canvas)).toEqual(["16"]));
    await expect(canvas.queryByTestId("analytic-row-0")).toBeNull();
    await expect(cell(canvas, "16")).toBe(50_000);
    await waitFor(() => expect(headline(canvas)).toBe(50_000));
  },
};

// ON A PHONE — the no-shop row is a block of its own, named like the rest.
export const AdsByShopNoShopOnAPhone: Story = {
  render: () => <AdsByShop />,
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("analytic-row-0")).toHaveTextContent("No shop"));
    await expect(within(canvas.getByTestId("analytic-row-0")).getByTestId("analytic-sub-metric-metrics-ads")).toHaveTextContent("Ads expense");
    await expect(canvas.getByTestId("analytic-row-0")).toHaveTextContent("Amount");
  },
};
