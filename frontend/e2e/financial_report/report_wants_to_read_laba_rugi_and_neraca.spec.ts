import { expect, test } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, login, root } from "../shared/metric_ground";

// LAPORAN KEUANGAN'S SERVER READ, END TO END (#450 — financial_report_service, the backend only: no screen draws it until
// #451). docs/business/financial_report/context_decision.md:
//   · the-financial-report-is-laba-rugi-and-neraca — a team's LABA RUGI and NERACA for a month or a year, beside the
//     period before; every line read LIVE from the service that owns it (no central book, no copy); *who reads it* =
//     the Biaya audience (selling owner/admin, warehouse owner/admin, the root team's Root/Administrator — never CS,
//     never warehouse staff);
//   · a-neraca-that-does-not-balance-shows-its-selisih — the Selisih is always sent, 0 when the sides meet;
//   · the-financial-report-prototype-is-accepted — the rows, their order and the one totals rule (Jumlah …, Laba Kotor,
//     Laba Bersih, Jumlah Kewajiban dan Ekuitas), *belum ada sumber* rows sent as `noSource` and counted 0.
// The line → source map is docs/services/financial_report_service/rpc.md#the-source-map.
//
// API calls per role (the hand-off's thens), against the REAL server: every figure here was written by a real RPC of
// the owning service and, where the app moves it by an event (the restock's and the expense's account rows, the sale's
// settlement rows and their fold, the order's warehouse fee in liability), carried through the e2e's Pub/Sub — the
// path the Go acceptance test (backend/cmd/app_development/financial_report_acceptance_test.go) hands over by calling
// the listeners itself. So a statement is POLLED until it stands.
//
// THE STORY — a selling team S and its warehouse W, both the spec's own (root's own team never written to):
//   last month  S opens Account 1 with Rp 1.000.000 (the 5th) and records Uang masuk lain Rp 10.000 (the 10th)
//   this month  S restocks 10 units at Rp 20.000 into W (paid from Account 1, accepted onto W's rack) · W charges 10%
//               · S places one order of 1 unit, the buyer paid Rp 50.000 (goods Rp 20.000, fee Rp 2.000) · S records
//               Listrik Rp 30.000
// so S's month is Penjualan 50.000 − HPP 20.000 − (Biaya gudang 2.000 + Operasional 30.000) = Laba Bersih −2.000, its
// Neraca Kas 780.000 + Belum cair 50.000 + stock 9 × 20.000 = Aset 1.010.000 against Utang 2.000 + Modal 1.000.000 +
// last month's 10.000 + this month's −2.000 — Selisih 0; W earns the 2.000 (Jasa gudang) and is owed it (Piutang).
//
// Its own teams and people (codes FR?<SUFFIX>, usernames e2efr…).

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-finrep-pass-1";
const SVC = "financial_report.v1.FinancialReportService";
const INCOME = `${SVC}/FinancialReportIncomeStatement`;
const BALANCE = `${SVC}/FinancialReportBalanceSheet`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

interface Person {
  id: string;
  username: string;
  token: string;
}

// ── the calendar, in Jakarta days (the report's days) ───────────────────────────────────────────────────────────────

const TODAY = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }); // YYYY-MM-DD
const Y = Number(TODAY.slice(0, 4));
const M = Number(TODAY.slice(5, 7));
const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const LAST = M === 1 ? { y: Y - 1, m: 12 } : { y: Y, m: M - 1 };
const NEXT = M === 12 ? { y: Y + 1, m: 1 } : { y: Y, m: M + 1 };
const THIS_MONTH = { from: `${Y}-${pad(M)}-01`, to: `${Y}-${pad(M)}-${pad(lastDay(Y, M))}` };
const LAST_MONTH = { from: `${LAST.y}-${pad(LAST.m)}-01`, to: `${LAST.y}-${pad(LAST.m)}-${pad(lastDay(LAST.y, LAST.m))}` };
const OPENED_ON = `${LAST.y}-${pad(LAST.m)}-05`;
const MONEY_IN_ON = `${LAST.y}-${pad(LAST.m)}-10`;
// In January last month is last year: the YEARLY columns then split the story differently.
const LAST_MONTH_IN_THIS_YEAR = LAST.y === Y;

