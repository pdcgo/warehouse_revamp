import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { today } from "./metric_ground";
import { readXlsx } from "./xlsx";
import {
  COLUMN,
  SELLING,
  WAREHOUSE,
  type Role,
  type Side,
  account,
  accountName,
  balance,
  capital,
  cell,
  day,
  figure,
  openReport,
  pickAccount,
  pickRange,
  posted,
  reconcile,
  seriesRow,
  seriesRows,
  sideOf,
  sign,
  team,
  transfer,
} from "./account_report_ground";

// ── export account report — the check behind docs/acceptances/financial_account/report.md § export (givens 26–27) ────
//
// An acceptance has no test file of its own (docs/acceptances/guide.md): one test.describe per given + when (named as
// the given, its case in parentheses VERBATIM), per role a test — selling:all = owner, admin, cs; warehouse:all = owner,
// admin, staff — and one test.step("then: …") per then, stored verbatim (acceptance_mark.py matches the literal text).
// A step that is no then is named `regression: …`. The report as it opens is account_wants_to_open_account_report.spec.ts;
// the family shares account_report_ground.ts. The first export check (as root, one day's restock) is
// the_supplier_exports.spec.ts › "Report exports: the account report's Periode and Rincian files".
//
// Business rules:
// - THE REPORT AS A FILE (a-report-export-is-the-whole-view-as-a-file, docs/technical/frontend/context_decision.md): the
//   file holds everything the report shows as the reader has it filtered — every period, every page — with the screen's
//   own columns, exact money (the file does not round), Jakarta days, .xlsx. Periode: every period at the grain on
//   screen, quiet ones included — the change types, Perubahan bersih, Saldo akhir. Rincian: one sheet per breakdown —
//   Per Akun · Per Penyedia · Per Jenis — every row of each. With an account picked every figure is that account's
//   (financial_account_report_export.go).
// - every member reads the report and can export it (report.md's intro); only a MONITORED team's reader has no Export.
//
// GROUND (beforeAll, as root, through the API from the test runner): per given and side a team of its own, the side's
// three roles in it; capital, a transfer and a count post at once (no listener), each still waited for on MetricData.
//   26 — BCA opened 100 days ago with Rp 2.000.000, ShopeePay with Rp 500.000 (both before the window). Capital in of
//        Rp 1.000.000 into BCA on the 10th of the month two back; last month BCA is quiet while ShopeePay takes a capital
//        in of Rp 300.000 on its 15th (the team moved, BCA did not); this month Rp 250.000 from BCA to ShopeePay on the 1st.
//        → BCA by month, newest first: this month Transfer −250.000, change −250.000, closing 2.750.000 · last month all
//          0, closing 3.000.000 · the month two back Modal +1.000.000, change +1.000.000, closing 3.000.000.
//   27 — BCA opened 40 days ago with Rp 2.000.000, ShopeePay with Rp 500.000 (before the default window, the last 1
//        month). In the window: capital in of Rp 400.000 into BCA 12 days ago, ShopeePay counted Rp 100.000 short 8 days
//        ago (an adjustment), and Rp 900.000 from BCA to ShopeePay 3 days ago.
//        → BCA 2.000.000 · −500.000 · 1.500.000 · ShopeePay 500.000 · +800.000 · 1.300.000 (moved most, so first)
//        → Total 2.500.000 · +300.000 · 2.800.000; by type: Saldo awal 2.500.000, Modal in +400.000, Penyesuaian out
//          −100.000, Saldo akhir 2.800.000 (the transfer nets to zero for the team, so it is no line).
//
// THE WHEN, as the person does it: on the Account Report (/financial-accounts/report) in the given's view, its Export
// button (`account-report-export`) — the file downloaded and opened.
//   26's window: "monthly" with a quiet period needs more than the default month, so the three CALENDAR months are picked
//   on the calendar (the 1st of the month two back through today), as group report by month (given 21) does.

// The report's days are Jakarta days, and so are its labels; the e2e PC's browser runs on UTC.
test.use({ timezoneId: "Asia/Jakarta" });

const G26 = {
  case: "periods view · monthly · BCA picked",
  then: "then: xlsx of every period at the grain on screen, quiet ones included, BCA only",
};
const G27 = {
  case: "breakdown view",
  then: "then: one sheet each: per account, per provider and per type",
};

