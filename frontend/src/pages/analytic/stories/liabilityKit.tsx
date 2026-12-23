import { expect, waitFor, within } from "storybook/test";

import { dayKey } from "../../../../.storybook/fixtures";
import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import {
  type LiabilityFigures,
  type LiabilityGroup,
  PAYABLE,
  RECEIVABLE,
  liabilityReport,
  resetLiabilityAnalyticCalls,
} from "../../../../.storybook/liabilityAnalyticStub";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import { AnalyticPage } from "../index";

// WHAT THE HUTANG & PIUTANG STORIES SHARE (LiabilityPicker, LiabilityTimeGroups, LiabilityTimGroup, LiabilityLinks) —
// Analitik's sixth category, after Finance, with two metrics (analytic-gains-a-hutang-and-piutang-category; acceptance
// docs/acceptances/analytic/liability_metric.md), LIVE since 2026-12-21 (the-hutang-piutang-prototype-is-accepted):
//
//   Hutang & Piutang › Hutang    metrics/liabilities/payable      Hutang Awal · Hutang Akhir · Perubahan Hutang
//   Hutang & Piutang › Piutang   metrics/liabilities/receivable   Piutang Awal · Piutang Akhir · Perubahan Piutang
//
// Awal and Akhir are POSITIONS — a period's two edges, never summed (a-position-is-its-own-stat-type); Perubahan is
// Akhir − Awal. A pair counts on ONE side, by its net at each edge (the-grain-is-the-team-pair). Grouped by Tim, a row is
// the OTHER team of each pair (a seller's warehouses, a warehouse's sellers); the root team reads every team, a row per
// team with its own totals. Served by liability_service's LiabilityAnalyticService; Storybook answers it from
// .storybook/liabilityAnalyticStub.ts, whose ONE pure function `liabilityReport` every figure is checked against. No
// prototype flag: every story reads the live catalogue.
//
// Indonesian (`globals.locale: "id"`): the owner reads it in Indonesian, so every label is read through i18n.t.

export const at = (search: string) => routedPage([{ path: "/analytic", element: <AnalyticPage /> }], `/analytic${search}`);

export const MELATI = 12n;
export const PUSAT = 11n;
export const BOTH = `${PAYABLE},${RECEIVABLE}`;

export const WEEK_FROM = dayKey(6);
export const TODAY = dayKey(0);
export const WEEK = `r=${WEEK_FROM}..${TODAY}`;
export const WEEKS_FROM = dayKey(34);
export const MONTHS_FROM = dayKey(120);
export const YEAR_FROM = dayKey(364);

export const Nothing = at(`?g=daily&${WEEK}`);
export const Daily = at(`?g=daily&m=${BOTH}&${WEEK}`);
export const Weekly = at(`?g=weekly&m=${BOTH}&r=${WEEKS_FROM}..${TODAY}`);
export const Monthly = at(`?g=monthly&m=${BOTH}&r=${MONTHS_FROM}..${TODAY}`);
export const Yearly = at(`?g=yearly&m=${BOTH}&r=${YEAR_FROM}..${TODAY}`);
export const BySeller = at(`?g=counterparty&m=${BOTH}&${WEEK}&s=${PAYABLE}:payable_closing:desc`);
export const ByWarehouse = at(`?g=counterparty&m=${BOTH}&${WEEK}&s=${RECEIVABLE}:receivable_closing:desc`);
/** Tim with NOTHING chosen to sort by — the screen's own rule decides (the accept's *sort* row). */
export const ByTimUnsorted = at(`?g=counterparty&m=${BOTH}&${WEEK}`);
export const DailyGraph = at(`?g=daily&m=${BOTH}&${WEEK}&v=graph`);
export const WithOrders = at(`?g=daily&m=metrics/orders/created,${PAYABLE}&${WEEK}`);

/**
 * Everything in a Hutang & Piutang story file's meta but its title and tags — Toko Melati's owner, a selling team owing
 * its warehouses; a story says another caller in its own `beforeEach`.
 */
export const LIABILITY_META = {
  component: Daily,
  parameters: { dataRouter: true, signedIn: true },
  globals: { locale: "id" },
  beforeEach: [asTeam(MELATI), asRole(Role.SELLING_OWNER), resetLiabilityAnalyticCalls],
};

export const PHONE = { locale: "id", viewport: { value: "mobile2" } };

export async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("analytic-table")).toBeVisible(), { timeout: 4000 });
  await waitFor(() => expect(canvas.getAllByTestId(/^analytic-row-/).length).toBeGreaterThan(0), { timeout: 4000 });

  return canvas;
}

/** "−Rp 1.240.000" → −1240000 — money as the app writes it, the minus a "−". */
export const rp = (text: string | null) => {
  const t = text ?? "";
  const n = Number(t.replace(/[^\d]/g, ""));
  return /[−-]/.test(t) ? -n : n;
};

