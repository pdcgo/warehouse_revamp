import { expect, test } from "@playwright/test";
import type { Download, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { root, signInAs } from "../shared/metric_ground";
import { pickTeam } from "../shared/pickers";
import { readXlsx } from "../shared/xlsx";
import {
  BALANCE,
  INCOME,
  LAST,
  LAST_MONTH,
  M,
  PASSWORD,
  type Person,
  SELLING_NERACA,
  SUFFIX,
  S_LABA_RUGI_LAST_MONTH,
  S_LABA_RUGI_THIS_MONTH,
  S_NERACA_LAST_MONTH,
  S_NERACA_THIS_MONTH,
  type Statement,
  type Story,
  THIS_MONTH,
  TODAY,
  WAREHOUSE_LABA_RUGI,
  WAREHOUSE_NERACA,
  W_LABA_RUGI_THIS_MONTH,
  W_NERACA_THIS_MONTH,
  Y,
  amountsOf,
  id,
  monthOf,
  ok,
  pad,
  person,
  read,
  seedStory,
  settled,
  team,
} from "../shared/financial_report_ground";

// LAPORAN KEUANGAN, THE LIVE PAGE (#451 — /financial-report on #450's read). No acceptance row covers it yet: every
// check is a step named `regression: …`, and no title carries a given's `(case)`. Business rules —
// docs/business/financial_report/context_decision.md:
//   · the-financial-report-is-laba-rugi-and-neraca — one page, two tabs (Laba Rugi · Neraca), one line in the menu's
//     Keuangan for the Biaya audience (a team's managers, the root team's Root/Administrator); Bulanan / Tahunan, this
//     month first, each beside the period before; a line with no source drawn *belum ada sumber*; each line opens its
//     rows; Unduh = the view as an xlsx (a-report-export-is-the-whole-view-as-a-file);
//   · a-neraca-that-does-not-balance-shows-its-selisih — a gap is a Selisih line under Ekuitas, Modal never stretched;
//     no line when the sides meet; the Selisih is a row of the file like any other;
//   · the-financial-report-prototype-is-accepted — *As drawn* (first line of KEUANGAN, before Kewajiban on a phone; the
//     tab and period in the address; a period the team did not exist in reads —; the empty state, Unduh off) and the
//     live build's ⚠ defaults (under the root team: its own statement, or a picked team's, linking only the money
//     family's pages with the pick; a read that fails shows its reason, no statement, Unduh off).
//   · harian-is-a-period-beside-bulanan-and-tahunan (#456, accepted as drawn in #454 — *As drawn* 1–17) — Harian is a
//     PERIOD, the first of Harian · Bulanan · Tahunan (the page still opens on Bulanan, this month); `?grain=day` and
//     `?range=<d>..<d>`, a day it cannot read or one after today opens today; the calendar's day grid stops at today,
//     today marked *berjalan* (the button's badge, the line under the grid, its column); Laba Rugi = the day beside
//     the day before, Neraca = the end of the day beside the end of the day before, its Laba periode ini that day's own
//     profit; switching lands per *As drawn* 9; a line opens its page on the same day — Biaya too, by `?range=` since
//     #460 (the decision's 🔄 line) — the position pages as they stand today; Unduh = the view's two day columns. The
//     warehouse's Laporan (/statement) and its menu line stay.
// The page draws the figures AS THE SERVER SENT THEM: every figure is compared with the same read made through the API.
//
// GROUND — shared/financial_report_ground.ts's story under the tag FP (S selling, W its warehouse, their people), plus
// two selling teams of the spec's own: T, whose account was matched to the bank (+Rp 500 adjustment this month — a
// reconcile moves Kas only, rpc.md#why-a-neraca-can-show-a-selisih), so its Neraca is off by a Selisih of 500; and E,
// with nothing recorded. The UI under test is English (*Financial Statements*, *Income Statement*, *Balance Sheet*).

const RECONCILE = "financial_account.v1.FinancialAccountService/FinancialAccountReconcile";
const READ_PATH = "/warehouse.financial_report.v1.FinancialReportService/";

const ground = {} as Story;
const more = { gapTeam: "", gapOwner: {} as Person, emptyTeam: "", emptyOwner: {} as Person };

// ── the statements as the page draws them (statement.ts — SAK EMKM's order) ─────────────────────────────────────────

const HEADINGS = new Set(["pendapatan", "beban", "aset", "kewajiban", "ekuitas"]);
const TOTALS = new Set([
  "jumlahPendapatan",
  "labaKotor",
  "jumlahBeban",
  "labaBersih",
  "jumlahAset",
  "jumlahKewajiban",
  "jumlahEkuitas",
  "selisih",
  "jumlahKewajibanEkuitas",
]);
const LABA_RUGI_SELLING = [
  "pendapatan",
  "penjualan",
  "pendapatanLain",
  "jumlahPendapatan",
  "hpp",
  "labaKotor",
  "beban",
  "biayaMarketplace",
  "adminKomisi",
  "iklan",
  "ongkosKirim",
  "biayaGudang",
  "gaji",
  "operasional",
  "lainnya",
  "jumlahBeban",
  "labaBersih",
];
const LABA_RUGI_WAREHOUSE = [
  "pendapatan",
  "jasaGudang",
  "pendapatanLain",
  "jumlahPendapatan",
  "beban",
  "gaji",
  "operasional",
  "lainnya",
  "stokHilang",
  "jumlahBeban",
  "labaBersih",
];
const LABA_RUGI_ROOT = LABA_RUGI_WAREHOUSE.filter((k) => k !== "jasaGudang");
const EQUITY = ["ekuitas", "modal", "labaDitahan", "labaPeriodeIni", "jumlahEkuitas"];
const NERACA_SELLING = [
  "aset",
  "kasBank",
  "saldoMarketplace",
  "piutangAntarTim",
  "piutangMarketplace",
  "persediaan",
  "jumlahAset",
  "kewajiban",
  "utangAntarTim",
  "utangPemasok",
  "jumlahKewajiban",
  ...EQUITY,
  "jumlahKewajibanEkuitas",
];
const NERACA_WAREHOUSE = [
  "aset",
  "kasBank",
  "piutangAntarTim",
  "jumlahAset",
  "kewajiban",
  "utangAntarTimBarang",
  "jumlahKewajiban",
  ...EQUITY,
  "jumlahKewajibanEkuitas",
];
/** The Selisih is drawn last under Ekuitas — before the bottom line — only when a column has a gap. */
const withGap = (rows: string[]) => [...rows.slice(0, -1), "selisih", rows[rows.length - 1]!];

// The English words of each row (en.json financialReport.lines).
const LABEL: Record<string, string> = {
  pendapatan: "Revenue",
  penjualan: "Sales",
  pendapatanLain: "Other income",
  jumlahPendapatan: "Total Revenue",
  hpp: "Cost of Goods Sold (HPP)",
  labaKotor: "Gross Profit",
  beban: "Expenses",
  biayaMarketplace: "Marketplace fees",
  adminKomisi: "Admin & commission",
  iklan: "Advertising",
  ongkosKirim: "Shipping",
  biayaGudang: "Warehouse fees",
  gaji: "Payroll",
  operasional: "Operational",
  lainnya: "Other",
  jumlahBeban: "Total Expenses",
  labaBersih: "Net Profit",
  jasaGudang: "Warehouse services",
  stokHilang: "Stock lost/damaged",
  aset: "Assets",
  kasBank: "Cash & bank",
  saldoMarketplace: "Marketplace balance",
  piutangAntarTim: "Receivable from teams",
  piutangMarketplace: "Marketplace receivable (not paid out)",
  persediaan: "Inventory (ready + in transit)",
  jumlahAset: "Total Assets",
  kewajiban: "Liabilities",
  utangAntarTim: "Payable to teams",
  utangPemasok: "Payable to suppliers & outside",
  utangAntarTimBarang: "Payable to teams (goods broken or lost)",
  jumlahKewajiban: "Total Liabilities",
  ekuitas: "Equity",
  modal: "Capital",
  labaDitahan: "Retained earnings",
  labaPeriodeIni: "Profit this period",
  jumlahEkuitas: "Total Equity",
  selisih: "Difference",
  jumlahKewajibanEkuitas: "Total Liabilities and Equity",
};
const NO_SOURCE_BADGE = "no source yet";

/** A row key → the read's line: `pendapatanLain` → `PENDAPATAN_LAIN`. */
const lineOf = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c}`).toUpperCase();

/** A figure as the statement writes it — the currency said once over the columns: `50.000`, `−2.000`, `0`. */
const money = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("id-ID")}`;

/** A month's name, as the Laba Rugi's column and the period button say it: `December 2026`. */
const monthLabel = (y: number, m: number) =>
  new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
/** A month's last day, as the Neraca's column says it: `Dec 31, 2026`. */
const monthEndLabel = (y: number, m: number) => {
  const last = Number(monthOf(y, m).to.slice(8));
  return new Date(Date.UTC(y, m - 1, last, 5)).toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
};
const BEFORE_LAST = LAST.m === 1 ? { y: LAST.y - 1, m: 12 } : { y: LAST.y, m: LAST.m - 1 };
const YM = `${Y}-${pad(M)}`;
const RANGE = `${THIS_MONTH.from}..${THIS_MONTH.to}`;
const YEAR_RANGE = `${Y}-01-01..${Y}-12-31`;

// ── a DAY (#456) — Jakarta days, as the report counts them ───────────────────────────────────────────────────────────