// ── the rows each team type draws, in the order drawn (rpc.md#which-rows-each-team-type-draws) ──────────────────────

const SELLING_LABA_RUGI = [
  "PENJUALAN",
  "PENDAPATAN_LAIN",
  "JUMLAH_PENDAPATAN",
  "HPP",
  "LABA_KOTOR",
  "BIAYA_MARKETPLACE",
  "ADMIN_KOMISI",
  "IKLAN",
  "ONGKOS_KIRIM",
  "BIAYA_GUDANG",
  "GAJI",
  "OPERASIONAL",
  "LAINNYA",
  "JUMLAH_BEBAN",
  "LABA_BERSIH",
];
const WAREHOUSE_LABA_RUGI = [
  "JASA_GUDANG",
  "PENDAPATAN_LAIN",
  "JUMLAH_PENDAPATAN",
  "GAJI",
  "OPERASIONAL",
  "LAINNYA",
  "STOK_HILANG",
  "JUMLAH_BEBAN",
  "LABA_BERSIH",
];
const ROOT_LABA_RUGI = WAREHOUSE_LABA_RUGI.filter((l) => l !== "JASA_GUDANG");
const SELLING_NERACA = [
  "KAS_BANK",
  "SALDO_MARKETPLACE",
  "PIUTANG_ANTAR_TIM",
  "PIUTANG_MARKETPLACE",
  "PERSEDIAAN",
  "JUMLAH_ASET",
  "UTANG_ANTAR_TIM",
  "UTANG_PEMASOK",
  "JUMLAH_KEWAJIBAN",
  "MODAL",
  "LABA_DITAHAN",
  "LABA_PERIODE_INI",
  "JUMLAH_EKUITAS",
  "SELISIH",
  "JUMLAH_KEWAJIBAN_EKUITAS",
];
const WAREHOUSE_NERACA = [
  "KAS_BANK",
  "PIUTANG_ANTAR_TIM",
  "JUMLAH_ASET",
  "UTANG_ANTAR_TIM_BARANG",
  "JUMLAH_KEWAJIBAN",
  "MODAL",
  "LABA_DITAHAN",
  "LABA_PERIODE_INI",
  "JUMLAH_EKUITAS",
  "SELISIH",
  "JUMLAH_KEWAJIBAN_EKUITAS",
];
// Nothing in the app records these yet: drawn *belum ada sumber*, sent with noSource, counted 0.
const NO_SOURCE: Record<string, string[]> = {
  sellingLabaRugi: ["ADMIN_KOMISI"],
  sellingNeraca: ["SALDO_MARKETPLACE", "UTANG_PEMASOK"],
};

const ground = {
  seller: "",
  warehouse: "",
  adminTeam: "",
  account: "",
  rack: "",
  product: "",
  productCode: "",
  shop: "",
  people: {} as Record<"sOwner" | "sAdmin" | "sCs" | "wOwner" | "wAdmin" | "wStaff" | "monitor", Person>,
};

