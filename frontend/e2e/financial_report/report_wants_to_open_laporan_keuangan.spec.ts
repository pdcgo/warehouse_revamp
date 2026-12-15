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
});