const DAILY = "GROUP_TYPE_DAILY";
/** `d` moved by `n` calendar days, `yyyy-mm-dd`. */
const addDays = (d: string, n: number) => {
  const [y, m, dd] = d.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10);
};
const YESTERDAY = addDays(TODAY, -1);
const DAY_BEFORE_YESTERDAY = addDays(TODAY, -2);
const TOMORROW = addDays(TODAY, 1);
/** A day's `?range=`: `2026-12-15..2026-12-15`. */
const dayRange = (d: string) => `${d}..${d}`;
/** A day as the page writes it — its column, the date button, a link's hint: `Dec 15, 2026`. */
const dayLabel = (d: string) => {
  const [y, m, dd] = d.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, dd, 5)).toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
};
/** Today's column heading: the day still running — *berjalan*, in English *so far* (*As drawn* 6). */
const TODAY_COLUMN = `${dayLabel(TODAY)} · so far`;
/** A Neraca's rows: the Difference line only when a column the team had recorded by does not balance. */
const neracaRows = (s: Statement, rows: string[]) =>
  [s.current, s.previous].some((c) => c.recorded && (c.amounts.SELISIH ?? 0) !== 0) ? withGap(rows) : rows;

// ── the screen ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Signed in with the person's own token, in `team`, on the app's home. */
async function enter(page: Page, who: Person | { username: string }, team: string, password = PASSWORD) {
  await signInAs(page, who.username, password, team);
  await page.goto("/");
  await expect(page.getByTestId("current-user")).toHaveText(who.username);
}

const financeSection = (page: Page) => page.getByTestId("nav-section-nav.sectionFinance");

/** Every read of the page's two statements, counted as they are sent. */
function countReads(page: Page) {
  const reads = { income: 0, balance: 0 };
  page.on("request", (req) => {
    if (req.url().includes(`${READ_PATH}FinancialReportIncomeStatement`)) reads.income++;
    if (req.url().includes(`${READ_PATH}FinancialReportBalanceSheet`)) reads.balance++;
  });
  return reads;
}

/** The menu's Finance section opens with Financial Statements — its FIRST line — and the line leads to the page. */
async function firstLineOfFinance(page: Page) {
  await expect(financeSection(page), "the Finance section").toBeVisible();
  const first = financeSection(page).locator("a[href]").first();
  await expect(first).toHaveAttribute("href", "/financial-report");
  await expect(first).toHaveText("Financial Statements");
}

/** Financial Statements opened from the menu, as a person does (the click retried while the load settles). */
async function openFromMenu(page: Page) {
  const link = financeSection(page).locator('a[href="/financial-report"]');
  await page.waitForLoadState("networkidle");
  await expect(async () => {
    await link.click();
    await expect(page).toHaveURL(/\/financial-report(\?|$)/, { timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByTestId("financial-report-page")).toBeVisible();
}

type Tab = "laba-rugi" | "neraca";

/** The open tab's statement, drawn — its row keys in the order drawn. */
async function drawnRows(page: Page, tab: Tab): Promise<string[]> {
  const statement = page.getByTestId(`statement-${tab}`);
  await expect(statement).toBeVisible({ timeout: 30_000 });
  return statement
    .locator('[data-testid^="statement-row-"]')
    .evaluateAll((rows) => rows.map((r) => (r.getAttribute("data-testid") ?? "").replace("statement-row-", "")));
}

/**
 * THE PAGE DRAWS THE READ: the rows in `drawn`'s order, and in both columns each figure as `s` sent it — `—` for a
 * period the team had recorded nothing by, *no source yet* for a line nothing records, else the figure.
 */
async function drawsTheRead(page: Page, tab: Tab, s: Statement, drawn: string[]) {
  await expect.poll(() => drawnRows(page, tab), { message: "the rows drawn, in order" }).toEqual(drawn);
  for (const key of drawn) {
    if (HEADINGS.has(key)) continue;
    for (const col of ["current", "previous"] as const) {
      const c = s[col];
      const line = lineOf(key);
      const cell = `statement-${key}-${col}`;
      if (!c.recorded) await expect(page.getByTestId(cell), cell).toHaveText("—");
      else if (c.noSource.includes(line)) await expect(page.getByTestId(`${cell}-nosource`), cell).toHaveText(NO_SOURCE_BADGE);
      else await expect(page.getByTestId(cell), cell).toHaveText(money(c.amounts[line] ?? 0));
    }
  }
}

/** A line's link — its href, or null when the line opens nothing. */
async function linkOf(page: Page, key: string): Promise<string | null> {
  const link = page.getByTestId(`statement-link-${key}`);
  if ((await link.count()) === 0) return null;
  return link.getAttribute("href");
}

/** Unduh, and the file the browser was handed. */
async function download(page: Page): Promise<Download> {
  const button = page.getByTestId("financial-report-export");
  await expect(button).toBeEnabled();
  const [file] = await Promise.all([page.waitForEvent("download"), button.click()]);
  return file;
}

/** The days every statement read was sent for — each request body as sent (a day is a `yyyy-mm-dd` in it). */
function readBodies(page: Page): string[] {
  const bodies: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes(READ_PATH)) bodies.push(req.postDataBuffer()?.toString("latin1") ?? "");
  });
  return bodies;
}

/** The calendar's day grid (open): each cell's day, and whether it can be picked, is today, or spills from another month. */
async function dayCells(page: Page) {
  const grid = page.getByTestId("financial-report-period-days");
  await expect(grid, "the calendar opens at its day grid").toBeVisible();
  return grid.locator("[data-part='table-cell-trigger']").evaluateAll((cells) =>
    cells.map((c) => ({
      day: c.getAttribute("data-value") ?? "",
      disabled: c.hasAttribute("data-disabled"),
      today: c.hasAttribute("data-today"),
      outside: c.hasAttribute("data-outside-range"),
    })),
  );
}

/** `day` picked on the calendar's day grid, as a person does — the month before first when the grid shows another. */
async function pickDay(page: Page, day: string) {
  const grid = page.getByTestId("financial-report-period-days");
  if (!(await grid.isVisible())) await page.getByTestId("financial-report-period").click();
  await expect(grid).toBeVisible();
  const cell = grid.locator(`[data-part='table-cell-trigger'][data-value='${day}']:not([data-outside-range])`);
  if ((await cell.count()) === 0) await grid.locator("[data-part='prev-trigger']").click();
  await cell.click();
  await expect.poll(() => new URL(page.url()).searchParams.get("range"), { message: `?range= after picking ${day}` }).toBe(dayRange(day));
}

/** The address's grain: Bulanan is the default, so it may be left out. */
const grainIn = (page: Page) => new URL(page.url()).searchParams.get("grain") ?? "month";
const rangeIn = (page: Page) => new URL(page.url()).searchParams.get("range");

/**
 * A line's hint, shown. The hover scrolls the line into view first, and a scroll closes an open tooltip (Zag's
 * closeOnScroll): bring it into view, then hover from off the line until the hint shows.
 */
