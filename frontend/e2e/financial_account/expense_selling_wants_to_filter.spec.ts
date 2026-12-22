import { expect, test } from "@playwright/test";
import type { Page, Request } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";
import { listLanded } from "../shared/pickers";
import { expenseCard, expenseCardValue, inExpenseDetails, pickExpenseKind } from "../shared/expense_strip";
import { readXlsx } from "../shared/xlsx";

// BIAYA IN THE LIST SHAPE — #460, docs/technical/frontend/financial_accounts_decision.md
// #the-expenses-list-takes-the-list-shape (owner "A", 2026-12-15, the accept in revamp_dev's accepts/460/README.md):
// - the READ-ONLY card strip — Total · Biaya · Uang masuk · Modal, then one card per group; a card is not a control
//   (the accept's picture 12), a group's types behind its Rincian › (a-breakdown-opens-from-rincian);
// - the filter bar in the address: the search over the note, the period (the order list's DateRangePicker, opening on
//   this month — an old `?month=` link opens that month), Jenis, Dibayar dari (archived accounts too, marked — README
//   row 11), Toko, Reset; each sent to ExpenseList as its own field;
// - the cards count the period and every filter BUT Jenis (README row 5) — Jenis narrows the rows only;
// - the note search finds an expense TOGETHER with its corrections (README row 13), so a figure never counts half of one;
// - Ekspor in the header: every row the filters select, EVERY page read by the browser, the amount signed as the totals
//   count it, a correction its own row naming the expense (README row 17);
// - a phone: the strip SHUT behind 📊 on every visit, its figures not even asked for until opened
//   (the-statistics-are-shut-and-read-when-opened).
//
// GROUND (the first test, as root through the API): a selling team of this spec's OWN (root its owner — the cards are
// the team's whole period, so no other spec may write to it), a Shopee shop, account A (opened at Rp 10.000.000) and
// account B (opened at Rp 200.000, emptied by the Internet expense, then ARCHIVED). This month:
//   Operasional › Listrik 300.000 (A) — corrected by −50.000, the correction's note sharing NO word with the expense's
//   Operasional › Internet 200.000 (B) · Iklan › Marketplace 100.000 (A, the shop) · Gaji › Gaji pokok 400.000 (A)
//   → Total 950.000 · Iklan 100.000 · Gaji 400.000 · Operasional 450.000 · Lainnya 0.
// Last month: Operasional › Listrik 999.000 (A). Two months back (the export's month): 51 × Dapur 1.000, one Lainnya ›
// Uang masuk lain 7.000 and a −500 correction of the first Dapur — 53 rows, past one export page of 50.
//
// The UI is English. Seeds: team code `EXF<SUFFIX>`, shop `EXFS<SUFFIX>`, notes `E2E Biaya … <SUFFIX>`.

const SUFFIX = Date.now().toString().slice(-6);
const TEAM_NAME = `E2E Biaya Filter ${SUFFIX}`;
const NOTE = {
  listrik: `E2E Biaya listrik ${SUFFIX}`,
  fix: `E2E tagihan benar ${SUFFIX}`,
  internet: `E2E Biaya internet ${SUFFIX}`,
  iklan: `E2E Biaya iklan ${SUFFIX}`,
  gaji: `E2E Biaya gaji ${SUFFIX}`,
  lastMonth: `E2E Biaya bulan lalu ${SUFFIX}`,
  kitchen: `E2E Biaya dapur ${SUFFIX}`,
  moneyIn: `E2E Biaya uang masuk ${SUFFIX}`,
  kitchenFix: `E2E Biaya dapur koreksi ${SUFFIX}`,
};
const KITCHEN_ROWS = 51;

const CREATE = "expense.v1.ExpenseService/ExpenseCreate";
const LIST = "ExpenseService/ExpenseList";