const ROLES: readonly Role[] = [...SELLING, ...WAREHOUSE];
const SIDES: Side[] = ["S", "W"];

/** The first day of the month `n` months before today's (Jakarta), as yyyy-mm-01. */
function monthStart(n: number): string {
  const [y, m] = today().split("-").map(Number) as [number, number];

  return new Date(Date.UTC(y, m - 1 - n, 1)).toISOString().slice(0, 10);
}

// ── 26's figures ──
const BCA_OPEN_26 = 2_000_000;
const PAY_OPEN_26 = 500_000;
const CAPITAL_26 = 1_000_000; // into BCA, the month two back
const PAY_CAPITAL_26 = 300_000; // into ShopeePay, last month — BCA's quiet month
const TRANSFER_26 = 250_000; // BCA → ShopeePay, this month
const CAPITAL_ON_26 = `${monthStart(2).slice(0, 7)}-10`;
const PAY_CAPITAL_ON_26 = `${monthStart(1).slice(0, 7)}-15`;
const TRANSFER_ON_26 = monthStart(0); // the 1st — never after today

// ── 27's figures ──
const BCA_OPEN = 2_000_000;
const PAY_OPEN = 500_000;
const CAPITAL = 400_000; // 12 days ago, into BCA
const SHORT = 100_000; // 8 days ago, ShopeePay counted short
const TRANSFER = 900_000; // 3 days ago, BCA → ShopeePay
const AGO = { capital: 12, count: 8, transfer: 3 };
const BCA_NET = CAPITAL - TRANSFER; // −500.000
const PAY_NET = TRANSFER - SHORT; // +800.000
const OPEN = BCA_OPEN + PAY_OPEN; // 2.500.000
const NET = CAPITAL - SHORT; // +300.000 — the transfer nets to zero
const CLOSE = OPEN + NET; // 2.800.000

const ground = {
  26: {} as Record<Side, { team: string; bca: string; pay: string }>,
  27: {} as Record<Side, { team: string; bca: string; pay: string }>,
};

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(300_000);

  for (const side of SIDES) {
    // 26 — three months, BCA's middle one quiet.
    const t26 = await team("26", side);
    const bca26 = await account(t26, `26${side}`, "bca", BCA_OPEN_26, day(100));
    const pay26 = await account(t26, `26${side}`, "shopeepay", PAY_OPEN_26, day(100));
    await capital(t26, bca26, "IN", CAPITAL_26, CAPITAL_ON_26);
    await capital(t26, pay26, "IN", PAY_CAPITAL_26, PAY_CAPITAL_ON_26);
    await transfer(t26, bca26, pay26, TRANSFER_26, TRANSFER_ON_26);
    ground[26][side] = { team: t26, bca: bca26, pay: pay26 };

    // 27 — the last month: capital in, a count short, a transfer.
    const t27 = await team("27", side);
    const bca27 = await account(t27, `27${side}`, "bca", BCA_OPEN, day(40));
    const pay27 = await account(t27, `27${side}`, "shopeepay", PAY_OPEN, day(40));
    await capital(t27, bca27, "IN", CAPITAL, day(AGO.capital));
    await reconcile(t27, pay27, PAY_OPEN - SHORT, day(AGO.count));
    await transfer(t27, bca27, pay27, TRANSFER, day(AGO.transfer));
    ground[27][side] = { team: t27, bca: bca27, pay: pay27 };
  }

  // Every figure the report reads, landed before any role reads it.
  for (const side of SIDES) {
    const g = ground[26][side];
    const from = monthStart(2);
    await posted(`given 26 ${side} capital`, () => figure(g.team, g.bca, "capital", from), CAPITAL_26);
    await posted(`given 26 ${side} ShopeePay capital`, () => figure(g.team, g.pay, "capital", from), PAY_CAPITAL_26);
    await posted(`given 26 ${side} transfer`, () => figure(g.team, g.bca, "transfer", from), -TRANSFER_26);
    const h = ground[27][side];
    await posted(`given 27 ${side} capital`, () => figure(h.team, h.bca, "capital", day(20)), CAPITAL);
    await posted(`given 27 ${side} count`, () => figure(h.team, h.pay, "adjustment", day(20)), -SHORT);
    await posted(`given 27 ${side} transfer`, () => figure(h.team, h.pay, "transfer", day(20)), TRANSFER);
  }
});