export type Canvas = ReturnType<typeof within>;
export const cell = (canvas: Canvas, key: string, field: string) => rp(canvas.getByTestId(`analytic-cell-${key}-${field}`).textContent);
export const headline = (canvas: Canvas, field: string) => rp(canvas.getByTestId(`analytic-headline-${field}-value`).textContent);

/** The screen's fields (proto names) beside the stub's figures (JS names). */
export const FIELDS: [string, keyof LiabilityFigures][] = [
  ["payable_opening", "payableOpening"],
  ["payable_closing", "payableClosing"],
  ["payable_change", "payableChange"],
  ["receivable_opening", "receivableOpening"],
  ["receivable_closing", "receivableClosing"],
  ["receivable_change", "receivableChange"],
];

/** Every row and the headline read what the rule gives the reader — and each row's Perubahan is its Akhir − Awal. */
export async function readsTheRule(canvas: Canvas, reader: bigint, group: LiabilityGroup, from: string, to: string) {
  const rows = liabilityReport(reader, group, from, to);
  for (const [key, want] of rows) {
    for (const [field, js] of FIELDS) await expect(cell(canvas, key, field)).toBe(want[js]);
    await expect(cell(canvas, key, "payable_change")).toBe(cell(canvas, key, "payable_closing") - cell(canvas, key, "payable_opening"));
    await expect(cell(canvas, key, "receivable_change")).toBe(
      cell(canvas, key, "receivable_closing") - cell(canvas, key, "receivable_opening"),
    );
  }
  const total = liabilityReport(reader, "summary", from, to).get("")!;
  for (const [field, js] of FIELDS) await expect(headline(canvas, field)).toBe(total[js]);

  return rows;
}

/** A time group: each period opens where the one before it closed, and the headline is the WINDOW's edges — the first
 *  period's Awal and the last's Akhir, never a sum of periods. */
export async function periodsChain(canvas: Canvas, keys: string[]) {
  for (let i = 1; i < keys.length; i++) {
    await expect(cell(canvas, keys[i]!, "payable_opening")).toBe(cell(canvas, keys[i - 1]!, "payable_closing"));
    await expect(cell(canvas, keys[i]!, "receivable_opening")).toBe(cell(canvas, keys[i - 1]!, "receivable_closing"));
  }
  await expect(headline(canvas, "payable_opening")).toBe(cell(canvas, keys[0]!, "payable_opening"));
  await expect(headline(canvas, "payable_closing")).toBe(cell(canvas, keys.at(-1)!, "payable_closing"));
  await expect(headline(canvas, "receivable_closing")).toBe(cell(canvas, keys.at(-1)!, "receivable_closing"));
}

export async function openMenu(canvas: Canvas) {
  await userEvent.click(canvas.getByTestId("analytic-add-metric"));
  return within(await canvas.findByTestId("analytic-metric-menu"));
}

/** The categories the picker draws, in DOM order — their test ids, `analytic-category-<category>`. */
export const categoriesIn = (menu: Canvas) =>
  menu.getAllByTestId(/^analytic-category-[a-z_]+$/).map((b: HTMLElement) => b.getAttribute("data-testid")!.replace("analytic-category-", ""));

/**
 * The picker's categories as the owner's tree has them — written out, so a story fails when the live list moves. Assets
 * last, after Hutang & Piutang (analytic-gains-an-assets-category; live since backlog #518) — offered to every member.
 */
export const LIVE_CATEGORIES = ["order", "settlement", "inventory", "expense", "finance", "liability", "asset"];

/** The picker as a role the request refuses sees it: no Hutang & Piutang, by category or by search; the rest intact. */
export async function notOffered(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("analytic-empty")).toBeVisible(), { timeout: 4000 });

  // Nor its group: *Kelompokkan per* offers no Tim (groupOffered — ⚠ my spec, #506), every other group as before.
  await userEvent.click(canvas.getByTestId("analytic-group"));
  await waitFor(() => expect(canvas.getByTestId("analytic-group-option-shop")).toBeVisible());
  await expect(canvas.getByTestId("analytic-group-option-change_type")).toBeVisible();
  await expect(canvas.queryByTestId("analytic-group-option-counterparty")).toBeNull();
  await userEvent.keyboard("{Escape}");

  const menu = await openMenu(canvas);
  await expect(categoriesIn(menu)).toEqual(LIVE_CATEGORIES.filter((c) => c !== "liability"));
  await expect(menu.queryByTestId("analytic-category-liability")).toBeNull();

  await userEvent.click(menu.getByTestId("analytic-metric-search"));
  await userEvent.paste(i18n.t("analytic.metric.payable"));
  await waitFor(() => expect(menu.getByTestId("analytic-metric-search-results")).toHaveTextContent(i18n.t("analytic.noMetricMatches")));
  await expect(menu.queryByTestId("analytic-metric-metrics-liabilities-payable")).toBeNull();
}