// Set by the first test, read by every test after it (the file is serial).
const g = {
  team: "",
  shop: "",
  accountA: "",
  accountB: "",
  listrik: "",
  fix: "",
  internet: "",
  iklan: "",
  gaji: "",
  lastMonth: "",
  firstKitchen: "",
  kitchenFix: "",
  moneyIn: "",
};

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
/** Day `day` of the Jakarta month `back` months before this one (`back` 0 = this month). */
function monthDay(back: number, day: number): string {
  const [y, m] = today().split("-").map(Number) as [number, number];

  return new Date(Date.UTC(y, m - 1 - back, day)).toISOString().slice(0, 10);
}
const monthStart = (back: number) => monthDay(back, 1);
/** The last day of the Jakarta month `back` months before this one. */
const monthEnd = (back: number) => monthDay(back - 1, 0);
const monthOf = (iso: string) => iso.slice(0, 7);
/** The period trigger's English label for `from`–`to` ("Dec 1, 2026 – Dec 31, 2026"). */
function rangeLabel(from: string, to: string): string {
  const day = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
    return new Date(y, m - 1, d).toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" });
  };

  return `${day(from)} – ${day(to)}`;
}

async function login(page: Page) {
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
  // The active team is per tab (TeamContext's sessionStorage): the next page load opens in the spec's own team.
  if (g.team !== "") {
    await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), g.team);
  }
}