/** THE WHEN — the Export button, the file it downloads, opened. */
async function exportFile(page: Page, name: RegExp) {
  const button = page.getByTestId("account-report-export");
  await expect(button).toBeEnabled();
  const downloading = page.waitForEvent("download");
  await button.click();
  const download = await downloading;
  const path = await download.path();
  await expect(page.getByText("Export ready — the file is downloading").first()).toBeVisible();

  return { filename: download.suggestedFilename(), bytes: readFileSync(path), sheets: readXlsx(path) };
}

/** The Periode sheet's heading row — the report's columns, as the file labels them in Indonesian. */
const PERIODE_HEADER = [
  "Periode",
  "Penarikan",
  "Modal",
  "Uang masuk",
  "Restok",
  "Biaya",
  "Iklan",
  "Pembayaran tim",
  "Transfer",
  "Penyesuaian",
  "Saldo awal",
  "Perubahan bersih",
  "Saldo akhir",
];

/** A Periode row: the period's label, the named types' figures (every other type 0), its change and its closing. */
function periodRow(label: string, types: Partial<Record<"Modal" | "Transfer", number>>, change: number, close: number) {
  const row = PERIODE_HEADER.slice(1, 11).map((h) => String(types[h as keyof typeof types] ?? 0));

  return [label, ...row, String(change), String(close)];
}

// ── 26 · the periods view as a file — every month, the quiet one too, BCA's alone ──────────────────────────────────

test.describe(`selling:all · warehouse:all wants to keep the report as a file (${G26.case})`, () => {
  for (const r of ROLES) {
    test(`${r.given} export account report`, async ({ page }) => {
      const g = ground[26][sideOf(r)];
      await sign(page, "26", r, g.team);
      await openReport(page, "26", r);

      // GIVEN — the periods view, three calendar months, by month, BCA picked.
      const months = [0, 1, 2].map(monthStart); // newest first, yyyy-mm-01
      await pickRange(page, months[2]!, today());
      await page.getByTestId("account-report-grain-month").click();
      await expect(page).toHaveURL(/[?&]grain=month(&|$)/);
      await pickAccount(page, g.bca);
      await expect(page.getByTestId("account-report-view-period")).toHaveAttribute("aria-selected", "true");
      await expect(seriesRows(page)).toHaveCount(3);

      // WHEN — Export.
      const file = await exportFile(page, /^laporan-akun-periode-.*\.xlsx$/);

      await test.step(G26.then, async () => {
        // An .xlsx: the file's own name, a zip (an Office Open XML workbook), its one sheet Periode.
        expect(file.filename).toMatch(/\.xlsx$/);
        expect(file.bytes.subarray(0, 2).toString("latin1"), "an .xlsx is a zip").toBe("PK");
        expect([...file.sheets.keys()]).toEqual(["Periode"]);
        const periods = file.sheets.get("Periode")!;
        expect.soft(periods[0]).toEqual(PERIODE_HEADER);

        // Every period at the grain on screen: the three months the table draws, in its order, labelled as it labels them.
        const onScreen = await seriesRows(page).evaluateAll((rows) =>
          rows.map((row) => (row.getAttribute("data-testid") ?? "").replace("account-report-series-row-", "")),
        );
        expect(onScreen).toEqual(months);
        expect(periods.slice(1).map((row) => row[0])).toEqual(months.map((m) => m.slice(0, 7)));

        // Quiet ones included, BCA only: last month BCA moved nothing (ShopeePay's capital is not in it), this month's
        // transfer is BCA's −250.000 (for the team it nets to zero), and every closing is BCA's — exact, unrounded.
        const [now, last, twoBack] = months as [string, string, string];
        expect.soft(periods[1]).toEqual(periodRow(now.slice(0, 7), { Transfer: -TRANSFER_26 }, -TRANSFER_26, BCA_OPEN_26 + CAPITAL_26 - TRANSFER_26));
        expect.soft(periods[2]).toEqual(periodRow(last.slice(0, 7), {}, 0, BCA_OPEN_26 + CAPITAL_26));
        expect.soft(periods[3]).toEqual(periodRow(twoBack.slice(0, 7), { Modal: CAPITAL_26 }, CAPITAL_26, BCA_OPEN_26 + CAPITAL_26));
        expect.soft(periods).toHaveLength(4);

        // The same closings the screen draws for BCA.
        await expect.soft(await cell(page, now, COLUMN.close)).toHaveText(balance(BCA_OPEN_26 + CAPITAL_26 - TRANSFER_26));
        await expect.soft(await cell(page, last, COLUMN.close)).toHaveText(balance(BCA_OPEN_26 + CAPITAL_26));
        await expect.soft(seriesRow(page, twoBack)).toBeVisible();
      });
    });
  }
});

