import { expect } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, login } from "./metric_ground";

// LAPORAN KEUANGAN'S GROUND — the story both financial_report specs read (the server read's, #450, and the page's,
// #451), seeded through the REAL server from the test runner, and the read itself (FinancialReportIncomeStatement /
// FinancialReportBalanceSheet) with each period as the page draws it.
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
// A spec seeds it with its OWN two-letter tag (`seedStory("FR")`): team codes `<tag>S<SUFFIX>`, usernames
// `e2e<tag><key><SUFFIX>`, the account number, the product, the shop and the order all carry it — two specs of one
// worker share this module's SUFFIX, so the tag is what keeps their teams apart.

export const SUFFIX = Date.now().toString().slice(-6);
export const PASSWORD = "e2e-finrep-pass-1";
const SVC = "financial_report.v1.FinancialReportService";
export const INCOME = `${SVC}/FinancialReportIncomeStatement`;
export const BALANCE = `${SVC}/FinancialReportBalanceSheet`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = Record<string, any>;

export interface Person {
  id: string;
  username: string;
  token: string;
}

// ── the calendar, in Jakarta days (the report's days) ───────────────────────────────────────────────────────────────

export const TODAY = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }); // YYYY-MM-DD
export const Y = Number(TODAY.slice(0, 4));
export const M = Number(TODAY.slice(5, 7));
export const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const LAST = M === 1 ? { y: Y - 1, m: 12 } : { y: Y, m: M - 1 };
export const NEXT = M === 12 ? { y: Y + 1, m: 1 } : { y: Y, m: M + 1 };
/** A month's first and last day, `yyyy-mm-dd`. */
export const monthOf = (y: number, m: number) => ({ from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(lastDay(y, m))}` });
export const THIS_MONTH = monthOf(Y, M);
export const LAST_MONTH = monthOf(LAST.y, LAST.m);
const OPENED_ON = `${LAST.y}-${pad(LAST.m)}-05`;
const MONEY_IN_ON = `${LAST.y}-${pad(LAST.m)}-10`;
// In January last month is last year: the YEARLY columns then split the story differently.
export const LAST_MONTH_IN_THIS_YEAR = LAST.y === Y;

// ── the rows each team type draws, in the order drawn (rpc.md#which-rows-each-team-type-draws) ──────────────────────

export const SELLING_LABA_RUGI = [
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
export const WAREHOUSE_LABA_RUGI = [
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
export const ROOT_LABA_RUGI = WAREHOUSE_LABA_RUGI.filter((l) => l !== "JASA_GUDANG");
export const SELLING_NERACA = [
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
export const WAREHOUSE_NERACA = [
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
export const NO_SOURCE: Record<string, string[]> = {
  sellingLabaRugi: ["ADMIN_KOMISI"],
  sellingNeraca: ["SALDO_MARKETPLACE", "UTANG_PEMASOK"],
};

// ── the API ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** An RPC as `token` (none = no bearer): its status and JSON body, whatever it answered. */
export async function send(token: string | null, method: string, body: unknown): Promise<{ status: number; json: Json }> {
  const res = await fetch(`${API_URL}/warehouse.${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    body: JSON.stringify(body),
  });
  const text = await res.text();

  return { status: res.status, json: (text === "" ? {} : JSON.parse(text)) as Json };
}

/** An RPC that must be answered: its JSON body. */
export async function ok(token: string, method: string, body: unknown): Promise<Json> {
  const res = await send(token, method, body);
  expect(res.status, `${method} ${JSON.stringify(body)} → ${JSON.stringify(res.json)}`).toBe(200);

  return res.json;
}

// proto3 JSON leaves a zero / false out, and a uint64 arrives as a string.
export const id = (v: unknown) => String(v ?? "0");

/** A team of `type`, owned by the person `owner` (an id): its id. */
export async function team(type: string, name: string, teamCode: string, owner: string): Promise<string> {
  return id((await asRoot("team.v1.TeamService/TeamCreate", { type, name, teamCode, ownerUserId: owner })).team.id);
}

