import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { today } from "../shared/metric_ground";
import { readXlsx } from "../shared/xlsx";
import {
  COLUMN,
  SELLING,
  account,
  balance,
  capital,
  cell,
  day,
  figure,
  openReport,
  pickAccount,
  pickRange,
  posted,
  seriesRow,
  seriesRows,
  sign,
  team,
  transfer,
} from "../shared/account_report_ground";

// selling:owner wants to keep the report as a file — the e2e test of docs/acceptances/financial_account/report.md,
// section *export*: test id 33, when *export account report* — the Account Report's Export button
// (`account-report-export`) in the periods view, the file downloaded and opened.
//
// One role (docs/acceptances/guide.md *e2e-tests-one-role*): the test runs as selling:owner only. Removed, and where
// each is proven now (FA = backend/services/financial_account_service/financial_account_v1/report_acceptance_test.go):
// - the other roles' tests of 33 — who may read and export: the report RPCs' policy, in Go (FA);
// - the breakdown view: 34 (unittest) — FA TestReportAcceptance_34_BreakdownExportSheets.
// The report as it opens is account_wants_to_open_account_report.spec.ts; the family shares account_report_ground.ts.
// The first export check (as root, one day's restock) is supplier_selling_wants_to_export_its_tabs.spec.ts ›
// "Report exports: the account report's Periode and Rincian files".
//
// Business rules:
// - THE REPORT AS A FILE (a-report-export-is-the-whole-view-as-a-file, docs/technical/frontend/context_decision.md): the
//   file holds everything the report shows as the reader has it filtered — every period, every page — with the screen's
//   own columns, exact money (the file does not round), Jakarta days, .xlsx. Periode: every period at the grain on
//   screen, quiet ones included — the change types, Perubahan bersih, Saldo akhir. With an account picked every figure
//   is that account's (financial_account_report_export.go).
//
// Seed names → this spec's data (the data keeps its own names): Selling 1 = a team of its own, its owner only ·
// Account 1 = "BCA 26S <SUFFIX>" (bank BCA) · Account 3 = "ShopeePay 26S <SUFFIX>" (wallet ShopeePay).
//
// GROUND (beforeAll, as root, through the API from the test runner); capital and a transfer post at once (no listener),
// each still waited for on MetricData. Account 1 opened 100 days ago with Rp 2.000.000, Account 3 with Rp 500.000 (both
// before the window). Capital in of Rp 1.000.000 into Account 1 on the 10th of the month two back; last month Account 1
// is quiet while Account 3 takes a capital in of Rp 300.000 on its 15th (the team moved, Account 1 did not); this month
// Rp 250.000 from Account 1 to Account 3 on the 1st.
//   → Account 1 by month, newest first: this month Transfer −250.000, change −250.000, closing 2.750.000 · last month
//     all 0, closing 3.000.000 · the month two back Modal +1.000.000, change +1.000.000, closing 3.000.000.
// "monthly" with a quiet period needs more than the default month, so the three CALENDAR months are picked on the
// calendar (the 1st of the month two back through today), as group report by month (test 25) does.

// The report's days are Jakarta days, and so are its labels; the e2e PC's browser runs on UTC.
test.use({ timezoneId: "Asia/Jakarta" });

// The case's text, verbatim from report.md with the tags removed — the marking script finds the test by it.
const G33 = {
  case: "periods view · monthly · filter account: Account 1",
  then: "then: xlsx of every period at the grain on screen, quiet ones included, Account 1 only",
};

const OWNER = SELLING[0]; // selling:owner — the one role this test runs as
const TAG = "26"; // the team's tag (the data keeps it; the family's tags are unique per SUFFIX)

/** The first day of the month `n` months before today's (Jakarta), as yyyy-mm-01. */
function monthStart(n: number): string {
  const [y, m] = today().split("-").map(Number) as [number, number];

  return new Date(Date.UTC(y, m - 1 - n, 1)).toISOString().slice(0, 10);
}

// ── 33's figures ──
const BCA_OPEN_26 = 2_000_000;
const PAY_OPEN_26 = 500_000;
const CAPITAL_26 = 1_000_000; // into BCA, the month two back
const PAY_CAPITAL_26 = 300_000; // into ShopeePay, last month — BCA's quiet month
const TRANSFER_26 = 250_000; // BCA → ShopeePay, this month
const CAPITAL_ON_26 = `${monthStart(2).slice(0, 7)}-10`;
const PAY_CAPITAL_ON_26 = `${monthStart(1).slice(0, 7)}-15`;
const TRANSFER_ON_26 = monthStart(0); // the 1st — never after today

const ground = { team: "", bca: "", pay: "" };

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(300_000);

  // 33 — three months, Account 1's middle one quiet.
  const t26 = await team(TAG, "S", [OWNER]);
  const bca26 = await account(t26, `${TAG}S`, "bca", BCA_OPEN_26, day(100));
  const pay26 = await account(t26, `${TAG}S`, "shopeepay", PAY_OPEN_26, day(100));
  await capital(t26, bca26, "IN", CAPITAL_26, CAPITAL_ON_26);
  await capital(t26, pay26, "IN", PAY_CAPITAL_26, PAY_CAPITAL_ON_26);
  await transfer(t26, bca26, pay26, TRANSFER_26, TRANSFER_ON_26);
  ground.team = t26;
  ground.bca = bca26;
  ground.pay = pay26;

  // Every figure the report reads, landed before the owner reads it.
  const g = ground;
  const from = monthStart(2);
  await posted("test 33 capital", () => figure(g.team, g.bca, "capital", from), CAPITAL_26);
  await posted("test 33 ShopeePay capital", () => figure(g.team, g.pay, "capital", from), PAY_CAPITAL_26);
  await posted("test 33 transfer", () => figure(g.team, g.bca, "transfer", from), -TRANSFER_26);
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

// ── 33 · the periods view as a file — every month, the quiet one too, Account 1's alone ────────────────────────────

test.describe(`selling:owner wants to keep the report as a file (${G33.case})`, () => {
  test(`selling:owner export account report (${G33.case})`, async ({ page }) => {
    const g = ground;
    await sign(page, TAG, OWNER, g.team);
    await openReport(page, TAG, OWNER);

    // GIVEN — the periods view, three calendar months, by month, Account 1 picked.
    const months = [0, 1, 2].map(monthStart); // newest first, yyyy-mm-01
    await pickRange(page, months[2]!, today());
    await page.getByTestId("account-report-grain-month").click();
    await expect(page).toHaveURL(/[?&]grain=month(&|$)/);
    await pickAccount(page, g.bca);
    await expect(page.getByTestId("account-report-view-period")).toHaveAttribute("aria-selected", "true");
    await expect(seriesRows(page)).toHaveCount(3);

    // WHEN — Export.
    const file = await exportFile(page, /^laporan-akun-periode-.*\.xlsx$/);

    await test.step(G33.then, async () => {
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
});