// rpc calls the API with the page's own token — root's.
async function rpc<T = Record<string, unknown>>(page: Page, method: string, body: unknown): Promise<T> {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ?? window.localStorage.getItem("warehouse_revamp.token");
      const res = await fetch(`${apiUrl}/warehouse.${m}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(b),
      });
      if (!res.ok) throw new Error(`${m}: ${res.status} ${await res.text()}`);

      return res.json();
    },
    [method, body, API_URL] as const,
  ) as Promise<T>;
}

async function expense(page: Page, body: Record<string, unknown>): Promise<string> {
  const res = await rpc<{ expense: { id: string } }>(page, CREATE, { teamId: g.team, ...body });

  return res.expense.id;
}

async function adjust(page: Page, expenseId: string, amount: number, note: string): Promise<string> {
  const res = await rpc<{ adjustment: { id: string } }>(page, "expense.v1.ExpenseService/ExpenseAdjust", {
    teamId: g.team,
    expenseId,
    amount,
    note,
  });

  return res.adjustment.id;
}

/** The ids of the rows on screen, sorted. */
async function rowIds(page: Page): Promise<string[]> {
  const ids = await page
    .getByTestId("expenses-table")
    .locator('[data-testid^="expense-row-"]')
    .evaluateAll((rows) => rows.map((r) => (r.getAttribute("data-testid") ?? "").replace("expense-row-", "")));

  return ids.sort();
}
const sorted = (...ids: string[]) => [...ids].sort();

/** Wait until the list shows exactly these rows. */
async function rowsAre(page: Page, ...ids: string[]) {
  await expect.poll(() => rowIds(page), { timeout: 20_000 }).toEqual(sorted(...ids));
}

/** An ExpenseList request whose body passes `match` — set up BEFORE the action that sends it. */
function listRequest(page: Page, match: (body: Record<string, any>) => boolean): Promise<Request> {
  return page.waitForRequest((req) => req.url().endsWith(LIST) && match(req.postDataJSON() ?? {}));
}

const THIS_MONTH_ROWS = () => [g.listrik, g.fix, g.internet, g.iklan, g.gaji];

test.describe.configure({ mode: "serial" });

test("setup: a selling team of its own — two accounts (B archived once empty), a shop, and this, last and two months back's expenses", async ({ page }) => {
  test.setTimeout(180_000);
  await login(page);

  g.team = (
    await rpc<{ team: { id: string } }>(page, "team.v1.TeamService/TeamCreate", {
      type: "TEAM_TYPE_SELLING",
      name: TEAM_NAME,
      teamCode: `EXF${SUFFIX}`,
      ownerUserId: ROOT_USER_ID,
    })
  ).team.id;
  g.shop = (
    await rpc<{ shop: { id: string } }>(page, "selling.v1.ShopService/ShopCreate", {
      teamId: g.team,
      name: `E2E Biaya Shop ${SUFFIX}`,
      shopCode: `EXFS${SUFFIX}`,
      marketplace: "MARKETPLACE_SHOPEE",
    })
  ).shop.id;
  const account = async (letter: string, openingBalance: number) =>
    (
      await rpc<{ account: { id: string } }>(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: g.team,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E Biaya ${letter} ${SUFFIX}`,
        holderName: "PT E2E",
        accountNumber: `46${SUFFIX}${letter === "A" ? 1 : 2}`,
        openingBalance,
        // Opened before every seeded day.
        openingOn: monthStart(3),
      })
    ).account.id;
  g.accountA = await account("A", 10_000_000);
  g.accountB = await account("B", 200_000);

  const on = today();
  g.listrik = await expense(page, { kind: "EXPENSE_KIND_OPERATIONAL", type: "EXPENSE_TYPE_ELECTRICITY", amount: 300_000, occurredAt: on, note: NOTE.listrik, financeAccountId: g.accountA });
  g.fix = await adjust(page, g.listrik, -50_000, NOTE.fix);
  g.internet = await expense(page, { kind: "EXPENSE_KIND_OPERATIONAL", type: "EXPENSE_TYPE_INTERNET", amount: 200_000, occurredAt: on, note: NOTE.internet, financeAccountId: g.accountB });
  g.iklan = await expense(page, { kind: "EXPENSE_KIND_ADS", type: "EXPENSE_TYPE_ADS_MARKETPLACE", amount: 100_000, occurredAt: on, note: NOTE.iklan, financeAccountId: g.accountA, shopId: g.shop });
  g.gaji = await expense(page, { kind: "EXPENSE_KIND_PAYROLL", type: "EXPENSE_TYPE_BASIC_SALARY", amount: 400_000, occurredAt: on, note: NOTE.gaji, financeAccountId: g.accountA });
  g.lastMonth = await expense(page, { kind: "EXPENSE_KIND_OPERATIONAL", type: "EXPENSE_TYPE_ELECTRICITY", amount: 999_000, occurredAt: monthEnd(1), note: NOTE.lastMonth, financeAccountId: g.accountA });

  // Two months back — the export's month: one page of 50 is not all of it.
  const back2 = monthDay(2, 10);
  for (let i = 0; i < KITCHEN_ROWS; i++) {
    const id = await expense(page, { kind: "EXPENSE_KIND_OPERATIONAL", type: "EXPENSE_TYPE_KITCHEN", amount: 1_000, occurredAt: back2, note: `${NOTE.kitchen} ${i + 1}`, financeAccountId: g.accountA });
    if (i === 0) g.firstKitchen = id;
  }
  g.moneyIn = await expense(page, { kind: "EXPENSE_KIND_OTHER", type: "EXPENSE_TYPE_OTHER_IN", amount: 7_000, occurredAt: back2, note: NOTE.moneyIn, financeAccountId: g.accountA });
  g.kitchenFix = await adjust(page, g.firstKitchen, -500, NOTE.kitchenFix);

  // B is ARCHIVED once the Internet expense has emptied it (an-account-is-archived-only-at-zero): the post travels by
  // event to financial_account's listener, so the archive is retried until it lands.
  await expect(async () => {
    await rpc(page, "financial_account.v1.FinancialAccountService/FinancialAccountArchive", { teamId: g.team, accountId: g.accountB });
  }).toPass({ timeout: 60_000 });
});