/** A person of `teamId` with `role`, signed in through the API: its id, username and token. */
export async function person(tag: string, teamId: string, key: string, role: string): Promise<Person> {
  const username = `e2e${tag.toLowerCase()}${key}${SUFFIX}`; // lowercase letters and digits only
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

export interface Column {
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

export interface Statement {
  teamType: string;
  current: Column;
  previous: Column;
}

export async function read(token: string, rpc: string, teamId: string, groupBy: string, from: string): Promise<Statement> {
  const res = await ok(token, rpc, { teamId, groupBy, from });

  return { teamType: String(res.teamType ?? ""), current: column(res.current), previous: column(res.previous) };
}

/** Every row of `rows` at 0, then `figures` over it — a column's whole expected answer. */
export const amountsOf = (rows: string[], figures: Record<string, number>) =>
  Object.fromEntries(rows.map((l) => [l, figures[l] ?? 0]));

/** Waits until `rpc` of `teamId` stands as `want` (the events carry several figures in), then returns it. */
export async function settled(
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

export const S_LABA_RUGI_THIS_MONTH = amountsOf(SELLING_LABA_RUGI, {
  PENJUALAN: 50_000, // settlement: the order's sale, posted when it was placed
  JUMLAH_PENDAPATAN: 50_000,
  HPP: 20_000, // selling: the order's GOODS cost — its warehouse fee is Biaya gudang alone
  LABA_KOTOR: 30_000,
  BIAYA_GUDANG: 2_000, // liability: the order's ORDER_FEE owed to W (10% of the goods)
  OPERASIONAL: 30_000, // expense: Listrik
  JUMLAH_BEBAN: 32_000,
  LABA_BERSIH: -2_000,
});
export const S_LABA_RUGI_LAST_MONTH = amountsOf(SELLING_LABA_RUGI, {
  PENDAPATAN_LAIN: 10_000, // expense: Uang masuk lain
  JUMLAH_PENDAPATAN: 10_000,
  LABA_KOTOR: 10_000,
  LABA_BERSIH: 10_000,
});
export const S_NERACA_THIS_MONTH = amountsOf(SELLING_NERACA, {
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
export const S_NERACA_LAST_MONTH = amountsOf(SELLING_NERACA, {
  KAS_BANK: 1_010_000,
  JUMLAH_ASET: 1_010_000,
  MODAL: 1_000_000,
  LABA_PERIODE_INI: 10_000,
  JUMLAH_EKUITAS: 1_010_000,
  SELISIH: 0,
  JUMLAH_KEWAJIBAN_EKUITAS: 1_010_000,
});
export const W_LABA_RUGI_THIS_MONTH = amountsOf(WAREHOUSE_LABA_RUGI, {
  JASA_GUDANG: 2_000, // liability: the ORDER_FEE it earns
  JUMLAH_PENDAPATAN: 2_000,
  LABA_BERSIH: 2_000,
});
export const W_NERACA_THIS_MONTH = amountsOf(WAREHOUSE_NERACA, {
  PIUTANG_ANTAR_TIM: 2_000, // what S owes it
  JUMLAH_ASET: 2_000,
  LABA_PERIODE_INI: 2_000,
  JUMLAH_EKUITAS: 2_000,
  SELISIH: 0,
  JUMLAH_KEWAJIBAN_EKUITAS: 2_000,
});

// ── the story, seeded ───────────────────────────────────────────────────────────────────────────────────────────────

export type StoryRole = "sOwner" | "sAdmin" | "sCs" | "wOwner" | "wAdmin" | "wStaff" | "monitor";

export interface Story {
  /** The spec's tag — in every code and name the story wrote. */
  tag: string;
  seller: string;
  sellerName: string;
  sellerCode: string;
  warehouse: string;
  warehouseName: string;
  warehouseCode: string;
  adminTeam: string;
  account: string;
  rack: string;
  product: string;
  productCode: string;
  shop: string;
  people: Record<StoryRole, Person>;
}

/**
 * THE STORY, written through the real RPCs as each team's own people (above): S and W with their owner, admin and CS /
 * staff, an ADMIN team with its owner (the monitor), last month's account and money in, this month's restock, fee,
 * order and Listrik. Returns at once — the figures the events carry arrive later, so a reader polls (`settled`).
 */
export async function seedStory(tag: string): Promise<Story> {
  const T = tag.toUpperCase();
  const t = tag.toLowerCase();

  // TeamCreate names an EXISTING person as the Owner, so the owners are made first in a scratch team of root's.
  const scratch = await team("TEAM_TYPE_SELLING", `E2E FinRep ${T} Scratch ${SUFFIX}`, `${T}X${SUFFIX}`, ROOT_USER_ID);
  const sOwner = await person(T, scratch, "sown", "ROLE_SELLING_ADMIN");
  const wOwner = await person(T, scratch, "wown", "ROLE_SELLING_ADMIN");

  const sellerName = `E2E FinRep ${T} Seller ${SUFFIX}`;
  const warehouseName = `E2E FinRep ${T} Gudang ${SUFFIX}`;
  const seller = await team("TEAM_TYPE_SELLING", sellerName, `${T}S${SUFFIX}`, sOwner.id);
  const warehouse = await team("TEAM_TYPE_WAREHOUSE", warehouseName, `${T}W${SUFFIX}`, wOwner.id);
  const adminTeam = await team("TEAM_TYPE_ADMIN", `E2E FinRep ${T} Admin Team ${SUFFIX}`, `${T}M${SUFFIX}`, ROOT_USER_ID);

  const people: Record<StoryRole, Person> = {
    sOwner,
    sAdmin: await person(T, seller, "sadm", "ROLE_SELLING_ADMIN"),
    sCs: await person(T, seller, "scs", "ROLE_SELLING_CS"),
    wOwner,
    wAdmin: await person(T, warehouse, "wadm", "ROLE_WAREHOUSE_ADMIN"),
    wStaff: await person(T, warehouse, "wstf", "ROLE_WAREHOUSE_STAFF"),
    monitor: await person(T, adminTeam, "mon", "ROLE_ADMIN_OWNER"),
  };
  const p = people;

  // LAST MONTH — Account 1 opened on the 5th with Rp 1.000.000, Uang masuk lain Rp 10.000 on the 10th.
  const account = id(
    (
      await ok(p.sOwner.token, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: seller,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E FinRep ${T} Account 1 ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-${T}-${SUFFIX}`,
        openingBalance: 1_000_000,
        openingOn: OPENED_ON,
      })
    ).account.id,
  );
  await ok(p.sOwner.token, "expense.v1.ExpenseService/ExpenseCreate", {
    teamId: seller,
    kind: "EXPENSE_KIND_OTHER",
    type: "EXPENSE_TYPE_OTHER_IN",
    amount: 10_000,
    occurredAt: MONEY_IN_ON,
    note: `E2E FinRep ${T} uang masuk ${SUFFIX}`,
    financeAccountId: account,
  });

  // THIS MONTH — 10 units at Rp 20.000 into W, paid from Account 1, accepted onto W's rack.
  const rack = id((await ok(p.wOwner.token, "inventory.v1.RackService/RackCreate", { teamId: warehouse, code: `${t}-${SUFFIX}` })).rack.id);
  const category = (await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E FinRep ${T} ${SUFFIX}` })).category.id;
  const created = (
    await ok(p.sOwner.token, "product.v1.ProductService/ProductCreate", {
      teamId: seller,
      productCodePart: `${T}${SUFFIX}`,
      name: "Kaos Laporan",
      categoryId: category,
    })
  ).product;
  const product = id(created.id);
  const productCode = String(created.productCode);

  const restock = await ok(p.sOwner.token, "inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: seller,
    warehouseId: warehouse,
    financeAccountId: account,
    items: [{ productId: product, productCode, name: "Kaos Laporan", count: 10, total: 200_000 }],
  });
  await ok(p.wOwner.token, "inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: warehouse,
    requestId: restock.request.id,
    lines: [{ itemId: restock.request.items[0].id, receivedCount: 10, placements: [{ placementId: rack, quantity: 10 }] }],
  });

  // W charges 10% of the goods (a Rp 1.000 floor the order clears); S returns to W.
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: warehouse, feePercent: 10, minFee: 1_000 });
  await asRoot("selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", { teamId: seller, warehouseId: warehouse });

  // One order of 1 unit on S's Shopee shop — the buyer paid Rp 50.000.
  const shop = id(
    (
      await ok(p.sOwner.token, "selling.v1.ShopService/ShopCreate", {
        teamId: seller,
        name: `E2E FinRep ${T} Shop ${SUFFIX}`,
        shopCode: `${T}H${SUFFIX}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  const placed = await ok(p.sOwner.token, "selling.v1.OrderService/OrderCreate", {
    idempotencyKey: `e2e-finrep-${t}-${SUFFIX}`,
    shipmentChannelId: "1",
    teamId: seller,
    shopId: shop,
    warehouseId: warehouse,
    customerName: `E2E FinRep ${T} Customer ${SUFFIX}`,
    platformTotal: 50_000,
    platformCreatedAtUnix: Math.floor(Date.now() / 1000),
    orderExternalRefId: `${T}-${SUFFIX}`,
    items: [{ productId: product, productCode, name: "Kaos Laporan", quantity: 1 }],
  });
  // The figures the order froze — the report's HPP and Biaya gudang must be exactly these.
  expect(Number(placed.order.goodsCost), "the order's goods cost").toBe(20_000);
  expect(Number(placed.order.warehouseFee), "the order's warehouse fee").toBe(2_000);

  // And this month's Listrik Rp 30.000 from Account 1.
  await ok(p.sOwner.token, "expense.v1.ExpenseService/ExpenseCreate", {
    teamId: seller,
    kind: "EXPENSE_KIND_OPERATIONAL",
    type: "EXPENSE_TYPE_ELECTRICITY",
    amount: 30_000,
    occurredAt: TODAY,
    note: `E2E FinRep ${T} listrik ${SUFFIX}`,
    financeAccountId: account,
  });

  return {
    tag: T,
    seller,
    sellerName,
    sellerCode: `${T}S${SUFFIX}`,
    warehouse,
    warehouseName,
    warehouseCode: `${T}W${SUFFIX}`,
    adminTeam,
    account,
    rack,
    product,
    productCode,
    shop,
    people,
  };
}