// ── the API ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** An RPC as `token` (none = no bearer): its status and JSON body, whatever it answered. */
async function send(token: string | null, method: string, body: unknown): Promise<{ status: number; json: Json }> {
  const res = await fetch(`${API_URL}/warehouse.${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    body: JSON.stringify(body),
  });
  const text = await res.text();

  return { status: res.status, json: (text === "" ? {} : JSON.parse(text)) as Json };
}

/** An RPC that must be answered: its JSON body. */
async function ok(token: string, method: string, body: unknown): Promise<Json> {
  const res = await send(token, method, body);
  expect(res.status, `${method} ${JSON.stringify(body)} → ${JSON.stringify(res.json)}`).toBe(200);

  return res.json;
}

/** An RPC that must be refused with `code` (HTTP `status`). */
async function refusedWith(token: string | null, method: string, body: unknown, status: number, code: string) {
  const res = await send(token, method, body);
  expect(res.status, `${method} ${JSON.stringify(body)} → ${JSON.stringify(res.json)}`).toBe(status);
  expect(res.json.code, `${method} ${JSON.stringify(body)}`).toBe(code);
}

// proto3 JSON leaves a zero / false out, and a uint64 arrives as a string.
const id = (v: unknown) => String(v ?? "0");

async function team(type: string, name: string, teamCode: string, owner: string): Promise<string> {
  return id((await asRoot("team.v1.TeamService/TeamCreate", { type, name, teamCode, ownerUserId: owner })).team.id);
}

async function person(teamId: string, key: string, role: string): Promise<Person> {
  const username = `e2efr${key}${SUFFIX}`; // lowercase letters and digits only
  const created = await asRoot("user.v1.UserService/CreateUser", {
    teamId,
    username,
    password: PASSWORD,
    name: `FinRep ${key} ${SUFFIX}`,
    role,
  });

  return { id: id(created.user.id), username, token: await login(username, PASSWORD) };
}

// ── a statement, read ───────────────────────────────────────────────────────────────────────────────────────────────

const LINE = "FINANCIAL_REPORT_LINE_";

interface Column {
  from: string;
  to: string;
  recorded: boolean;
  rows: string[];
  amounts: Record<string, number>;
  noSource: string[];
}

/** One period as the page would draw it: its days, `recorded`, its rows in order, each row's figure, its no-source rows. */
function column(period: Json | undefined): Column {
  const figures = ((period?.figures ?? []) as Json[]).map((f) => ({
    line: String(f.line).replace(LINE, ""),
    amount: Number(f.amount ?? 0),
    noSource: Boolean(f.noSource),
  }));

  return {
    from: String(period?.from ?? ""),
    to: String(period?.to ?? ""),
    recorded: Boolean(period?.recorded),
    rows: figures.map((f) => f.line),
    // + 0 turns a -0 into 0, so a net-zero figure compares equal to 0.
    amounts: Object.fromEntries(figures.map((f) => [f.line, f.amount + 0])),
    noSource: figures.filter((f) => f.noSource).map((f) => f.line),
  };
}

interface Statement {
  teamType: string;
  current: Column;
  previous: Column;
}

async function read(token: string, rpc: string, teamId: string, groupBy: string, from: string): Promise<Statement> {
  const res = await ok(token, rpc, { teamId, groupBy, from });

  return { teamType: String(res.teamType ?? ""), current: column(res.current), previous: column(res.previous) };
}

/** Every row of `rows` at 0, then `figures` over it — a column's whole expected answer. */
const amountsOf = (rows: string[], figures: Record<string, number>) =>
  Object.fromEntries(rows.map((l) => [l, figures[l] ?? 0]));

/** Waits until `rpc` of `teamId` stands as `want` (the events carry several figures in), then returns it. */
async function settled(
  token: string,
  rpc: string,
  teamId: string,
  groupBy: string,
  from: string,
  want: { current: Record<string, number>; previous: Record<string, number> },
): Promise<Statement> {
  let last: Statement | undefined;
  await expect
    .poll(
      async () => {
        last = await read(token, rpc, teamId, groupBy, from);

        return { current: last.current.amounts, previous: last.previous.amounts };
      },
      { timeout: 90_000, intervals: [1_000, 2_000, 3_000], message: `${rpc} of team ${teamId}, ${groupBy} from ${from}` },
    )
    .toEqual(want);

  return last as Statement;
}

// ── S's and W's expected statements ─────────────────────────────────────────────────────────────────────────────────

const S_LABA_RUGI_THIS_MONTH = amountsOf(SELLING_LABA_RUGI, {
  PENJUALAN: 50_000, // settlement: the order's sale, posted when it was placed
  JUMLAH_PENDAPATAN: 50_000,
  HPP: 20_000, // selling: the order's GOODS cost — its warehouse fee is Biaya gudang alone
  LABA_KOTOR: 30_000,
  BIAYA_GUDANG: 2_000, // liability: the order's ORDER_FEE owed to W (10% of the goods)
  OPERASIONAL: 30_000, // expense: Listrik
  JUMLAH_BEBAN: 32_000,
  LABA_BERSIH: -2_000,
});
const S_LABA_RUGI_LAST_MONTH = amountsOf(SELLING_LABA_RUGI, {
  PENDAPATAN_LAIN: 10_000, // expense: Uang masuk lain
  JUMLAH_PENDAPATAN: 10_000,
  LABA_KOTOR: 10_000,
  LABA_BERSIH: 10_000,
});
const S_NERACA_THIS_MONTH = amountsOf(SELLING_NERACA, {
  KAS_BANK: 780_000, // 1.000.000 opened + 10.000 in − 200.000 restock − 30.000 Listrik
  PIUTANG_MARKETPLACE: 50_000, // Belum cair: sold, not paid out
  PERSEDIAAN: 180_000, // 9 units left × Rp 20.000, held in W
  JUMLAH_ASET: 1_010_000,
  UTANG_ANTAR_TIM: 2_000, // the order's fee, owed to W
  JUMLAH_KEWAJIBAN: 2_000,
  MODAL: 1_000_000, // the account's opening deposit — READ, never derived
  LABA_DITAHAN: 10_000, // last month's Laba Bersih
  LABA_PERIODE_INI: -2_000, // = this month's Laba Rugi
  JUMLAH_EKUITAS: 1_008_000,
  SELISIH: 0,
  JUMLAH_KEWAJIBAN_EKUITAS: 1_010_000,
});
const S_NERACA_LAST_MONTH = amountsOf(SELLING_NERACA, {
  KAS_BANK: 1_010_000,
  JUMLAH_ASET: 1_010_000,
  MODAL: 1_000_000,
  LABA_PERIODE_INI: 10_000,
  JUMLAH_EKUITAS: 1_010_000,
  SELISIH: 0,
  JUMLAH_KEWAJIBAN_EKUITAS: 1_010_000,
});
const W_LABA_RUGI_THIS_MONTH = amountsOf(WAREHOUSE_LABA_RUGI, {
  JASA_GUDANG: 2_000, // liability: the ORDER_FEE it earns
  JUMLAH_PENDAPATAN: 2_000,
  LABA_BERSIH: 2_000,
});
const W_NERACA_THIS_MONTH = amountsOf(WAREHOUSE_NERACA, {
  PIUTANG_ANTAR_TIM: 2_000, // what S owes it
  JUMLAH_ASET: 2_000,
  LABA_PERIODE_INI: 2_000,
  JUMLAH_EKUITAS: 2_000,
  SELISIH: 0,
  JUMLAH_KEWAJIBAN_EKUITAS: 2_000,
});

test.describe("financial_report_service: Laba Rugi and Neraca, each line read from the service that owns it (#450)", () => {
  test.describe.configure({ mode: "serial", timeout: 180_000 });

  test("Setup: S's account last month, its restock, its order and its Listrik this month — W stores and charges", async () => {
    // TeamCreate names an EXISTING person as the Owner, so the owners are made first in a scratch team of root's.
    const scratch = await team("TEAM_TYPE_SELLING", `E2E FinRep Scratch ${SUFFIX}`, `FRX${SUFFIX}`, ROOT_USER_ID);
    const sOwner = await person(scratch, "sown", "ROLE_SELLING_ADMIN");
    const wOwner = await person(scratch, "wown", "ROLE_SELLING_ADMIN");

    ground.seller = await team("TEAM_TYPE_SELLING", `E2E FinRep Seller ${SUFFIX}`, `FRS${SUFFIX}`, sOwner.id);
    ground.warehouse = await team("TEAM_TYPE_WAREHOUSE", `E2E FinRep Gudang ${SUFFIX}`, `FRW${SUFFIX}`, wOwner.id);
    ground.adminTeam = await team("TEAM_TYPE_ADMIN", `E2E FinRep Admin Team ${SUFFIX}`, `FRM${SUFFIX}`, ROOT_USER_ID);

    ground.people = {
      sOwner,
      sAdmin: await person(ground.seller, "sadm", "ROLE_SELLING_ADMIN"),
      sCs: await person(ground.seller, "scs", "ROLE_SELLING_CS"),
      wOwner,
      wAdmin: await person(ground.warehouse, "wadm", "ROLE_WAREHOUSE_ADMIN"),
      wStaff: await person(ground.warehouse, "wstf", "ROLE_WAREHOUSE_STAFF"),
      monitor: await person(ground.adminTeam, "mon", "ROLE_ADMIN_OWNER"),
    };
    const p = ground.people;

    // LAST MONTH — Account 1 opened on the 5th with Rp 1.000.000, Uang masuk lain Rp 10.000 on the 10th.
    ground.account = id(
      (
        await ok(p.sOwner.token, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId: ground.seller,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E FinRep Account 1 ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `E2E-FR-${SUFFIX}`,
          openingBalance: 1_000_000,
          openingOn: OPENED_ON,
        })
      ).account.id,
    );
    await ok(p.sOwner.token, "expense.v1.ExpenseService/ExpenseCreate", {
      teamId: ground.seller,
      kind: "EXPENSE_KIND_OTHER",
      type: "EXPENSE_TYPE_OTHER_IN",
      amount: 10_000,
      occurredAt: MONEY_IN_ON,
      note: `E2E FinRep uang masuk ${SUFFIX}`,
      financeAccountId: ground.account,
    });

    // THIS MONTH — 10 units at Rp 20.000 into W, paid from Account 1, accepted onto W's rack.
    ground.rack = id((await ok(p.wOwner.token, "inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `fr-${SUFFIX}` })).rack.id);
    const category = (await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E FinRep ${SUFFIX}` })).category.id;
    const product = (
      await ok(p.sOwner.token, "product.v1.ProductService/ProductCreate", {
        teamId: ground.seller,
        productCodePart: `FR${SUFFIX}`,
        name: "Kaos Laporan",
        categoryId: category,
      })
    ).product;
    ground.product = id(product.id);
    ground.productCode = String(product.productCode);

    const restock = await ok(p.sOwner.token, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: ground.seller,
      warehouseId: ground.warehouse,
      financeAccountId: ground.account,
      items: [{ productId: ground.product, productCode: ground.productCode, name: "Kaos Laporan", count: 10, total: 200_000 }],
    });
    await ok(p.wOwner.token, "inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: ground.warehouse,
      requestId: restock.request.id,
      lines: [{ itemId: restock.request.items[0].id, receivedCount: 10, placements: [{ placementId: ground.rack, quantity: 10 }] }],
    });

    // W charges 10% of the goods (a Rp 1.000 floor the order clears); S returns to W.
    await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 10, minFee: 1_000 });
    await asRoot("selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
      teamId: ground.seller,
      warehouseId: ground.warehouse,
    });

    // One order of 1 unit on S's Shopee shop — the buyer paid Rp 50.000.
    ground.shop = id(
      (
        await ok(p.sOwner.token, "selling.v1.ShopService/ShopCreate", {
          teamId: ground.seller,
          name: `E2E FinRep Shop ${SUFFIX}`,
          shopCode: `FRH${SUFFIX}`,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );
    const placed = await ok(p.sOwner.token, "selling.v1.OrderService/OrderCreate", {
      idempotencyKey: `e2e-finrep-${SUFFIX}`,
      shipmentChannelId: "1",
      teamId: ground.seller,
      shopId: ground.shop,
      warehouseId: ground.warehouse,
      customerName: `E2E FinRep Customer ${SUFFIX}`,
      platformTotal: 50_000,
      platformCreatedAtUnix: Math.floor(Date.now() / 1000),
      orderExternalRefId: `FR-${SUFFIX}`,
      items: [{ productId: ground.product, productCode: ground.productCode, name: "Kaos Laporan", quantity: 1 }],
    });
    // The figures the order froze — the report's HPP and Biaya gudang must be exactly these.
    expect(Number(placed.order.goodsCost), "the order's goods cost").toBe(20_000);
    expect(Number(placed.order.warehouseFee), "the order's warehouse fee").toBe(2_000);

    // And this month's Listrik Rp 30.000 from Account 1.
    await ok(p.sOwner.token, "expense.v1.ExpenseService/ExpenseCreate", {
      teamId: ground.seller,
      kind: "EXPENSE_KIND_OPERATIONAL",
      type: "EXPENSE_TYPE_ELECTRICITY",
      amount: 30_000,
      occurredAt: TODAY,
      note: `E2E FinRep listrik ${SUFFIX}`,
      financeAccountId: ground.account,
    });
  });

  test("selling:owner — S's Laba Rugi this month, beside last month: every row in the drawn order, each from its owning service", async () => {
    const p = ground.people;
    const s = await settled(p.sOwner.token, INCOME, ground.seller, "GROUP_TYPE_MONTHLY", THIS_MONTH.from, {
      current: S_LABA_RUGI_THIS_MONTH,
      previous: S_LABA_RUGI_LAST_MONTH,
    });

    await test.step("then: the selling rows, in the order drawn — Admin & komisi sent as no source", async () => {
      expect(s.teamType).toBe("TEAM_TYPE_SELLING");
      for (const c of [s.current, s.previous]) {
        expect(c.rows).toEqual(SELLING_LABA_RUGI);
        expect(c.noSource).toEqual(NO_SOURCE.sellingLabaRugi);
      }
    });

    await test.step("then: the columns are this month and the month before, both recorded", async () => {
      expect([s.current.from, s.current.to, s.current.recorded]).toEqual([THIS_MONTH.from, THIS_MONTH.to, true]);
      expect([s.previous.from, s.previous.to, s.previous.recorded]).toEqual([LAST_MONTH.from, LAST_MONTH.to, true]);
    });
  });

  test("selling:owner — S's Neraca at this month's end, beside last month's: it balances, Selisih 0, Laba ditahan = last month's profit", async () => {
    const p = ground.people;
    const s = await settled(p.sOwner.token, BALANCE, ground.seller, "GROUP_TYPE_MONTHLY", THIS_MONTH.from, {
      current: S_NERACA_THIS_MONTH,
      previous: S_NERACA_LAST_MONTH,
    });

    await test.step("then: the selling rows, in the order drawn — Saldo marketplace and Utang pemasok sent as no source", async () => {
      expect(s.teamType).toBe("TEAM_TYPE_SELLING");
      for (const c of [s.current, s.previous]) {
        expect(c.rows).toEqual(SELLING_NERACA);
        expect(c.noSource).toEqual(NO_SOURCE.sellingNeraca);
      }
    });

    await test.step("then: Laba periode ini is the same month's Laba Bersih, and Jumlah Kewajiban dan Ekuitas = Jumlah Aset", async () => {
      const income = await read(p.sOwner.token, INCOME, ground.seller, "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
      expect(s.current.amounts.LABA_PERIODE_INI).toBe(income.current.amounts.LABA_BERSIH);
      expect(s.previous.amounts.LABA_PERIODE_INI).toBe(income.previous.amounts.LABA_BERSIH);
      expect(s.current.amounts.JUMLAH_KEWAJIBAN_EKUITAS).toBe(s.current.amounts.JUMLAH_ASET);
    });

    await test.step("then: the columns are this month's end and last month's end", async () => {
      expect([s.current.from, s.current.to, s.current.recorded]).toEqual([THIS_MONTH.from, THIS_MONTH.to, true]);
      expect([s.previous.from, s.previous.to, s.previous.recorded]).toEqual([LAST_MONTH.from, LAST_MONTH.to, true]);
    });
  });

  test("selling:owner — YEARLY: this year beside last year, Laba ditahan from the years before", async () => {
    const p = ground.people;
    const yearFrom = `${Y}-01-01`;

    // Last month's 10.000 falls in this year — except in January, when it is last year's.
    const thisYear = LAST_MONTH_IN_THIS_YEAR
      ? amountsOf(SELLING_LABA_RUGI, {
          PENJUALAN: 50_000,
          PENDAPATAN_LAIN: 10_000,
          JUMLAH_PENDAPATAN: 60_000,
          HPP: 20_000,
          LABA_KOTOR: 40_000,
          BIAYA_GUDANG: 2_000,
          OPERASIONAL: 30_000,
          JUMLAH_BEBAN: 32_000,
          LABA_BERSIH: 8_000,
        })
      : S_LABA_RUGI_THIS_MONTH;
    const lastYear = LAST_MONTH_IN_THIS_YEAR ? amountsOf(SELLING_LABA_RUGI, {}) : S_LABA_RUGI_LAST_MONTH;

    const income = await settled(p.sOwner.token, INCOME, ground.seller, "GROUP_TYPE_YEARLY", yearFrom, {
      current: thisYear,
      previous: lastYear,
    });
    expect([income.current.from, income.current.to]).toEqual([yearFrom, `${Y}-12-31`]);
    expect([income.previous.from, income.previous.to]).toEqual([`${Y - 1}-01-01`, `${Y - 1}-12-31`]);
    // Last year S had nothing (the account opened last month) unless last month WAS last year.
    expect(income.previous.recorded).toBe(!LAST_MONTH_IN_THIS_YEAR);

    const balance = await read(p.sOwner.token, BALANCE, ground.seller, "GROUP_TYPE_YEARLY", yearFrom);
    expect(balance.current.amounts, "the Neraca at this year's end").toEqual({
      ...S_NERACA_THIS_MONTH,
      LABA_DITAHAN: LAST_MONTH_IN_THIS_YEAR ? 0 : 10_000,
      LABA_PERIODE_INI: LAST_MONTH_IN_THIS_YEAR ? 8_000 : -2_000,
    });
  });

  test("warehouse:owner — W's Laba Rugi and Neraca: Jasa gudang = the fee it earns, Piutang antar tim = what S owes, no Persediaan", async () => {
    const p = ground.people;
    const nothing = (rows: string[]) => amountsOf(rows, {});

    const income = await settled(p.wOwner.token, INCOME, ground.warehouse, "GROUP_TYPE_MONTHLY", THIS_MONTH.from, {
      current: W_LABA_RUGI_THIS_MONTH,
      previous: nothing(WAREHOUSE_LABA_RUGI),
    });
    expect(income.teamType).toBe("TEAM_TYPE_WAREHOUSE");
    expect(income.current.rows).toEqual(WAREHOUSE_LABA_RUGI);
    expect(income.current.noSource).toEqual([]);
    // W did not exist last month: nothing recorded, the page draws — for the column.
    expect([income.current.recorded, income.previous.recorded]).toEqual([true, false]);

    const balance = await settled(p.wOwner.token, BALANCE, ground.warehouse, "GROUP_TYPE_MONTHLY", THIS_MONTH.from, {
      current: W_NERACA_THIS_MONTH,
      previous: nothing(WAREHOUSE_NERACA),
    });
    expect(balance.teamType).toBe("TEAM_TYPE_WAREHOUSE");
    expect(balance.current.rows).toEqual(WAREHOUSE_NERACA);
    expect([balance.current.recorded, balance.previous.recorded]).toEqual([true, false]);
  });

  test("Who reads it: owner and admin of the team, the root team, the admin team's monitor — never CS, warehouse staff or another team", async () => {
    const p = ground.people;
    const rootToken = await root();
    const month = (teamId: string) => ({ teamId, groupBy: "GROUP_TYPE_MONTHLY", from: THIS_MONTH.from });
    const both = [INCOME, BALANCE];

    // The answer each statement gives its own owner — every allowed reader reads exactly that.
    const sOf: Record<string, Statement> = {};
    const wOf: Record<string, Statement> = {};
    for (const rpc of both) {
      sOf[rpc] = await read(p.sOwner.token, rpc, ground.seller, "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
      wOf[rpc] = await read(p.wOwner.token, rpc, ground.warehouse, "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
    }

    await test.step("then: S's admin, root and the admin team's monitor read S's statements as its owner does", async () => {
      for (const [who, token] of [
        ["selling:admin", p.sAdmin.token],
        ["root:root", rootToken],
        ["admin:owner (monitor)", p.monitor.token],
      ] as const) {
        for (const rpc of both) {
          expect(await read(token, rpc, ground.seller, "GROUP_TYPE_MONTHLY", THIS_MONTH.from), `${who} · ${rpc}`).toEqual(sOf[rpc]);
        }
      }
    });

    await test.step("then: W's admin, root and the monitor read W's statements as its owner does", async () => {
      for (const [who, token] of [
        ["warehouse:admin", p.wAdmin.token],
        ["root:root", rootToken],
        ["admin:owner (monitor)", p.monitor.token],
      ] as const) {
        for (const rpc of both) {
          expect(await read(token, rpc, ground.warehouse, "GROUP_TYPE_MONTHLY", THIS_MONTH.from), `${who} · ${rpc}`).toEqual(wOf[rpc]);
        }
      }
    });

    await test.step("then: root reads its own team as ROOT — the warehouse's rows without Jasa gudang", async () => {
      const income = await read(rootToken, INCOME, "1", "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
      expect(income.teamType).toBe("TEAM_TYPE_ROOT");
      expect(income.current.rows).toEqual(ROOT_LABA_RUGI);
      const balance = await read(rootToken, BALANCE, "1", "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
      expect(balance.teamType).toBe("TEAM_TYPE_ROOT");
      expect(balance.current.rows).toEqual(WAREHOUSE_NERACA);
    });

    await test.step("then: refused (permission_denied) — CS, warehouse staff, another team's owner, the monitor on the root team and on its own admin team", async () => {
      for (const [who, token, teamId] of [
        ["selling:cs on S", p.sCs.token, ground.seller],
        ["warehouse:staff on W", p.wStaff.token, ground.warehouse],
        ["W's owner on S", p.wOwner.token, ground.seller],
        ["S's owner on W", p.sOwner.token, ground.warehouse],
        ["the monitor on the root team", p.monitor.token, "1"],
        ["the monitor on its own admin team", p.monitor.token, ground.adminTeam],
      ] as const) {
        for (const rpc of both) {
          await test.step(`${who} · ${rpc.split("/")[1]}`, async () => {
            await refusedWith(token, rpc, month(teamId), 403, "permission_denied");
          });
        }
      }
    });

    await test.step("then: no bearer → unauthenticated; a team that does not exist → not_found", async () => {
      for (const rpc of both) {
        await refusedWith(null, rpc, month(ground.seller), 401, "unauthenticated");
        await refusedWith(rootToken, rpc, month("987654321"), 404, "not_found");
      }
    });
  });

  test("A period the page never asks for is refused: no grain, a day's grain, a from that is not the period's first day, a month still to come", async () => {
    const p = ground.people;
    const nextMonth = `${NEXT.y}-${pad(NEXT.m)}-01`;

    for (const rpc of [INCOME, BALANCE]) {
      for (const [what, body] of [
        ["no group_by", { teamId: ground.seller, from: THIS_MONTH.from }],
        ["DAILY", { teamId: ground.seller, groupBy: "GROUP_TYPE_DAILY", from: TODAY }],
        ["MONTHLY from the 2nd", { teamId: ground.seller, groupBy: "GROUP_TYPE_MONTHLY", from: `${Y}-${pad(M)}-02` }],
        ["YEARLY from a month's 1st", { teamId: ground.seller, groupBy: "GROUP_TYPE_YEARLY", from: `${Y}-${pad(M === 1 ? 2 : M)}-01` }],
        ["MONTHLY from next month", { teamId: ground.seller, groupBy: "GROUP_TYPE_MONTHLY", from: nextMonth }],
        ["MONTHLY from a day that does not exist", { teamId: ground.seller, groupBy: "GROUP_TYPE_MONTHLY", from: "2026-13-01" }],
      ] as const) {
        await test.step(`${rpc.split("/")[1]} · ${what}`, async () => {
          await refusedWith(p.sOwner.token, rpc, body, 400, "invalid_argument");
        });
      }
    }
  });
});