test("the strip reads the month's figures, each group card its own — and a card is not a control", async ({ page }) => {
  await login(page);
  await page.goto("/expenses");
  await expect(page.getByTestId("team-switcher")).toContainText(TEAM_NAME);

  await test.step("regression: the page opens on this month — the period's label, this month's rows only", async () => {
    await expect(page.getByTestId("expenses-filter-period")).toHaveText(rangeLabel(monthStart(0), monthEnd(0)));
    await rowsAre(page, ...THIS_MONTH_ROWS());
  });

  await test.step("regression: Total · Biaya · Uang masuk, then Iklan · Gaji · Operasional · Lainnya — each the month's figure, corrections netted", async () => {
    await expect(expenseCardValue(page, "total")).toHaveText("Rp 950.000");
    await expect(expenseCardValue(page, "spending")).toHaveText("Rp 950.000");
    await expect(expenseCardValue(page, "money-in")).toHaveText("Rp 0");
    await expect(expenseCardValue(page, "ads")).toHaveText("Rp 100.000");
    await expect(expenseCardValue(page, "payroll")).toHaveText("Rp 400.000");
    await expect(expenseCardValue(page, "operational")).toHaveText("Rp 450.000");
    await expect(expenseCardValue(page, "other")).toHaveText("Rp 0");
    // A stock-loss card only with rows — a selling team has none.
    await expect(expenseCard(page, "stock-loss")).toHaveCount(0);
  });

  await test.step("regression: Operasional's Rincian › lists each type's figure and the group's — Listrik net of its correction", async () => {
    await inExpenseDetails(page, "operational", async (dialog) => {
      await expect(dialog.getByTestId("expenses-total-type-electricity")).toContainText("Rp 250.000");
      await expect(dialog.getByTestId("expenses-total-type-internet")).toContainText("Rp 200.000");
      await expect(dialog.getByTestId("expenses-breakdown-total")).toHaveText("Rp 450.000");
    });
    // A group with nothing in it has no Rincian at all.
    await expect(page.getByTestId("expenses-card-other-detail")).toHaveCount(0);
  });

  await test.step("regression: a click on a group card narrows nothing — no `kind` in the address, every row still listed", async () => {
    const before = page.url();
    await expenseCardValue(page, "payroll").click();
    await expenseCardValue(page, "ads").click();
    // A card has no handler (the accept's picture 12): no dialog, the same address, the same rows, Jenis untouched.
    await expect(page.getByTestId("expenses-breakdown")).toHaveCount(0);
    expect(page.url()).toBe(before);
    expect(new URL(page.url()).searchParams.get("kind")).toBeNull();
    await rowsAre(page, ...THIS_MONTH_ROWS());
    await expect(page.getByTestId("expenses-filter-kind")).not.toContainText("Payroll");
  });
});

test("Jenis narrows the rows, never the cards — sent as its own field, kept in the address through a reload", async ({ page }) => {
  await login(page);
  await page.goto("/expenses");
  await rowsAre(page, ...THIS_MONTH_ROWS());

  await test.step("regression: one type picked — only its rows; the cards keep the month's figures", async () => {
    const sent = listRequest(page, (b) => b.filter?.type === "EXPENSE_TYPE_INTERNET" && b.filter?.kind === "EXPENSE_KIND_OPERATIONAL");
    await pickExpenseKind(page, "type-internet");
    await sent;
    await rowsAre(page, g.internet);
    const at = new URL(page.url()).searchParams;
    expect([at.get("kind"), at.get("type")]).toEqual(["3", expect.any(String)]);
    // README row 5: Jenis is the cards' one exception.
    await expect(expenseCardValue(page, "total")).toHaveText("Rp 950.000");
    await expect(expenseCardValue(page, "payroll")).toHaveText("Rp 400.000");
    await expect(expenseCardValue(page, "operational")).toHaveText("Rp 450.000");
  });

  await test.step("regression: a reload opens the same filter and the same rows", async () => {
    await page.reload();
    await expect(page.getByTestId("expenses-filter-kind")).toContainText("Internet");
    await rowsAre(page, g.internet);
  });

  await test.step("regression: a whole group picked — the group's rows, the expense with its correction", async () => {
    await pickExpenseKind(page, 3);
    await rowsAre(page, g.listrik, g.fix, g.internet);
    expect(new URL(page.url()).searchParams.get("type")).toBeNull();
  });

  await test.step("regression: Jenis's × lets it go — every row back", async () => {
    await page.getByTestId("expenses-filter-kind-clear").click();
    await rowsAre(page, ...THIS_MONTH_ROWS());
    expect(new URL(page.url()).searchParams.get("kind")).toBeNull();
  });
});