// ── 27 · the breakdown view as a file — a sheet per breakdown ─────────────────────────────────────────────────────────

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

test.describe(`selling:all · warehouse:all wants to keep the report as a file (${G27.case})`, () => {
  for (const r of ROLES) {
    test(`${r.given} export account report`, async ({ page }) => {
      const g = ground[27][sideOf(r)];
      const tag = `27${sideOf(r)}`;
      await sign(page, "27", r, g.team);
      await openReport(page, "27", r);

      // GIVEN — the breakdown view, on the report's defaults (the last 1 month), its balance table drawn.
      await page.getByTestId("account-report-view-breakdown").click();
      await expect(page.getByTestId("account-report-breakdown")).toBeVisible();
      const table = page.getByTestId("breakdown-table-where");
      await expect(table).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId("breakdown-total-where")).toBeVisible();
      await expect(page.getByTestId("breakdown-close")).toBeVisible();

      // WHEN — Export.
      const file = await exportFile(page, /^laporan-akun-rincian-.*\.xlsx$/);

      await test.step(G27.then, async () => {
        expect(file.bytes.subarray(0, 2).toString("latin1"), "an .xlsx is a zip").toBe("PK");
        // One sheet each, in the breakdown's order: per account, per provider, per type.
        expect([...file.sheets.keys()]).toEqual(["Per Akun", "Per Penyedia", "Per Jenis"]);

        // PER AKUN — every account, the one that moved most first (ShopeePay +800.000, then BCA −500.000), a Total.
        expect.soft(file.sheets.get("Per Akun")).toEqual([
          ["Akun", "Penyedia", "Status", "Saldo awal", "Perubahan bersih", "Saldo akhir"],
          [accountName("shopeepay", tag), "ShopeePay", "", String(PAY_OPEN), String(PAY_NET), String(PAY_OPEN + PAY_NET)],
          [accountName("bca", tag), "BCA", "", String(BCA_OPEN), String(BCA_NET), String(BCA_OPEN + BCA_NET)],
          ["Total", "", "", String(OPEN), String(NET), String(CLOSE)],
        ]);
        // PER PENYEDIA — every provider, in the same order, a Total.
        expect.soft(file.sheets.get("Per Penyedia")).toEqual([
          ["Penyedia", "Saldo awal", "Perubahan bersih", "Saldo akhir"],
          ["ShopeePay", String(PAY_OPEN), String(PAY_NET), String(PAY_OPEN + PAY_NET)],
          ["BCA", String(BCA_OPEN), String(BCA_NET), String(BCA_OPEN + BCA_NET)],
          ["Total", String(OPEN), String(NET), String(CLOSE)],
        ]);
        // PER JENIS — the bridge: the opening, each type that moved (money in, then out), the closing.
        expect.soft(file.sheets.get("Per Jenis")).toEqual([
          ["Jenis", "Arah", "Jumlah"],
          ["Saldo awal", "", String(OPEN)],
          ["Modal", "Masuk", String(CAPITAL)],
          ["Penyesuaian", "Keluar", String(-SHORT)],
          ["Saldo akhir", "", String(CLOSE)],
        ]);

        // The screen's own breakdown, row for row: the accounts in the balance table's order, and as many type lines.
        const shown = await table
          .locator('tbody > tr[data-testid^="breakdown-row-accountId-"]')
          .evaluateAll((rows) => rows.map((row) => row.querySelector("td")?.textContent ?? ""));
        expect.soft(shown.map(norm)).toEqual([accountName("shopeepay", tag), accountName("bca", tag)]);
        await expect.soft(page.getByTestId("breakdown-bridge").locator('[data-testid^="breakdown-row-type-"]')).toHaveCount(2);
      });
    });
  }
});