async function hintOf(page: Page, key: string) {
  const link = page.getByTestId(`statement-link-${key}`);
  const hint = page.getByTestId(`statement-link-hint-${key}`);
  await link.scrollIntoViewIfNeeded();
  await expect(async () => {
    await page.mouse.move(0, 0);
    await link.hover();
    await expect(hint).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  return hint;
}

/** Each line's link, for the keys asked. */
async function linksOf(page: Page, keys: string[]): Promise<Record<string, string | null>> {
  const got: Record<string, string | null> = {};
  for (const key of keys) got[key] = await linkOf(page, key);
  return got;
}

/**
 * THE FILE IS THE VIEW (a-report-export-is-the-whole-view-as-a-file): the line's name then the two periods, every row in
 * the order drawn — a heading or a caps line in capitals, a line indented as on screen — each figure EXACT, a line with
 * no source and a period the team did not exist in an EMPTY cell (never 0).
 */
function expectedSheet(s: Statement, drawn: string[], columns: [string, string]): string[][] {
  const value = (key: string, col: "current" | "previous") => {
    const c = s[col];
    if (HEADINGS.has(key) || !c.recorded || c.noSource.includes(lineOf(key))) return "";
    return String(c.amounts[lineOf(key)] ?? 0);
  };
  const label = (key: string) => {
    if (HEADINGS.has(key) || key === "hpp") return LABEL[key]!.toUpperCase();
    if (TOTALS.has(key)) return LABEL[key]!;
    const indent = key === "adminKomisi" ? "    " : "  ";
    return s.current.noSource.includes(lineOf(key)) ? `${indent}${LABEL[key]} (${NO_SOURCE_BADGE})` : `${indent}${LABEL[key]}`;
  };
  const rows = drawn.map((key) => [label(key), value(key, "current"), value(key, "previous")]);
  for (const row of rows) while (row.length > 0 && row[row.length - 1] === "") row.pop();

  return [["Line", ...columns], ...rows];
}

test.describe("regression: Laporan Keuangan — the live page draws the team's Laba Rugi and Neraca as the read sends them (#451)", () => {
  test.describe.configure({ mode: "serial", timeout: 180_000 });

  test("Setup: the story (S, W), a team whose books are off by Rp 500, a team with nothing recorded — every read settled", async () => {
    Object.assign(ground, await seedStory("FP"));

    // T and E are owned by people made first in a scratch team of root's (TeamCreate names an EXISTING owner).
    const scratch = await team("TEAM_TYPE_SELLING", `E2E FinRep FP Scratch2 ${SUFFIX}`, `FPY${SUFFIX}`, ROOT_USER_ID);
    more.gapOwner = await person("FP", scratch, "town", "ROLE_SELLING_ADMIN");
    more.emptyOwner = await person("FP", scratch, "eown", "ROLE_SELLING_ADMIN");
    more.gapTeam = await team("TEAM_TYPE_SELLING", `E2E FinRep FP Selisih ${SUFFIX}`, `FPT${SUFFIX}`, more.gapOwner.id);
    more.emptyTeam = await team("TEAM_TYPE_SELLING", `E2E FinRep FP Empty ${SUFFIX}`, `FPE${SUFFIX}`, more.emptyOwner.id);

    // T: an account opened last month at Rp 100.000, matched this month to a bank showing Rp 100.500 — the +500 posts as
    // an adjustment on the account alone, so Kas & Bank runs 500 over Modal + Laba.
    const account = id(
      (
        await ok(more.gapOwner.token, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId: more.gapTeam,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E FinRep FP Selisih ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `E2E-FPT-${SUFFIX}`,
          openingBalance: 100_000,
          openingOn: `${LAST.y}-${pad(LAST.m)}-05`,
        })
      ).account.id,
    );
    await ok(more.gapOwner.token, RECONCILE, {
      teamId: more.gapTeam,
      accountId: account,
      actualBalance: 100_500,
      asOf: TODAY,
      note: `E2E FinRep FP bank shows more ${SUFFIX}`,
    });

    // Every statement the page will draw, settled through the API first (the events carry S's and W's figures in).
    const p = ground.people;
    const month = THIS_MONTH.from;
    await settled(p.sOwner.token, INCOME, ground.seller, "GROUP_TYPE_MONTHLY", month, {
      current: S_LABA_RUGI_THIS_MONTH,
      previous: S_LABA_RUGI_LAST_MONTH,
    });
    await settled(p.sOwner.token, BALANCE, ground.seller, "GROUP_TYPE_MONTHLY", month, {
      current: S_NERACA_THIS_MONTH,
      previous: S_NERACA_LAST_MONTH,
    });
    await settled(p.wOwner.token, INCOME, ground.warehouse, "GROUP_TYPE_MONTHLY", month, {
      current: W_LABA_RUGI_THIS_MONTH,
      previous: amountsOf(WAREHOUSE_LABA_RUGI, {}),
    });
    await settled(p.wOwner.token, BALANCE, ground.warehouse, "GROUP_TYPE_MONTHLY", month, {
      current: W_NERACA_THIS_MONTH,
      previous: amountsOf(WAREHOUSE_NERACA, {}),
    });
    await settled(more.gapOwner.token, BALANCE, more.gapTeam, "GROUP_TYPE_MONTHLY", month, {
      current: amountsOf(SELLING_NERACA, {
        KAS_BANK: 100_500,
        JUMLAH_ASET: 100_500,
        MODAL: 100_000,
        JUMLAH_EKUITAS: 100_000,
        SELISIH: 500,
        JUMLAH_KEWAJIBAN_EKUITAS: 100_500,
      }),
      previous: amountsOf(SELLING_NERACA, {
        KAS_BANK: 100_000,
        JUMLAH_ASET: 100_000,
        MODAL: 100_000,
        JUMLAH_EKUITAS: 100_000,
        JUMLAH_KEWAJIBAN_EKUITAS: 100_000,
      }),
    });
    const empty = await read(more.emptyOwner.token, INCOME, more.emptyTeam, "GROUP_TYPE_MONTHLY", month);
    expect([empty.current.recorded, empty.previous.recorded], "E has recorded nothing").toEqual([false, false]);
  });

  test("selling:owner opens Financial Statements — the first line of Finance — on the Income Statement of this month beside last month, only that read", async ({ page }) => {
    const p = ground.people;
    const reads = countReads(page);
    const s = await read(p.sOwner.token, INCOME, ground.seller, "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
    await enter(page, p.sOwner, ground.seller);

    await test.step("regression: Financial Statements is the first line of the menu's Finance section", async () => {
      await firstLineOfFinance(page);
    });

    await test.step("regression: it opens /financial-report on the Income Statement of this month — the defaults left out of the address", async () => {
      await openFromMenu(page);
      expect(new URL(page.url()).search, "no tab, grain or range in the address").toBe("");
      await expect(page.getByTestId("financial-report-title")).toHaveText("Financial Statements");
      await expect(page.getByTestId("financial-report-team")).toHaveText(ground.sellerName);
      await expect(page.getByTestId("financial-report-tab-laba-rugi")).toHaveAttribute("aria-selected", "true");
      await expect(page.getByTestId("financial-report-grain-month")).toHaveAttribute("data-state", "checked");
      await expect(page.getByTestId("financial-report-period")).toContainText(monthLabel(Y, M));
    });

    await test.step("regression: the columns are this month and the month before, the amounts said once in rupiah", async () => {
      await expect(page.getByTestId("statement-laba-rugi-col-current")).toHaveText(monthLabel(Y, M));
      await expect(page.getByTestId("statement-laba-rugi-col-previous")).toHaveText(monthLabel(LAST.y, LAST.m));
      await expect(page.getByTestId("statement-laba-rugi-money-note")).toHaveText("Amounts in Rupiah (Rp)");
    });

    await test.step("regression: every row of a selling team's Laba Rugi in SAK EMKM's order, each figure as the read sent it — Admin & commission *no source yet*, the loss −2.000", async () => {
      await drawsTheRead(page, "laba-rugi", s, LABA_RUGI_SELLING);
      await expect(page.getByTestId("statement-labaBersih-current")).toHaveText("−2.000");
      await expect(page.getByTestId("statement-footnote-sellingTiming")).toBeVisible();
    });

    await test.step("regression: only the open tab's statement is read — no Balance Sheet read on the Income Statement", async () => {
      expect(reads.income, "Income Statement reads").toBeGreaterThan(0);
      expect(reads.balance, "Balance Sheet reads").toBe(0);
    });
  });

  test("selling:owner — the Balance Sheet tab: ?tab=neraca, its own read, the month's end beside last month's, no Difference when it balances; Profit this period opens the Income Statement", async ({ page }) => {
    const p = ground.people;
    const reads = countReads(page);
    const s = await read(p.sOwner.token, BALANCE, ground.seller, "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
    await enter(page, p.sOwner, ground.seller);
    await page.goto("/financial-report");
    await expect(page.getByTestId("statement-laba-rugi")).toBeVisible({ timeout: 30_000 });

    await test.step("regression: the tab goes into the address and reads the Balance Sheet", async () => {
      await page.getByTestId("financial-report-tab-neraca").click();
      await expect(page).toHaveURL(/[?&]tab=neraca(&|$)/);
      await expect(page.getByTestId("financial-report-tab-neraca")).toHaveAttribute("aria-selected", "true");
      await expect.poll(() => reads.balance, { message: "Balance Sheet reads" }).toBeGreaterThan(0);
    });

    await test.step("regression: each column is the balance at its month's last day", async () => {
      await expect(page.getByTestId("statement-neraca-col-current")).toHaveText(monthEndLabel(Y, M));
      await expect(page.getByTestId("statement-neraca-col-previous")).toHaveText(monthEndLabel(LAST.y, LAST.m));
      await expect(page.getByTestId("statement-footnote-asOf")).toBeVisible();
    });

    await test.step("regression: a selling team's Neraca as the read sent it — Marketplace balance and Payable to suppliers *no source yet*; it balances, so no Difference line", async () => {
      await drawsTheRead(page, "neraca", s, NERACA_SELLING);
      await expect(page.getByTestId("statement-row-selisih")).toHaveCount(0);
      await expect(page.getByTestId("statement-jumlahKewajibanEkuitas-current")).toHaveText(money(s.current.amounts.JUMLAH_ASET!));
    });

    await test.step("regression: a reload of ?tab=neraca opens the Balance Sheet again", async () => {
      await page.reload();
      await expect(page.getByTestId("financial-report-tab-neraca")).toHaveAttribute("aria-selected", "true");
      await expect(page.getByTestId("statement-kasBank-current")).toHaveText(money(s.current.amounts.KAS_BANK!), { timeout: 30_000 });
    });

    await test.step("regression: Profit this period opens the Income Statement of the same month", async () => {
      expect(await linkOf(page, "labaPeriodeIni")).toBe(`/financial-report?tab=laba-rugi&range=${RANGE}`);
      await page.getByTestId("statement-link-labaPeriodeIni").click();
      await expect(page.getByTestId("financial-report-tab-laba-rugi")).toHaveAttribute("aria-selected", "true");
      await expect(page.getByTestId("statement-labaBersih-current")).toHaveText(money(s.current.amounts.LABA_PERIODE_INI!), { timeout: 30_000 });
    });
  });

  test("selling:owner — each line opens the page that lists its rows, for the month; the whole line is the link; Cash flow opens the Account Report", async ({ page }) => {
    const p = ground.people;
    await enter(page, p.sOwner, ground.seller);
    await page.goto("/financial-report");
    await expect(page.getByTestId("statement-penjualan-current")).toBeVisible({ timeout: 30_000 });

    await test.step("regression: the Income Statement's lines link to Settlement Report, Expenses (by group), Analytic, Account Report and Liability — a total or a line with no source links nowhere", async () => {
      const want: Record<string, string | null> = {
        penjualan: `/settlement/report?range=${RANGE}`,
        pendapatanLain: `/expenses?month=${YM}`,
        hpp: `/analytic?r=${RANGE}`,
        biayaMarketplace: `/settlement/report?range=${RANGE}`,
        adminKomisi: null,
        iklan: `/expenses?month=${YM}&kind=1`,
        ongkosKirim: `/financial-accounts/report?range=${RANGE}`,
        biayaGudang: "/liability",
        gaji: `/expenses?month=${YM}&kind=2`,
        operasional: `/expenses?month=${YM}&kind=3`,
        lainnya: `/expenses?month=${YM}&kind=4`,
        jumlahPendapatan: null,
        labaKotor: null,
        jumlahBeban: null,
        labaBersih: null,
      };
      const got: Record<string, string | null> = {};
      for (const key of Object.keys(want)) got[key] = await linkOf(page, key);
      expect(got).toEqual(want);
    });

    await test.step("regression: the link's hint names the page and the month", async () => {
      // The hover scrolls the line into view first, and a scroll closes an open tooltip (Zag's closeOnScroll): bring it
      // into view, then hover from off the line until the hint shows.
      const link = page.getByTestId("statement-link-operasional");
      const hint = page.getByTestId("statement-link-hint-operasional");
      await link.scrollIntoViewIfNeeded();
      await expect(async () => {
        await page.mouse.move(0, 0);
        await link.hover();
        await expect(hint).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 20_000 });
      await expect(hint).toHaveText(`Open Expenses — ${monthLabel(Y, M)}`);
    });

    await test.step("regression: a click anywhere on the Operational line opens this month's Operasional expenses — S's Listrik among them", async () => {
      await page.getByTestId("statement-operasional-current").click();
      await expect(page).toHaveURL(/\/expenses\?/);
      expect(new URL(page.url()).searchParams.get("kind")).toBe("3");
      await expect(page.getByText(`E2E FinRep FP listrik ${SUFFIX}`).first()).toBeVisible({ timeout: 20_000 });
    });

    await test.step("regression: the Balance Sheet's lines link to Account Report, Liability, Settlement's Not paid out, Products and Accounts — Retained earnings and the no-source lines link nowhere", async () => {
      await page.goto("/financial-report?tab=neraca");
      await expect(page.getByTestId("statement-kasBank-current")).toBeVisible({ timeout: 30_000 });
      const want: Record<string, string | null> = {
        kasBank: `/financial-accounts/report?range=${RANGE}`,
        saldoMarketplace: null,
        piutangAntarTim: "/liability",
        piutangMarketplace: "/settlement?tab=awaiting",
        persediaan: "/products",
        utangAntarTim: "/liability",
        utangPemasok: null,
        modal: "/financial-accounts",
        labaDitahan: null,
        labaPeriodeIni: `/financial-report?tab=laba-rugi&range=${RANGE}`,
      };
      const got: Record<string, string | null> = {};
      for (const key of Object.keys(want)) got[key] = await linkOf(page, key);
      expect(got).toEqual(want);
    });

    await test.step("regression: Cash flow → Account Report opens the team's Account Report", async () => {
      await page.getByTestId("financial-report-cash-flow").click();
      await expect(page).toHaveURL(/\/financial-accounts\/report(\?|$)/);
    });
  });

  test("selling:owner — Yearly puts the year in the address (this year beside last year, a reload keeps it); a past month picked on the calendar reads — for a month the team did not exist in", async ({ page }) => {
    const p = ground.people;
    const year = await read(p.sOwner.token, INCOME, ground.seller, "GROUP_TYPE_YEARLY", `${Y}-01-01`);
    const lastMonth = await read(p.sOwner.token, INCOME, ground.seller, "GROUP_TYPE_MONTHLY", LAST_MONTH.from);
    await enter(page, p.sOwner, ground.seller);
    await page.goto("/financial-report");
    await expect(page.getByTestId("statement-penjualan-current")).toBeVisible({ timeout: 30_000 });

    await test.step("regression: Yearly — ?grain=year&range=<this year>, the columns this year and last year, the figures the yearly read's", async () => {
      await page.getByTestId("financial-report-grain-year").click();
      await expect(page).toHaveURL(/[?&]grain=year(&|$)/);
      expect(new URL(page.url()).searchParams.get("range")).toBe(YEAR_RANGE);
      await expect(page.getByTestId("statement-laba-rugi-col-current")).toHaveText(String(Y));
      await expect(page.getByTestId("statement-laba-rugi-col-previous")).toHaveText(String(Y - 1));
      await drawsTheRead(page, "laba-rugi", year, LABA_RUGI_SELLING);
    });

    await test.step("regression: a year's lines open their pages for the year — Expenses, which has no year, on its December", async () => {
      expect(await linkOf(page, "penjualan")).toBe(`/settlement/report?range=${YEAR_RANGE}&grain=month`);
      expect(await linkOf(page, "operasional")).toBe(`/expenses?month=${Y}-12&kind=3`);
    });

    await test.step("regression: a reload keeps the year", async () => {
      await page.reload();
      await expect(page.getByTestId("financial-report-grain-year")).toHaveAttribute("data-state", "checked");
      await expect(page.getByTestId("statement-laba-rugi-col-current")).toHaveText(String(Y), { timeout: 30_000 });
    });

    await test.step("regression: back to Monthly, last month picked on the calendar — ?range=<last month>, beside the month before, which reads — (S did not exist)", async () => {
      await page.getByTestId("financial-report-grain-month").click();
      await expect(page.getByTestId("statement-laba-rugi-col-current")).toHaveText(monthLabel(Y, M), { timeout: 30_000 });
      await page.getByTestId("financial-report-period").click();
      const calendar = page.getByTestId("financial-report-period-content");
      await expect(calendar).toBeVisible();
      const view = calendar.locator("[data-part='view']:not([hidden])");
      // In January last month is in last year's grid.
      if (LAST.y !== Y) await view.locator("[data-part='prev-trigger']").click();
      await view.locator("[data-part='table-cell-trigger']").nth(LAST.m - 1).click();
      await expect.poll(() => new URL(page.url()).searchParams.get("range")).toBe(`${LAST_MONTH.from}..${LAST_MONTH.to}`);
      await expect(page.getByTestId("statement-laba-rugi-col-current")).toHaveText(monthLabel(LAST.y, LAST.m), { timeout: 30_000 });
      await expect(page.getByTestId("statement-laba-rugi-col-previous")).toHaveText(monthLabel(BEFORE_LAST.y, BEFORE_LAST.m));
      expect(lastMonth.previous.recorded, "S recorded nothing the month before last").toBe(false);
      await drawsTheRead(page, "laba-rugi", lastMonth, LABA_RUGI_SELLING);
      await expect(page.getByTestId("statement-penjualan-previous")).toHaveText("—");
    });
  });

  test("selling:owner — Download: the open tab as an xlsx, one sheet, both periods, every row as drawn with its exact figure; a balanced Balance Sheet carries no Difference row", async ({ page }) => {
    const p = ground.people;
    const income = await read(p.sOwner.token, INCOME, ground.seller, "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
    const balance = await read(p.sOwner.token, BALANCE, ground.seller, "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
    await enter(page, p.sOwner, ground.seller);
    await page.goto("/financial-report");
    await expect(page.getByTestId("statement-penjualan-current")).toBeVisible({ timeout: 30_000 });

    await test.step("regression: the Income Statement's file — laporan-keuangan-laba-rugi-<month>.xlsx, the view row by row, Admin & commission an empty cell", async () => {
      const file = await download(page);
      expect(file.suggestedFilename()).toBe(`laporan-keuangan-laba-rugi-${YM}.xlsx`);
      const sheets = readXlsx(await file.path());
      expect([...sheets.keys()]).toEqual([`Income Statement ${YM}`]);
      expect(sheets.get(`Income Statement ${YM}`)).toEqual(
        expectedSheet(income, LABA_RUGI_SELLING, [monthLabel(Y, M), monthLabel(LAST.y, LAST.m)]),
      );
    });

    await test.step("regression: the Balance Sheet's file — laporan-keuangan-neraca-<month>.xlsx, the month ends as its columns, no Difference row", async () => {
      await page.getByTestId("financial-report-tab-neraca").click();
      await expect(page.getByTestId("statement-kasBank-current")).toBeVisible({ timeout: 30_000 });
      const file = await download(page);
      expect(file.suggestedFilename()).toBe(`laporan-keuangan-neraca-${YM}.xlsx`);
      const sheets = readXlsx(await file.path());
      expect([...sheets.keys()]).toEqual([`Balance Sheet ${YM}`]);
      expect(sheets.get(`Balance Sheet ${YM}`)).toEqual(
        expectedSheet(balance, NERACA_SELLING, [monthEndLabel(Y, M), monthEndLabel(LAST.y, LAST.m)]),
      );
    });
  });

  test("warehouse:owner — the warehouse's own statements: Warehouse services = the fee it earned, no HPP and no Inventory, last month — (W did not exist)", async ({ page }) => {
    const p = ground.people;
    const income = await read(p.wOwner.token, INCOME, ground.warehouse, "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
    const balance = await read(p.wOwner.token, BALANCE, ground.warehouse, "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
    await enter(page, p.wOwner, ground.warehouse);

    await test.step("regression: Financial Statements is the first line of the warehouse's Finance section", async () => {
      await firstLineOfFinance(page);
      await openFromMenu(page);
      await expect(page.getByTestId("financial-report-team")).toHaveText(ground.warehouseName);
    });

    await test.step("regression: a warehouse's Laba Rugi — Warehouse services 2.000, no HPP or Gross Profit; the courier footnote; last month —", async () => {
      await drawsTheRead(page, "laba-rugi", income, LABA_RUGI_WAREHOUSE);
      await expect(page.getByTestId("statement-jasaGudang-current")).toHaveText("2.000");
      await expect(page.getByTestId("statement-jasaGudang-previous")).toHaveText("—");
      await expect(page.getByTestId("statement-footnote-warehouseCourier")).toBeVisible();
      expect(await linkOf(page, "jasaGudang")).toBe(`/statement?range=${RANGE}`);
    });

    await test.step("regression: a warehouse's Neraca — Receivable from teams 2.000 (what S owes), no Inventory line, footnoted", async () => {
      await page.getByTestId("financial-report-tab-neraca").click();
      await drawsTheRead(page, "neraca", balance, NERACA_WAREHOUSE);
      await expect(page.getByTestId("statement-piutangAntarTim-current")).toHaveText("2.000");
      await expect(page.getByTestId("statement-row-persediaan")).toHaveCount(0);
      await expect(page.getByTestId("statement-footnote-warehouseNoStock")).toBeVisible();
      await expect(page.getByTestId("statement-footnote-asOf")).toBeVisible();
    });
  });

  test("selling:owner of T — a Balance Sheet that does not balance shows its Difference last under Equity, in both columns, with its reason; Capital is not stretched; the Difference is a row of the file", async ({ page }) => {
    const s = await read(more.gapOwner.token, BALANCE, more.gapTeam, "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
    await enter(page, more.gapOwner, more.gapTeam);
    await page.goto("/financial-report?tab=neraca");

    await test.step("regression: the Difference line, last under Equity before the bottom line — 500 this month, 0 last month — with one line of why", async () => {
      await drawsTheRead(page, "neraca", s, withGap(NERACA_SELLING));
      await expect(page.getByTestId("statement-selisih-current")).toHaveText("500");
      await expect(page.getByTestId("statement-selisih-previous")).toHaveText("0");
      await expect(page.getByTestId("statement-selisih-why")).toHaveText(
        "The figures come from separate services and do not meet yet — e.g. the marketplace balance and its admin fees are not recorded.",
      );
    });

    await test.step("regression: Capital stays the account's opening 100.000 and Total Liabilities and Equity meets Total Assets only with the Difference", async () => {
      await expect(page.getByTestId("statement-modal-current")).toHaveText("100.000");
      await expect(page.getByTestId("statement-jumlahAset-current")).toHaveText("100.500");
      await expect(page.getByTestId("statement-jumlahEkuitas-current")).toHaveText("100.000");
      await expect(page.getByTestId("statement-jumlahKewajibanEkuitas-current")).toHaveText("100.500");
    });

    await test.step("regression: the file carries the Difference as a row like any other", async () => {
      const file = await download(page);
      expect(file.suggestedFilename()).toBe(`laporan-keuangan-neraca-${YM}.xlsx`);
      const rows = readXlsx(await file.path()).get(`Balance Sheet ${YM}`);
      expect(rows).toEqual(expectedSheet(s, withGap(NERACA_SELLING), [monthEndLabel(Y, M), monthEndLabel(LAST.y, LAST.m)]));
      expect(rows).toContainEqual(["Difference", "500", "0"]);
    });
  });

  test("selling:owner of E — a team with nothing recorded: No financial records yet on both tabs, never zeros, Download off", async ({ page }) => {
    await enter(page, more.emptyOwner, more.emptyTeam);
    await firstLineOfFinance(page);
    await openFromMenu(page);

    for (const tab of ["laba-rugi", "neraca"] as const) {
      await test.step(`regression: the ${tab === "neraca" ? "Balance Sheet" : "Income Statement"} — the empty hint, no statement, Download off`, async () => {
        await page.getByTestId(`financial-report-tab-${tab}`).click();
        const hint = page.getByTestId("financial-report-empty");
        await expect(hint).toBeVisible({ timeout: 30_000 });
        await expect(hint).toContainText("No financial records yet");
        await expect(page.getByTestId(`statement-${tab}`)).toHaveCount(0);
        await expect(page.getByTestId("financial-report-export")).toBeDisabled();
      });
    }
  });

  test("Who sees the line: selling:admin and warehouse:admin read it first in Finance; selling:cs and warehouse:staff have no line, and a CS who types the address sees the refusal — no statement, no zeros, Download off", async ({ page }) => {
    const p = ground.people;
    for (const [who, person, teamId] of [
      ["selling:admin", p.sAdmin, ground.seller],
      ["warehouse:admin", p.wAdmin, ground.warehouse],
    ] as const) {
      await test.step(`regression: ${who} — Financial Statements is the first line of Finance`, async () => {
        await enter(page, person, teamId);
        await firstLineOfFinance(page);
      });
    }

    for (const [who, person, teamId] of [
      ["selling:cs", p.sCs, ground.seller],
      ["warehouse:staff", p.wStaff, ground.warehouse],
    ] as const) {
      await test.step(`regression: ${who} — no Financial Statements line anywhere in the menu`, async () => {
        await enter(page, person, teamId);
        await expect(page.getByTestId("sidebar")).toBeVisible();
        await expect(page.locator('a[href="/financial-report"]')).toHaveCount(0);
      });
    }

    await test.step("regression: selling:cs on /financial-report — the read is refused: its reason in red, no statement, no zeros, Download off", async () => {
      await enter(page, p.sCs, ground.seller);
      await page.goto("/financial-report");
      const error = page.getByTestId("financial-report-error");
      await expect(error).toBeVisible({ timeout: 30_000 });
      await expect(error).not.toHaveText("");
      await expect(page.getByTestId("statement-laba-rugi")).toHaveCount(0);
      await expect(page.getByTestId("financial-report-empty")).toHaveCount(0);
      await expect(page.getByTestId("financial-report-export")).toBeDisabled();
    });
  });

  test("root in the root team — Financial Statements first in Finance: the root team's own statement (a warehouse's rows without Warehouse services), then a picked selling team's, its lines linking only to the money pages with the pick", async ({ page }) => {
    const rootToken = await root();
    const own = await read(rootToken, INCOME, "1", "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
    const s = await read(rootToken, INCOME, ground.seller, "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
    const sBalance = await read(rootToken, BALANCE, ground.seller, "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
    await enter(page, { username: ROOT_USERNAME }, "1", ROOT_PASSWORD);
    const picker = page.getByTestId("root-money-team-picker");

    await test.step("regression: root's Finance section opens with Financial Statements; the page has the money bar, Root team picked, no ?team=", async () => {
      await firstLineOfFinance(page);
      await openFromMenu(page);
      await expect(page.getByTestId("root-money-scope-bar")).toBeVisible();
      await expect(picker.getByTestId("team-select-selected")).toContainText("Root team");
      expect(new URL(page.url()).searchParams.get("team")).toBeNull();
    });

    await test.step("regression: the root team's own Income Statement — a warehouse's rows without Warehouse services, no footnote, every line linking within the money pages (or the empty hint when team 1 recorded nothing this month)", async () => {
      // Team 1 is shared with other specs: the figures are whatever the read says, read just before.
      if (!own.current.recorded) {
        await expect(page.getByTestId("financial-report-empty")).toBeVisible({ timeout: 30_000 });
        return;
      }
      await drawsTheRead(page, "laba-rugi", own, LABA_RUGI_ROOT);
      await expect(page.getByTestId("statement-row-jasaGudang")).toHaveCount(0);
      await expect(page.locator('[data-testid^="statement-footnote-"]')).toHaveCount(0);
      expect(await linkOf(page, "operasional")).toBe(`/expenses?month=${YM}&kind=3`);
    });

    await test.step("regression: picking S keeps this page — ?team=<S>, the acting-as strip, S's badge and S's figures", async () => {
      await pickTeam(page, picker, ground.sellerCode);
      await expect(page).toHaveURL(new RegExp(`/financial-report\\?(.*&)?team=${ground.seller}(&|$)`));
      await expect(page.getByTestId("root-money-acting-as")).toBeVisible();
      await expect(page.getByTestId("financial-report-team")).toHaveText(ground.sellerName);
      await drawsTheRead(page, "laba-rugi", s, LABA_RUGI_SELLING);
    });

    await test.step("regression: through the root team only the money pages are linked, each with the pick — Sales, Marketplace fees, HPP and Warehouse fees drawn without a link", async () => {
      const want: Record<string, string | null> = {
        penjualan: null,
        pendapatanLain: `/expenses?month=${YM}&team=${ground.seller}`,
        hpp: null,
        biayaMarketplace: null,
        iklan: `/expenses?month=${YM}&kind=1&team=${ground.seller}`,
        ongkosKirim: `/financial-accounts/report?range=${RANGE}&team=${ground.seller}`,
        biayaGudang: null,
        operasional: `/expenses?month=${YM}&kind=3&team=${ground.seller}`,
      };
      const got: Record<string, string | null> = {};
      for (const key of Object.keys(want)) got[key] = await linkOf(page, key);
      expect(got).toEqual(want);
    });

    await test.step("regression: the picked team's Balance Sheet links Account Report, Accounts and this page with the pick — never Liability, Settlement or Products", async () => {
      await page.getByTestId("financial-report-tab-neraca").click();
      await drawsTheRead(page, "neraca", sBalance, NERACA_SELLING);
      const want: Record<string, string | null> = {
        kasBank: `/financial-accounts/report?range=${RANGE}&team=${ground.seller}`,
        piutangAntarTim: null,
        piutangMarketplace: null,
        persediaan: null,
        utangAntarTim: null,
        modal: `/financial-accounts?team=${ground.seller}`,
        labaPeriodeIni: `/financial-report?tab=laba-rugi&range=${RANGE}&team=${ground.seller}`,
      };
      const got: Record<string, string | null> = {};
      for (const key of Object.keys(want)) got[key] = await linkOf(page, key);
      expect(got).toEqual(want);
    });

    await test.step("regression: a picked line opens S's Expenses under the pick — S's Listrik among them", async () => {
      await page.getByTestId("financial-report-tab-laba-rugi").click();
      await page.getByTestId("statement-link-operasional").click();
      await expect(page).toHaveURL(/\/expenses\?/);
      const at = new URL(page.url()).searchParams;
      expect([at.get("kind"), at.get("team")]).toEqual(["3", ground.seller]);
      await expect(page.getByTestId("root-money-acting-as")).toBeVisible();
      await expect(page.getByText(`E2E FinRep FP listrik ${SUFFIX}`).first()).toBeVisible({ timeout: 20_000 });
    });
  });

  test("selling:owner on a phone — the More sheet's Financial Statements line sits right before Liability; each line a block; Download is the header's icon", async ({ page }) => {
    const p = ground.people;
    const s = await read(p.sOwner.token, INCOME, ground.seller, "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
    await page.setViewportSize({ width: 390, height: 844 });
    // The phone shell names its person only inside the sheet's profile view: the bottom bar is the sign the app is in.
    await signInAs(page, p.sOwner.username, PASSWORD, ground.seller);
    await page.goto("/");
    await expect(page.getByTestId("bottom-nav")).toBeVisible();

    await test.step("regression: in the More sheet, Financial Statements comes right before the Liability section", async () => {
      await page.getByTestId("bottom-nav-more").click();
      const sheet = page.getByTestId("menu-sheet");
      await expect(sheet).toBeVisible();
      const order = await sheet
        .locator('a[href], [data-testid^="sheet-section-"]')
        .evaluateAll((els) => els.map((e) => e.getAttribute("data-testid") ?? e.getAttribute("href") ?? ""));
      const at = order.indexOf("/financial-report");
      expect(at, `the sheet's lines: ${order.join(" · ")}`).toBeGreaterThanOrEqual(0);
      expect(order[at + 1]).toBe("sheet-section-nav.liability");
      await sheet.locator('a[href="/financial-report"]').click();
      await expect(page).toHaveURL(/\/financial-report$/);
      await expect(sheet).toBeHidden();
    });

    await test.step("regression: the statement as blocks, each figure as the read sent it", async () => {
      await expect(page.getByTestId("statement-laba-rugi")).toHaveAttribute("data-layout", "blocks", { timeout: 30_000 });
      await drawsTheRead(page, "laba-rugi", s, LABA_RUGI_SELLING);
    });

    await test.step("regression: Download from the header's icon hands over the same file", async () => {
      const file = await download(page);
      expect(file.suggestedFilename()).toBe(`laporan-keuangan-laba-rugi-${YM}.xlsx`);
      expect(readXlsx(await file.path()).get(`Income Statement ${YM}`)).toEqual(
        expectedSheet(s, LABA_RUGI_SELLING, [monthLabel(Y, M), monthLabel(LAST.y, LAST.m)]),
      );
    });
  });

  // ── #456 — Harian, a period beside Bulanan and Tahunan (harian-is-a-period-beside-bulanan-and-tahunan) ─────────────
  // The story's this-month events (the restock, the order, its fee, Listrik) are all recorded TODAY, so today's Laba
  // Rugi is the month's story and yesterday holds nothing — every figure is still compared with the DAILY read.

  test("selling:owner — Daily (#456): the period buttons read Daily · Monthly · Yearly and the page still opens on Monthly; Daily is today so far beside yesterday, the daily read's figures; the calendar's day grid stops at today; a past day picked reads beside the day before", async ({ page }) => {
    const p = ground.people;
    const today = await read(p.sOwner.token, INCOME, ground.seller, DAILY, TODAY);
    const yesterday = await read(p.sOwner.token, INCOME, ground.seller, DAILY, YESTERDAY);
    await enter(page, p.sOwner, ground.seller);
    await page.goto("/financial-report");
    await expect(page.getByTestId("statement-penjualan-current")).toBeVisible({ timeout: 30_000 });

    await test.step("regression: three period buttons, Daily first — Daily · Monthly · Yearly; the page opened on Monthly, this month", async () => {
      const grains = page.getByTestId("financial-report-grain").locator('[data-testid^="financial-report-grain-"]');
      expect(await grains.evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")))).toEqual([
        "financial-report-grain-day",
        "financial-report-grain-month",
        "financial-report-grain-year",
      ]);
      await expect(grains).toHaveText(["Daily", "Monthly", "Yearly"]);
      await expect(page.getByTestId("financial-report-grain-month")).toHaveAttribute("data-state", "checked");
      await expect(page.getByTestId("statement-laba-rugi-col-current")).toHaveText(monthLabel(Y, M));
      await expect(page.getByTestId("financial-report-period-running")).toHaveCount(0);
    });

    await test.step("regression: Daily — ?grain=day&range=<today>..<today>; the date button names today with its *so far* badge", async () => {
      await page.getByTestId("financial-report-grain-day").click();
      await expect.poll(() => [grainIn(page), rangeIn(page)]).toEqual(["day", dayRange(TODAY)]);
      await expect(page.getByTestId("financial-report-grain-day")).toHaveAttribute("data-state", "checked");
      const button = page.getByTestId("financial-report-period");
      await expect(button).toHaveAttribute("aria-label", "Pick a day");
      await expect(button).toContainText(dayLabel(TODAY));
      await expect(page.getByTestId("financial-report-period-running")).toHaveText("so far");
    });

    await test.step("regression: the Income Statement of today — so far — beside yesterday, every line as the daily read sent it", async () => {
      await expect(page.getByTestId("statement-laba-rugi-col-current")).toHaveText(TODAY_COLUMN, { timeout: 30_000 });
      await expect(page.getByTestId("statement-laba-rugi-col-previous")).toHaveText(dayLabel(YESTERDAY));
      await drawsTheRead(page, "laba-rugi", today, LABA_RUGI_SELLING);
    });

    await test.step("regression: the calendar opens at its day grid — no day after today can be picked; today is the one marked, and the line under the grid names it still running", async () => {
      await page.getByTestId("financial-report-period").click();
      const cells = await dayCells(page);
      expect(cells.length, "the day grid's cells").toBeGreaterThanOrEqual(28);
      const after = cells.filter((c) => c.day > TODAY);
      if (TODAY < THIS_MONTH.to) expect(after.length, "this month's days after today are in the grid").toBeGreaterThan(0);
      expect(after.filter((c) => !c.disabled).map((c) => c.day), "days after today that can be picked").toEqual([]);
      expect(cells.filter((c) => c.today).map((c) => c.day), "the day marked as today").toEqual([TODAY]);
      expect(cells.find((c) => c.day === TODAY)?.disabled, "today can be picked").toBe(false);
      await expect(page.getByTestId("financial-report-period-today")).toHaveText(
        `Today, ${dayLabel(TODAY)}, is still running — its figures are the day so far.`,
      );
    });

    await test.step("regression: yesterday picked on the grid — ?range=<yesterday>, beside the day before, no *so far*; every line as its daily read sent it", async () => {
      await pickDay(page, YESTERDAY);
      await expect(page.getByTestId("statement-laba-rugi-col-current")).toHaveText(dayLabel(YESTERDAY), { timeout: 30_000 });
      await expect(page.getByTestId("statement-laba-rugi-col-previous")).toHaveText(dayLabel(DAY_BEFORE_YESTERDAY));
      await expect(page.getByTestId("financial-report-period-running")).toHaveCount(0);
      await drawsTheRead(page, "laba-rugi", yesterday, LABA_RUGI_SELLING);
    });

    await test.step("regression: a reload keeps the day", async () => {
      await page.reload();
      await expect(page.getByTestId("financial-report-grain-day")).toHaveAttribute("data-state", "checked");
      await expect(page.getByTestId("statement-laba-rugi-col-current")).toHaveText(dayLabel(YESTERDAY), { timeout: 30_000 });
    });
  });

  test("selling:owner — Daily's Balance Sheet (#456): the end of today, so far, beside the end of yesterday; Profit this period is that day's own Net Profit and opens the Income Statement on the same day", async ({ page }) => {
    const p = ground.people;
    const balance = await read(p.sOwner.token, BALANCE, ground.seller, DAILY, TODAY);
    const income = await read(p.sOwner.token, INCOME, ground.seller, DAILY, TODAY);
    const reads = countReads(page);
    await enter(page, p.sOwner, ground.seller);
    await page.goto(`/financial-report?tab=neraca&grain=day&range=${dayRange(TODAY)}`);

    await test.step("regression: each column is the balance at its day's end — today, so far, beside yesterday; only the Balance Sheet is read", async () => {
      await expect(page.getByTestId("statement-neraca-col-current")).toHaveText(TODAY_COLUMN, { timeout: 30_000 });
      await expect(page.getByTestId("statement-neraca-col-previous")).toHaveText(dayLabel(YESTERDAY));
      await expect(page.getByTestId("statement-footnote-asOf")).toBeVisible();
      await expect.poll(() => reads.balance, { message: "Balance Sheet reads" }).toBeGreaterThan(0);
      expect(reads.income, "Income Statement reads").toBe(0);
    });

    await test.step("regression: every line as the daily read sent it", async () => {
      await drawsTheRead(page, "neraca", balance, neracaRows(balance, NERACA_SELLING));
    });

    await test.step("regression: Profit this period is the day's own Net Profit — today's, and yesterday's in its column", async () => {
      expect(balance.current.amounts.LABA_PERIODE_INI, "the reads: today's Profit this period = today's Net Profit").toBe(
        income.current.amounts.LABA_BERSIH,
      );
      await expect(page.getByTestId("statement-labaPeriodeIni-current")).toHaveText(money(income.current.amounts.LABA_BERSIH ?? 0));
      if (balance.previous.recorded && income.previous.recorded) {
        await expect(page.getByTestId("statement-labaPeriodeIni-previous")).toHaveText(money(income.previous.amounts.LABA_BERSIH ?? 0));
      }
    });

    await test.step("regression: Profit this period opens the Income Statement on the same day", async () => {
      expect(await linkOf(page, "labaPeriodeIni")).toBe(`/financial-report?tab=laba-rugi&grain=day&range=${dayRange(TODAY)}`);
      await page.getByTestId("statement-link-labaPeriodeIni").click();
      await expect(page.getByTestId("financial-report-tab-laba-rugi")).toHaveAttribute("aria-selected", "true");
      await expect(page.getByTestId("financial-report-grain-day")).toHaveAttribute("data-state", "checked");
      await expect(page.getByTestId("statement-laba-rugi-col-current")).toHaveText(TODAY_COLUMN, { timeout: 30_000 });
      await expect(page.getByTestId("statement-labaBersih-current")).toHaveText(money(income.current.amounts.LABA_BERSIH ?? 0));
    });
  });

  test("selling:owner — on a day (#456) each line opens its page on that same day — Expenses by ?range= too; Liability, Not paid out, Products and Accounts as they stand today; the hint names the day", async ({ page }) => {
    const p = ground.people;
    const D = dayRange(TODAY);
    await enter(page, p.sOwner, ground.seller);
    await page.goto(`/financial-report?grain=day&range=${D}`);
    await expect(page.getByTestId("statement-penjualan-current")).toBeVisible({ timeout: 30_000 });

    await test.step("regression: the Income Statement's lines on the day — Settlement Report, Analytic, Account Report and Expenses (by group) open on that day; a total or a no-source line links nowhere", async () => {
      const want: Record<string, string | null> = {
        penjualan: `/settlement/report?range=${D}`,
        pendapatanLain: `/expenses?range=${D}`,
        hpp: `/analytic?r=${D}`,
        biayaMarketplace: `/settlement/report?range=${D}`,
        adminKomisi: null,
        iklan: `/expenses?range=${D}&kind=1`,
        ongkosKirim: `/financial-accounts/report?range=${D}`,
        biayaGudang: "/liability",
        gaji: `/expenses?range=${D}&kind=2`,
        operasional: `/expenses?range=${D}&kind=3`,
        lainnya: `/expenses?range=${D}&kind=4`,
        jumlahPendapatan: null,
        labaKotor: null,
        jumlahBeban: null,
        labaBersih: null,
      };
      expect(await linksOf(page, Object.keys(want))).toEqual(want);
    });

    await test.step("regression: the hint names the day — or *as it stands today* for a position", async () => {
      await expect(await hintOf(page, "operasional")).toHaveText(`Open Expenses — ${dayLabel(TODAY)}`);
      await expect(await hintOf(page, "biayaGudang")).toHaveText("Open Liability — as it stands today");
    });

    await test.step("regression: a click on the Operational line opens Expenses on that day, Operational — S's Listrik of today among them", async () => {
      await page.getByTestId("statement-operasional-current").click();
      await expect(page).toHaveURL(/\/expenses\?/);
      const at = new URL(page.url()).searchParams;
      expect([at.get("range"), at.get("kind")]).toEqual([D, "3"]);
      await expect(page.getByText(`E2E FinRep FP listrik ${SUFFIX}`).first()).toBeVisible({ timeout: 20_000 });
    });

    await test.step("regression: the Balance Sheet's lines on the day — Account Report on that day, Profit this period this page on that day; Liability, Not paid out, Products and Accounts as they stand", async () => {
      await page.goto(`/financial-report?tab=neraca&grain=day&range=${D}`);
      await expect(page.getByTestId("statement-kasBank-current")).toBeVisible({ timeout: 30_000 });
      const want: Record<string, string | null> = {
        kasBank: `/financial-accounts/report?range=${D}`,
        saldoMarketplace: null,
        piutangAntarTim: "/liability",
        piutangMarketplace: "/settlement?tab=awaiting",
        persediaan: "/products",
        utangAntarTim: "/liability",
        utangPemasok: null,
        modal: "/financial-accounts",
        labaDitahan: null,
        labaPeriodeIni: `/financial-report?tab=laba-rugi&grain=day&range=${D}`,
      };
      expect(await linksOf(page, Object.keys(want))).toEqual(want);
    });
  });

  test("selling:owner — switching the period (#456): Monthly → Daily lands on today; Daily → Monthly / Yearly on the day's month / year; Yearly → Daily on today in this year; a past month → Daily on its last day; last year → Daily on its 31 December", async ({ page }) => {
    const p = ground.people;
    const LAST_RANGE = `${LAST_MONTH.from}..${LAST_MONTH.to}`;
    const LAST_YEAR = `${Y - 1}-01-01..${Y - 1}-12-31`;
    await enter(page, p.sOwner, ground.seller);
    await page.goto("/financial-report");
    await expect(page.getByTestId("statement-penjualan-current")).toBeVisible({ timeout: 30_000 });

    /** The grain's button clicked: the address lands on `range` (this month's may be left out — the default). */
    const switchTo = async (grain: "day" | "month" | "year", range: string) => {
      await page.getByTestId(`financial-report-grain-${grain}`).click();
      await expect.poll(() => [grainIn(page), rangeIn(page) ?? RANGE], { message: `→ ${grain}` }).toEqual([grain, range]);
      await expect(page.getByTestId(`financial-report-grain-${grain}`)).toHaveAttribute("data-state", "checked");
    };

    await test.step("regression: this month, Monthly → Daily: today", async () => {
      await switchTo("day", dayRange(TODAY));
    });
    await test.step("regression: Daily → Monthly: the day's month, this month", async () => {
      await switchTo("month", RANGE);
    });
    await test.step("regression: Monthly → Yearly → Daily: today, in this year; Daily → Yearly: the day's year", async () => {
      await switchTo("year", YEAR_RANGE);
      await switchTo("day", dayRange(TODAY));
      await switchTo("year", YEAR_RANGE);
    });
    await test.step("regression: last month, Monthly → Daily: its last day; Daily → Monthly: that month again", async () => {
      await page.goto(`/financial-report?range=${LAST_RANGE}`);
      await expect(page.getByTestId("statement-laba-rugi-col-current")).toHaveText(monthLabel(LAST.y, LAST.m), { timeout: 30_000 });
      await switchTo("day", dayRange(LAST_MONTH.to));
      await expect(page.getByTestId("financial-report-period")).toContainText(dayLabel(LAST_MONTH.to));
      await switchTo("month", LAST_RANGE);
    });
    await test.step("regression: last year, Yearly → Daily: its 31 December", async () => {
      await page.goto(`/financial-report?grain=year&range=${LAST_YEAR}`);
      await expect(page.getByTestId("financial-report-period")).toContainText(String(Y - 1), { timeout: 30_000 });
      await switchTo("day", dayRange(`${Y - 1}-12-31`));
      await expect(page.getByTestId("financial-report-period")).toContainText(dayLabel(`${Y - 1}-12-31`));
    });
  });

  test("warehouse:owner — Daily (#456): the warehouse's own lines for today beside yesterday; Warehouse services opens its Statement on that day; its Statement line stays in the menu", async ({ page }) => {
    const p = ground.people;
    const income = await read(p.wOwner.token, INCOME, ground.warehouse, DAILY, TODAY);
    const D = dayRange(TODAY);
    await enter(page, p.wOwner, ground.warehouse);

    await test.step("regression: the warehouse's Statement stays a line of its Finance section", async () => {
      await expect(financeSection(page).locator('a[href="/statement"]')).toBeVisible();
    });

    await test.step("regression: Daily — the warehouse's Income Statement for today, so far, beside yesterday; Warehouse services today = the fee it earned", async () => {
      await page.goto("/financial-report");
      await expect(page.getByTestId("statement-jasaGudang-current")).toBeVisible({ timeout: 30_000 });
      await page.getByTestId("financial-report-grain-day").click();
      await expect.poll(() => rangeIn(page)).toBe(D);
      await expect(page.getByTestId("statement-laba-rugi-col-current")).toHaveText(TODAY_COLUMN, { timeout: 30_000 });
      await expect(page.getByTestId("statement-laba-rugi-col-previous")).toHaveText(dayLabel(YESTERDAY));
      await drawsTheRead(page, "laba-rugi", income, LABA_RUGI_WAREHOUSE);
      await expect(page.getByTestId("statement-jasaGudang-current")).toHaveText("2.000");
    });

    await test.step("regression: Warehouse services opens the warehouse's Statement on that same day — its row for today", async () => {
      expect(await linkOf(page, "jasaGudang")).toBe(`/statement?range=${D}`);
      await page.getByTestId("statement-link-jasaGudang").click();
      await expect(page).toHaveURL(/\/statement\?/);
      expect(rangeIn(page)).toBe(D);
      await expect(page.getByTestId(`statement-row-${TODAY}`)).toBeVisible({ timeout: 30_000 });
    });
  });

  test("root in the root team — a picked selling team on Daily (#456): its statement for today beside yesterday, its lines linking within the money pages with the pick, on that day", async ({ page }) => {
    const rootToken = await root();
    const s = await read(rootToken, INCOME, ground.seller, DAILY, TODAY);
    const D = dayRange(TODAY);
    const S = ground.seller;
    await enter(page, { username: ROOT_USERNAME }, "1", ROOT_PASSWORD);
    await page.goto(`/financial-report?team=${S}`);
    await expect(page.getByTestId("root-money-acting-as")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("financial-report-team")).toHaveText(ground.sellerName);

    await test.step("regression: Daily under the pick — ?grain=day&range=<today>, ?team= kept; S's figures for today beside yesterday", async () => {
      await page.getByTestId("financial-report-grain-day").click();
      await expect.poll(() => rangeIn(page)).toBe(D);
      expect(new URL(page.url()).searchParams.get("team")).toBe(S);
      await expect(page.getByTestId("statement-laba-rugi-col-current")).toHaveText(TODAY_COLUMN, { timeout: 30_000 });
      await drawsTheRead(page, "laba-rugi", s, LABA_RUGI_SELLING);
    });

    await test.step("regression: only the money pages are linked, each on the day with the pick", async () => {
      const want: Record<string, string | null> = {
        penjualan: null,
        pendapatanLain: `/expenses?range=${D}&team=${S}`,
        hpp: null,
        biayaMarketplace: null,
        iklan: `/expenses?range=${D}&kind=1&team=${S}`,
        ongkosKirim: `/financial-accounts/report?range=${D}&team=${S}`,
        biayaGudang: null,
        operasional: `/expenses?range=${D}&kind=3&team=${S}`,
      };
      expect(await linksOf(page, Object.keys(want))).toEqual(want);
    });
  });

  test("selling:owner of E — Daily (#456): a team with nothing recorded shows No financial records yet on a day too, on both tabs, Download off", async ({ page }) => {
    await enter(page, more.emptyOwner, more.emptyTeam);
    await page.goto(`/financial-report?grain=day&range=${dayRange(TODAY)}`);

    for (const tab of ["laba-rugi", "neraca"] as const) {
      await test.step(`regression: the ${tab === "neraca" ? "Balance Sheet" : "Income Statement"} of today — the empty hint, no statement, Download off`, async () => {
        await page.getByTestId(`financial-report-tab-${tab}`).click();
        await expect(page.getByTestId("financial-report-grain-day")).toHaveAttribute("data-state", "checked");
        const hint = page.getByTestId("financial-report-empty");
        await expect(hint).toBeVisible({ timeout: 30_000 });
        await expect(hint).toContainText("No financial records yet");
        await expect(page.getByTestId(`statement-${tab}`)).toHaveCount(0);
        await expect(page.getByTestId("financial-report-export")).toBeDisabled();
      });
    }
  });

  test("selling:owner on a phone — Daily (#456): the three period buttons with the date button under them, nothing past the screen's edge; today's statement as blocks", async ({ page }) => {
    const p = ground.people;
    const s = await read(p.sOwner.token, INCOME, ground.seller, DAILY, TODAY);
    await page.setViewportSize({ width: 390, height: 844 });
    await signInAs(page, p.sOwner.username, PASSWORD, ground.seller);
    await page.goto(`/financial-report?grain=day&range=${dayRange(TODAY)}`);
    await expect(page.getByTestId("statement-laba-rugi")).toHaveAttribute("data-layout", "blocks", { timeout: 30_000 });

    await test.step("regression: Daily · Monthly · Yearly, Daily picked; the date button — today, so far — wraps under them", async () => {
      await expect(page.getByTestId("financial-report-grain").locator('[data-testid^="financial-report-grain-"]')).toHaveText([
        "Daily",
        "Monthly",
        "Yearly",
      ]);
      await expect(page.getByTestId("financial-report-grain-day")).toHaveAttribute("data-state", "checked");
      await expect(page.getByTestId("financial-report-period")).toContainText(dayLabel(TODAY));
      await expect(page.getByTestId("financial-report-period-running")).toBeVisible();
      const grains = await page.getByTestId("financial-report-grain").boundingBox();
      const button = await page.getByTestId("financial-report-period").boundingBox();
      expect(grains && button, "both drawn").toBeTruthy();
      expect(button!.y, "the date button starts below the period buttons").toBeGreaterThanOrEqual(grains!.y + grains!.height - 1);
    });

    await test.step("regression: nothing runs past the screen's edge", async () => {
      const [scroll, width] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
      expect(scroll, "the page's width").toBeLessThanOrEqual(width);
      for (const id of ["financial-report-grain", "financial-report-period", "statement-laba-rugi"]) {
        const box = await page.getByTestId(id).boundingBox();
        expect(box!.x + box!.width, `${id}'s right edge`).toBeLessThanOrEqual(width + 0.5);
      }
    });

    await test.step("regression: today's statement as blocks, each figure as the daily read sent it", async () => {
      await drawsTheRead(page, "laba-rugi", s, LABA_RUGI_SELLING);
    });
  });

  // Last but one: a red here leaves every earlier test of this serial describe run.
  test("selling:owner — a day in the address (#456 *As drawn* 4): tomorrow opens today and is never asked of the read; Download on a day — laporan-keuangan-<tab>-<day>.xlsx, the view's two day columns", async ({ page }) => {
    const p = ground.people;
    const today = await read(p.sOwner.token, INCOME, ground.seller, DAILY, TODAY);
    const yBalance = await read(p.sOwner.token, BALANCE, ground.seller, DAILY, YESTERDAY);
    const bodies = readBodies(page);
    await enter(page, p.sOwner, ground.seller);

    await test.step("regression: ?range=<tomorrow> opens today — so far — and no read is sent for tomorrow", async () => {
      await page.goto(`/financial-report?grain=day&range=${dayRange(TOMORROW)}`);
      await expect(page.getByTestId("statement-laba-rugi-col-current")).toHaveText(TODAY_COLUMN, { timeout: 30_000 });
      await expect(page.getByTestId("financial-report-period")).toContainText(dayLabel(TODAY));
      await expect(page.getByTestId("financial-report-period-running")).toBeVisible();
      await drawsTheRead(page, "laba-rugi", today, LABA_RUGI_SELLING);
      expect(bodies.length, "statement reads sent").toBeGreaterThan(0);
      expect(bodies.filter((b) => b.includes(TOMORROW)), "reads sent for tomorrow").toEqual([]);
    });

    await test.step("regression: the Income Statement's file on today — laporan-keuangan-laba-rugi-<today>.xlsx, its columns as drawn (today so far, yesterday), every row's exact figure", async () => {
      const file = await download(page);
      expect(file.suggestedFilename()).toBe(`laporan-keuangan-laba-rugi-${TODAY}.xlsx`);
      const sheets = readXlsx(await file.path());
      expect([...sheets.keys()]).toEqual([`Income Statement ${TODAY}`]);
      expect(sheets.get(`Income Statement ${TODAY}`)).toEqual(expectedSheet(today, LABA_RUGI_SELLING, [TODAY_COLUMN, dayLabel(YESTERDAY)]));
    });

    await test.step("regression: the Balance Sheet's file on yesterday — laporan-keuangan-neraca-<yesterday>.xlsx, the two day ends as its columns", async () => {
      await page.goto(`/financial-report?tab=neraca&grain=day&range=${dayRange(YESTERDAY)}`);
      await expect(page.getByTestId("statement-neraca-col-current")).toHaveText(dayLabel(YESTERDAY), { timeout: 30_000 });
      await expect(page.getByTestId("statement-neraca-col-previous")).toHaveText(dayLabel(DAY_BEFORE_YESTERDAY));
      await expect(page.getByTestId("statement-kasBank-current")).toBeVisible();
      const file = await download(page);
      expect(file.suggestedFilename()).toBe(`laporan-keuangan-neraca-${YESTERDAY}.xlsx`);
      const sheets = readXlsx(await file.path());
      expect([...sheets.keys()]).toEqual([`Balance Sheet ${YESTERDAY}`]);
      expect(sheets.get(`Balance Sheet ${YESTERDAY}`)).toEqual(
        expectedSheet(yBalance, neracaRows(yBalance, NERACA_SELLING), [dayLabel(YESTERDAY), dayLabel(DAY_BEFORE_YESTERDAY)]),
      );
    });
  });

  // Last in the file: the app bug it pinned as an EXPECTED FAILURE went back to revamp_dev with #456 (report
  // e2e_report/tester/*-462-menu-sheet-sections.md) and is fixed (snapshot e16fc23d, period.ts periodOf: on Harian the
  // range is taken only when it names ONE readable day up to today — anything else opens today), so the flag is gone.
  test("selling:owner — a day in the address it cannot read opens today, as a future day does (#456 *As drawn* 4)", async ({ page }) => {
    const p = ground.people;
    await enter(page, p.sOwner, ground.seller);

    await test.step("regression: ?range= that names no day opens today — so far", async () => {
      await page.goto("/financial-report?grain=day&range=not-a-day");
      await expect(page.getByTestId("financial-report-grain-day")).toHaveAttribute("data-state", "checked", { timeout: 30_000 });
      await expect(page.getByTestId("statement-laba-rugi-col-previous")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("statement-laba-rugi-col-current")).toHaveText(TODAY_COLUMN, { timeout: 5_000 });
      await expect(page.getByTestId("financial-report-period")).toContainText(dayLabel(TODAY));
    });

    await test.step("regression: Harian with no ?range= at all opens today too — so far (#456 fix)", async () => {
      await page.goto("/financial-report?grain=day");
      await expect(page.getByTestId("financial-report-grain-day")).toHaveAttribute("data-state", "checked", { timeout: 30_000 });
      await expect(page.getByTestId("statement-laba-rugi-col-previous")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("statement-laba-rugi-col-current")).toHaveText(TODAY_COLUMN, { timeout: 5_000 });
      await expect(page.getByTestId("financial-report-period")).toContainText(dayLabel(TODAY));
    });
  });
});