test("Dibayar dari offers the archived account, marked Archived, and narrows the rows and the cards to what it paid", async ({ page }) => {
  await login(page);
  await page.goto("/expenses");
  await rowsAre(page, ...THIS_MONTH_ROWS());

  await test.step("regression: both accounts offered — only B carries the archived mark", async () => {
    await page.getByTestId("expenses-filter-account").click();
    await expect(page.getByTestId(`expenses-filter-account-option-${g.accountA}`)).toBeVisible();
    await expect(page.getByTestId(`expenses-filter-account-option-${g.accountB}`)).toBeVisible();
    await expect(page.getByTestId(`expenses-filter-account-archived-${g.accountB}`)).toBeVisible();
    await expect(page.getByTestId(`expenses-filter-account-archived-${g.accountA}`)).toHaveCount(0);
  });

  await test.step("regression: B picked — its one expense; the cards move with it (only Operasional's Internet left)", async () => {
    const sent = listRequest(page, (b) => String(b.filter?.financeAccountId ?? "") === g.accountB);
    await page.getByTestId(`expenses-filter-account-option-${g.accountB}`).click();
    await sent;
    await rowsAre(page, g.internet);
    expect(new URL(page.url()).searchParams.get("account")).toBe(g.accountB);
    await expect(expenseCardValue(page, "total")).toHaveText("Rp 200.000");
    await expect(expenseCardValue(page, "operational")).toHaveText("Rp 200.000");
    await expect(expenseCardValue(page, "payroll")).toHaveText("Rp 0");
    await expect(expenseCardValue(page, "ads")).toHaveText("Rp 0");
  });

  await test.step("regression: A picked — the rest, the Listrik correction with its expense (it carries the expense's account)", async () => {
    await page.getByTestId("expenses-filter-account").click();
    await page.getByTestId(`expenses-filter-account-option-${g.accountA}`).click();
    await rowsAre(page, g.listrik, g.fix, g.iklan, g.gaji);
    await expect(expenseCardValue(page, "total")).toHaveText("Rp 750.000");
  });

  await test.step("regression: the account's × lets it go", async () => {
    await page.getByTestId("expenses-filter-account-clear").click();
    await rowsAre(page, ...THIS_MONTH_ROWS());
    expect(new URL(page.url()).searchParams.get("account")).toBeNull();
  });
});

test("the note search finds an expense together with its correction — by either note, any case — and moves the cards", async ({ page }) => {
  await login(page);
  await page.goto("/expenses");
  await rowsAre(page, ...THIS_MONTH_ROWS());
  const search = page.getByTestId("expenses-filter-search");

  await test.step("regression: the expense's own word, in capitals — the expense and its correction; the cards count both", async () => {
    const word = `LISTRIK ${SUFFIX}`;
    const sent = listRequest(page, (b) => b.filter?.search === word);
    await search.fill(word);
    await sent;
    await rowsAre(page, g.listrik, g.fix);
    expect(new URL(page.url()).searchParams.get("q")).toBe(word);
    await expect(expenseCardValue(page, "total")).toHaveText("Rp 250.000");
    await expect(expenseCardValue(page, "operational")).toHaveText("Rp 250.000");
  });

  await test.step("regression: the correction's own words — the same two rows (README row 13: a figure never counts half an expense)", async () => {
    await search.fill(`tagihan benar ${SUFFIX}`);
    await rowsAre(page, g.listrik, g.fix);
    await expect(expenseCardValue(page, "total")).toHaveText("Rp 250.000");
  });

  await test.step("regression: words nothing holds — the filtered empty line, every card Rp 0", async () => {
    await search.fill(`tidak ada ${SUFFIX}`);
    await expect(page.getByTestId("expenses-empty")).toHaveText("No expense matches these filters.");
    await rowsAre(page);
    await expect(expenseCardValue(page, "total")).toHaveText("Rp 0");
  });
});

test("Toko narrows to the shop's Iklan; Reset puts every filter back to this month", async ({ page }) => {
  await login(page);
  await page.goto("/expenses");
  await rowsAre(page, ...THIS_MONTH_ROWS());
  const reset = page.getByTestId("expenses-filter-bar-clear");

  await test.step("regression: nothing narrows yet — Reset is there, and off", async () => {
    await expect(reset).toBeVisible();
    await expect(reset).toBeDisabled();
  });

  await test.step("regression: the shop picked — its Iklan alone, sent as its own field; the cards follow", async () => {
    const options = page.locator('[data-testid^="shop-select-option-"]');
    await listLanded(options);
    const sent = listRequest(page, (b) => String(b.filter?.shopId ?? "") === g.shop);
    await page.getByTestId("expenses-filter-shop").click();
    await page.getByTestId(`shop-select-option-${g.shop}`).click();
    await sent;
    await rowsAre(page, g.iklan);
    expect(new URL(page.url()).searchParams.get("shop")).toBe(g.shop);
    await expect(expenseCardValue(page, "total")).toHaveText("Rp 100.000");
    await expect(expenseCardValue(page, "ads")).toHaveText("Rp 100.000");
  });

  await test.step("regression: Reset — the shop, a search and last month all let go at once: this month, every row", async () => {
    await page.goto(`/expenses?month=${monthOf(monthEnd(1))}&shop=${g.shop}&q=${encodeURIComponent(NOTE.iklan)}`);
    await rowsAre(page);
    await expect(reset).toBeEnabled();
    await reset.click();
    await rowsAre(page, ...THIS_MONTH_ROWS());
    const at = new URL(page.url()).searchParams;
    expect([at.get("shop"), at.get("q"), at.get("month")]).toEqual([null, null, null]);
    await expect(page.getByTestId("expenses-filter-period")).toHaveText(rangeLabel(monthStart(0), monthEnd(0)));
    await expect(expenseCardValue(page, "total")).toHaveText("Rp 950.000");
    await expect(reset).toBeDisabled();
  });
});

test("an old ?month= link opens that month; picking a period writes ?range= and drops the month", async ({ page }) => {
  await login(page);
  const last = monthOf(monthEnd(1));

  await test.step("regression: Laporan Keuangan's link — last month opens, its rows and its figures alone", async () => {
    await page.goto(`/expenses?month=${last}`);
    await expect(page.getByTestId("expenses-filter-period")).toHaveText(rangeLabel(monthStart(1), monthEnd(1)));
    await rowsAre(page, g.lastMonth);
    await expect(expenseCardValue(page, "total")).toHaveText("Rp 999.000");
  });

  await test.step("regression: a period picked on the calendar — `range` in the address, `month` gone", async () => {
    const from = monthEnd(1);
    const to = today();
    await page.getByTestId("expenses-filter-period").click();
    for (const day of [from, to]) {
      const cell = page.getByTestId(`expenses-filter-period-day-${day}`);
      for (const [step, times] of [
        ["prev", 2],
        ["next", 4],
      ] as const) {
        for (let i = 0; i < times && (await cell.count()) === 0; i++) {
          await page.getByTestId(`expenses-filter-period-${step}`).click();
        }
      }
      await cell.click();
    }
    await page.getByTestId("expenses-filter-period-apply").click();
    await rowsAre(page, g.lastMonth, ...THIS_MONTH_ROWS());
    const at = new URL(page.url()).searchParams;
    expect([at.get("month"), at.get("range")]).toEqual([null, `${from}..${to}`]);
    await expect(expenseCardValue(page, "total")).toHaveText("Rp 1.949.000");
  });
});

test("Ekspor writes every row the filters select — every page of them, amounts signed as the totals count them", async ({ page }) => {
  test.setTimeout(120_000);
  await login(page);
  const month = monthOf(monthDay(2, 10));
  await page.goto(`/expenses?month=${month}`);
  // 53 rows: the list shows its first page of 20, the export reads them all.
  await expect(page.getByTestId("expenses-table").locator('[data-testid^="expense-row-"]')).toHaveCount(20);
  await expect(expenseCardValue(page, "total")).toHaveText("Rp 43.500");

  const pages: number[] = [];
  page.on("request", (req) => {
    if (!req.url().endsWith(LIST)) return;
    const body = req.postDataJSON() ?? {};
    if (body.skipTotals === true && body.page?.limit === 50) pages.push(Number(body.page.page));
  });
  const downloading = page.waitForEvent("download");
  await page.getByTestId("expenses-export").click();
  const download = await downloading;
  const sheets = readXlsx(await download.path());

  await test.step("regression: the file — named for the period, every one of the 53 rows, read in two pages of 50", async () => {
    expect(download.suggestedFilename()).toBe(`biaya-${monthStart(2)}-${monthEnd(2)}.xlsx`);
    expect(pages.sort()).toEqual([1, 2]);
    const rows = sheets.get("Expenses") ?? [];
    expect(rows[0]).toEqual(["ID", "Date", "Group", "Type", "Shop", "Paid from", "Note", "Recorded by", "Amount", "Corrects #"]);
    expect(rows.length - 1).toBe(KITCHEN_ROWS + 2);
  });

  await test.step("regression: each row's words, an amount a number signed as the totals count it — money in minus, a correction its own sign naming the expense", async () => {
    const rows = sheets.get("Expenses") ?? [];
    const byId = new Map(rows.slice(1).map((r) => [r[0], r]));
    const kitchen = byId.get(g.firstKitchen) ?? [];
    expect([kitchen[2], kitchen[3], kitchen[5], kitchen[6], kitchen[8]]).toEqual(["Operational", "Kitchen · team meals", `E2E Biaya A ${SUFFIX}`, `${NOTE.kitchen} 1`, "1000"]);
    const moneyIn = byId.get(g.moneyIn) ?? [];
    expect([moneyIn[2], moneyIn[6], moneyIn[8]]).toEqual(["Other", NOTE.moneyIn, "-7000"]);
    const fix = byId.get(g.kitchenFix) ?? [];
    expect([fix[6], fix[8], fix[9]]).toEqual([NOTE.kitchenFix, "-500", g.firstKitchen]);
    // The column sums to the Total card: 51 × 1.000 − 7.000 − 500.
    const sum = rows.slice(1).reduce((s, r) => s + Number(r[8]), 0);
    expect(sum).toBe(43_500);
  });
  await expect(page.getByText("53 rows downloaded as Excel").first()).toBeVisible();
});

test("on a phone the strip is shut behind 📊 on every visit — its figures not asked for until it is opened", async ({ page }) => {
  // Signed in on the desktop shell (the sign-in helper reads its user menu), then the phone's width: the next load
  // mounts the phone shell.
  await login(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const asked: Record<string, any>[] = [];
  page.on("request", (req) => {
    if (req.url().endsWith(LIST)) asked.push(req.postDataJSON() ?? {});
  });
  await page.goto("/expenses");
  await rowsAre(page, ...THIS_MONTH_ROWS());

  await test.step("regression: shut — no strip drawn, every list read asked WITHOUT its totals", async () => {
    await expect(page.getByTestId("expenses-stats-toggle")).toBeVisible();
    await expect(page.getByTestId("expenses-strip")).toHaveCount(0);
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((b) => b.skipTotals === true)).toBe(true);
  });

  await test.step("regression: 📊 opened — the same read asks for its totals, the strip shows the month's figures", async () => {
    const sent = listRequest(page, (b) => b.skipTotals !== true);
    await page.getByTestId("expenses-stats-toggle").click();
    await sent;
    await expect(page.getByTestId("expenses-stats-panel")).toBeVisible();
    await expect(expenseCardValue(page, "total")).toHaveText("Rp 950.000");
    await expect(expenseCardValue(page, "operational")).toHaveText("Rp 450.000");
  });

  await test.step("regression: a new visit opens shut again", async () => {
    await page.reload();
    await rowsAre(page, ...THIS_MONTH_ROWS());
    await expect(page.getByTestId("expenses-strip")).toHaveCount(0);
  });
});
