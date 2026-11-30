import { expect, test } from "@playwright/test";
import type { Browser } from "@playwright/test";
import { ROOT_USER_ID } from "./global-setup";
import { asRoot, signInAs, today } from "./metric_ground";
import { importThroughDialog } from "./settlement_import_helpers";
import { SHOPEE_WITHDRAWAL, shopeeStatement } from "./settlement_statements";
import {
  COLUMN,
  DIGITS,
  PASSWORD,
  SELLING,
  SUFFIX,
  WAREHOUSE,
  type Role,
  type Side,
  account,
  accountsOfShop,
  capital,
  cell,
  day,
  expense,
  figure,
  num,
  openReport,
  pickAccount,
  posted,
  push,
  reconcile,
  sideOf,
  sign,
  signed,
  team,
  typeCell,
  username,
  users,
  withdrawal,
} from "./account_report_ground";

// ── open account report, the columns — docs/acceptances/financial_account/report.md § columns (givens 5–18) ─────────
//
// Each change type has its own column on the Account Report, filled by whatever posts that type — some from another
// page (an ads expense has its own column apart from expense, a prive typed on Biaya lands in capital, a transfer's or a
// custom shipment's courier in expense). An acceptance has no test file of its own (docs/acceptances/guide.md): one
// test.describe per given + when (its case in parentheses VERBATIM), per role a test — selling:all = owner, admin, cs;
// warehouse:all = owner, admin, staff — one test.step("then: …") per then, verbatim. account_wants_to_open_account_report
// .spec.ts holds givens 1–4 and the ground helpers' description (account_report_ground.ts).
//
// Business rules (docs/business/financial_account/context_decision.md): capital-joins-the-types (prive / Setoran modal
// typed on Biaya write the account's capital row), money-in-on-biaya-is-its-own-change-type,
// a-transfers-shipping-posts-as-an-expense, the custom shipment's *Kami bayar* courier "an expense on that account, as a
// warehouse transfer's shipping", the-daily-row-is-written-with-the-log-row, a-row-counts-on-the-day-the-money-moved.
//
// GROUND (beforeAll, as root, through the API from the test runner): per given and side a team of its own with the
// side's three roles, its BCA opened 40 days ago (given 5: today — the given is the opening) and set operational; the
// given's money posted today, and every posting a listener makes (an expense, a restock, a withdrawal, a courier, a team
// payment) waited for through the daily rows the report reads (MetricData) before any role reads:
//   5  BCA opened today with Rp 1.000.000.                    6  BCA counted at Rp 10.000 under its books.
//   7  Rp 2.000.000 of capital added to BCA (Setor Modal).    8  a prive of Rp 200.000 typed on Biaya, from BCA.
//   9  shop Melati points at BCA; a Shopee statement with a Penarikan Dana of Rp 1.000.000 imported through the dialog
//      by the team's owner.
//   10 a restock of Rp 300.000 paid from BCA.                 11 per role a team and a restock of Rp 300.000 paid from
//                                                                its BCA — the role's test has it cancelled, money back.
//   12 an electricity expense of Rp 200.000 from BCA.
//   13 a warehouse transfer of 1 unit (stock received at warehouse A, paid from another account) with a shipping cost of
//      Rp 75.000 paid from BCA.
//   14 a sample custom shipment of 1 unit from warehouse A, *Kami bayar*, its courier Rp 60.000 paid from BCA.
//   15 a marketplace-ads expense of Rp 150.000 for the team's shop, from BCA.
//   16 other money in, Rp 100.000 into BCA.
//   17 the selling team owes its warehouse a Rp 500.000 courier charge (a restock accepted with it, paid from another
//      account), pays it from BCA, and the warehouse accepts it into its BCA.
//   18 shop Melati (no account set) withdraws Rp 300.000 — an unknown account takes it; BCA TikTok is registered; the
//      unknown account is moved into BCA TikTok (FinancialAccountIdentify move_into_account_id).
//
// THE WHEN, as the person does it: the Account Report on its defaults (the last 1 month, by day); the then reads
// TODAY's row in the column the given names.

// The report's days are Jakarta days, and so are its labels; the e2e PC's browser runs on UTC.
test.use({ timezoneId: "Asia/Jakarta" });

const WANTS = "wants to know what moved the money";
const OPENING = 1_000_000;
const BIG = 5_000_000;
const RESTOCK = 300_000;

interface ColumnGiven {
  g: number;
  case: string;
  then: string;
  sides: Side[];
  column: string;
  /** The figure today's cell reads, per side. */
  want: Record<Side, number> | number;
  /** A column that must stay empty — the type it is NOT counted in. */
  notIn?: string;
}

const C5: ColumnGiven = {
  g: 5,
  case: "from create account · bank BCA · opening balance",
  then: "then: counted in the opening balance column",
  sides: ["S", "W"],
  column: COLUMN.openingBalance,
  want: OPENING,
};
const C6: ColumnGiven = {
  g: 6,
  case: "from match balance · active bank BCA · a difference found",
  then: "then: counted in the adjustment column",
  sides: ["S", "W"],
  column: COLUMN.adjustment,
  want: -10_000,
};
const C7: ColumnGiven = {
  g: 7,
  case: "from add capital · active bank BCA",
  then: "then: counted in the capital column",
  sides: ["S", "W"],
  column: COLUMN.capital,
  want: 2_000_000,
};
const C8: ColumnGiven = {
  g: 8,
  case: "from record expense · prive · taken from active bank BCA",
  then: "then: counted in the capital column, not in expense",
  sides: ["S"],
  column: COLUMN.capital,
  want: -200_000,
  notIn: COLUMN.expense,
};
const C9: ColumnGiven = {
  g: 9,
  case: "from import settlement · shop Melati withdraws into active bank BCA",
  then: "then: counted in the withdrawal column",
  sides: ["S"],
  column: COLUMN.withdrawal,
  want: 1_000_000,
};
const C10: ColumnGiven = {
  g: 10,
  case: "from create restock · paid from active bank BCA",
  then: "then: counted in the restock column, as money out",
  sides: ["S"],
  column: COLUMN.restock,
  want: -RESTOCK,
};
const C12: ColumnGiven = {
  g: 12,
  case: "from record expense · electricity · paid from active bank BCA",
  then: "then: counted in the expense column, as money out",
  sides: ["S"],
  column: COLUMN.expense,
  want: -200_000,
};
const C13: ColumnGiven = {
  g: 13,
  case: "from create transfer · shipping paid from active bank BCA",
  then: "then: counted in the expense column",
  sides: ["S"],
  column: COLUMN.expense,
  want: -75_000,
};
const C14: ColumnGiven = {
  g: 14,
  case: "from create custom shipment · courier paid by the shop from active bank BCA",
  then: "then: counted in the expense column",
  sides: ["S"],
  column: COLUMN.expense,
  want: -60_000,
};
const C15: ColumnGiven = {
  g: 15,
  case: "from record expense · marketplace ads · paid from active bank BCA",
  then: "then: counted in the ads column, not in expense",
  sides: ["S"],
  column: COLUMN.ads,
  want: -150_000,
  notIn: COLUMN.expense,
};
const C16: ColumnGiven = {
  g: 16,
  case: "from record expense · other money in · into active bank BCA",
  then: "then: counted in the money in column",
  sides: ["S"],
  column: COLUMN.moneyIn,
  want: 100_000,
};
const PAYMENT = 500_000;
const C17: ColumnGiven = {
  g: 17,
  case: "from confirm payment · the selling team pays the warehouse from BCA · accepted into the warehouse's account",
  then: "then: counted in the team payment column, out for the selling team and in for the warehouse",
  sides: ["S", "W"],
  column: COLUMN.teamPayment,
  want: { S: -PAYMENT, W: PAYMENT },
};
const COLUMNS = [C5, C6, C7, C8, C9, C10, C12, C13, C14, C15, C16, C17];

const G11 = {
  case: "from cancel restock · paid from active bank BCA · money returned",
  then: "then: counted in the restock column, as money in",
};
const G18 = {
  case: "from set account · unknown account Rp 300.000 from shop Melati · BCA TikTok already registered · moved into BCA TikTok",
  then: "then: counted in the transfer column, out of the unknown account and into BCA TikTok",
};
const UNKNOWN = 300_000;

interface Raised {
  id: string;
  itemId: string;
  product: string;
  productCode: string;
  name: string;
}

const ground = {
  teams: {} as Record<string, string>, // `${g}${side}` (11: `11-${key}`) → team id; `wa`, `wb`, `wr`: the warehouses
  bca: {} as Record<string, string>, // same keys → its BCA
  restocks: {} as Record<string, Raised>, // `11-${key}` → its restock
  category: "",
  rackA: "",
  rack17: "",
  unknown18: "",
  tiktok18: "",
};

/** A product of the team's and its restock of `count` units for `total` to `warehouseId`, paid from `accountId`. */
async function raise(teamId: string, warehouseId: string, accountId: string, tag: string, count = 10, total = RESTOCK): Promise<Raised> {
  const name = `Sabun Laporan ${tag} ${SUFFIX}`;
  const product = (
    await asRoot("product.v1.ProductService/ProductCreate", {
      teamId,
      productCodePart: `GR${tag.replace(/[^0-9A-Za-z]/g, "").toUpperCase()}${DIGITS}`,
      name,
      categoryId: ground.category,
    })
  ).product;
  const made = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId,
    warehouseId,
    financeAccountId: accountId,
    items: [{ productId: product.id, productCode: product.productCode, name, count, total }],
  });

  return {
    id: String(made.request.id),
    itemId: String(made.request.items[0].id),
    product: String(product.id),
    productCode: String(product.productCode),
    name,
  };
}

/** Accepted by the warehouse — every unit onto `rack` (with a door charge when `cost` is given). */
const accept = (warehouseId: string, r: Raised, count: number, rack: string, cost = 0) =>
  asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: warehouseId,
    requestId: r.id,
    ...(cost > 0 ? { warehouseAdditionalCost: cost, warehouseAdditionalCostNote: `courier at the door ${SUFFIX}` } : {}),
    lines: [{ itemId: r.itemId, receivedCount: count, placements: [{ placementId: rack, quantity: count }] }],
  });

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

/** The payer's proof, uploaded and shared with the creditor (a-payment-must-carry-proof). */
async function proof(ownerTeam: string, shareWith: string): Promise<string> {
  const bytes = Buffer.from(PNG, "base64");
  const requested = await asRoot("document.v1.DocumentService/RequestUpload", {
    teamId: ownerTeam,
    filename: "transfer.png",
    contentType: "image/png",
    sizeBytes: String(bytes.length),
    resourceType: "DOCUMENT_RESOURCE_TYPE_PAYMENT_PROOF",
  });
  const put = await fetch(requested.uploadUrl, { method: requested.method, headers: requested.headers ?? {}, body: bytes });
  expect(put.status).toBeLessThan(300);
  const confirmed = await asRoot("document.v1.DocumentService/ConfirmUpload", { uploadToken: requested.uploadToken });
  await asRoot("document.v1.DocumentService/ShareDocument", { teamId: ownerTeam, documentId: confirmed.document.id, withTeamId: shareWith });

  return String(confirmed.document.id);
}

const shop = async (teamId: string, tag: string) =>
  String(
    (
      await asRoot("selling.v1.ShopService/ShopCreate", {
        teamId,
        name: `E2E Melati ${tag} ${SUFFIX}`,
        shopCode: `GM${tag}${DIGITS}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );

/** A given's team on one side, its BCA opened 40 days ago (operational). */
async function base(g: number, side: Side, opening = BIG): Promise<{ team: string; bca: string }> {
  const at = `${g}${side}`;
  const teamId = (ground.teams[at] = await team(String(g), side));
  const bca = (ground.bca[at] = await account(teamId, at, "bca", opening, day(40)));

  return { team: teamId, bca };
}

async function seed(browser: Browser) {
  const d = today();
  ground.category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E Account Report ${SUFFIX}` })).category.id);
  // The warehouses: A holds givens 13–14's stock, B takes 13's transfer, R takes givens 10–11's restocks.
  ground.teams.wa = await team("13", "W", []);
  ground.teams.wb = await team("14", "W", []);
  ground.teams.wr = await team("10", "W", []);
  ground.rackA = String((await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.teams.wa, code: `gr-${DIGITS}-a`, name: `gr-${DIGITS}-a` })).rack.id);

  // GIVEN 5 — BCA opened today; 6 — counted Rp 10.000 short; 7 — capital in.
  for (const side of C5.sides) {
    const at = `5${side}`;
    ground.teams[at] = await team("5", side);
    ground.bca[at] = await account(ground.teams[at]!, at, "bca", OPENING, d);
  }
  for (const side of C6.sides) {
    const g = await base(6, side, OPENING);
    await reconcile(g.team, g.bca, OPENING - 10_000, d);
  }
  for (const side of C7.sides) {
    const g = await base(7, side, OPENING);
    await capital(g.team, g.bca, "IN", 2_000_000, d);
  }

  // GIVENS 8, 12, 15, 16 — typed on Biaya.
  const g8 = await base(8, "S");
  await expense(g8.team, g8.bca, "EXPENSE_KIND_OTHER", "EXPENSE_TYPE_PRIVE", 200_000, d);
  const g12 = await base(12, "S");
  await expense(g12.team, g12.bca, "EXPENSE_KIND_OPERATIONAL", "EXPENSE_TYPE_ELECTRICITY", 200_000, d);
  const g15 = await base(15, "S");
  await expense(g15.team, g15.bca, "EXPENSE_KIND_ADS", "EXPENSE_TYPE_ADS_MARKETPLACE", 150_000, d, await shop(g15.team, "15"));
  const g16 = await base(16, "S");
  await expense(g16.team, g16.bca, "EXPENSE_KIND_OTHER", "EXPENSE_TYPE_OTHER_IN", 100_000, d);

  // GIVEN 9 — shop Melati withdraws into BCA; the statement imported through the dialog by the team's owner.
  const g9 = await base(9, "S", OPENING);
  const melati9 = await shop(g9.team, "9");
  // Root first (the first grant is the shop's primary CS), then the owner who imports.
  await asRoot("selling.v1.ShopService/ShopUserAdd", { teamId: g9.team, shopId: melati9, userId: ROOT_USER_ID });
  await asRoot("selling.v1.ShopService/ShopUserAdd", { teamId: g9.team, shopId: melati9, userId: users[username("9", "so")] });
  await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountShopSet", { teamId: g9.team, shopId: melati9, accountId: g9.bca });

  // GIVEN 10 — a restock paid from BCA; 11 — per role a team and a restock its test cancels.
  const g10 = await base(10, "S");
  await raise(g10.team, ground.teams.wr, g10.bca, "10");
  for (const r of SELLING) {
    const at = `11-${r.key}`;
    ground.teams[at] = await team(at, "S", [r]);
    ground.bca[at] = await account(ground.teams[at]!, `11${r.key}`, "bca", BIG, day(40));
    ground.restocks[at] = await raise(ground.teams[at]!, ground.teams.wr, ground.bca[at]!, `11${r.key}`);
  }

  // GIVENS 13, 14 — stock at warehouse A (paid from another account of the team), then the courier from BCA.
  const g13 = await base(13, "S");
  const r13 = await account(g13.team, "13SR", "bca", BIG, day(40));
  const stock13 = await raise(g13.team, ground.teams.wa, r13, "13", 5, 100_000);
  await accept(ground.teams.wa, stock13, 5, ground.rackA);
  await asRoot("inventory.v1.WarehouseTransferService/WarehouseTransferCreate", {
    teamId: g13.team,
    fromWarehouseId: ground.teams.wa,
    toWarehouseId: ground.teams.wb,
    lines: [{ productId: stock13.product, count: "1" }],
    shipmentCost: 75_000,
    financeAccountId: g13.bca,
  });
  const g14 = await base(14, "S");
  const r14 = await account(g14.team, "14SR", "bca", BIG, day(40));
  const stock14 = await raise(g14.team, ground.teams.wa, r14, "14", 5, 100_000);
  await accept(ground.teams.wa, stock14, 5, ground.rackA);
  const channels = await asRoot("shipment.v1.ShipmentChannelService/ShipmentChannelList", {
    dataRequest: ["SHIPMENT_CHANNEL_LIST_DATA_TYPE_CHANNEL"],
    page: { page: 1, limit: 100 },
  });
  const map = (channels.items as { channel?: { mapData: Record<string, { code: string }> } }[]).find((i) => i.channel)?.channel?.mapData;
  const jne = Object.entries(map ?? {}).find(([, c]) => c.code === "jne")?.[0] ?? "";
  expect(jne, "the seeded jne courier").toBeTruthy();
  await asRoot("inventory.v1.CustomShipmentService/CustomShipmentCreate", {
    teamId: g14.team,
    kind: "CUSTOM_SHIPMENT_KIND_SAMPLE",
    warehouseId: ground.teams.wa,
    lines: [{ productId: stock14.product, quantity: "1" }],
    recipient: { name: `Sari Laporan ${SUFFIX}`, phone: "081298765432", address: "Jl. Kenanga 3, Bandung" },
    shipmentChannelId: jne,
    payer: "CUSTOM_SHIPMENT_PAYER_TEAM",
    financeAccountId: g14.bca,
    shippingCost: 60_000,
    idempotencyKey: `e2e-report-14-${SUFFIX}`,
  });

  // GIVEN 17 — the selling team owes its warehouse a courier charge, pays it from BCA, the warehouse accepts it.
  const s17 = await base(17, "S");
  const w17 = await base(17, "W", OPENING);
  ground.rack17 = String((await asRoot("inventory.v1.RackService/RackCreate", { teamId: w17.team, code: `gr-${DIGITS}-17`, name: `gr-${DIGITS}-17` })).rack.id);
  const r17 = await account(s17.team, "17SR", "bca", BIG, day(40));
  const stock17 = await raise(s17.team, w17.team, r17, "17");
  const a = (await accept(w17.team, stock17, 10, ground.rack17, PAYMENT)).request;
  const acceptedAt = new Date(Number(a.acceptedAtUnix) * 1000);
  await push("liability-restock-accepted", "warehouse.events.v1.RestockAccepted", {
    eventId: `restock-accepted:${a.id}`,
    occurredAt: acceptedAt.toISOString(),
    aggregateId: `restock:${a.id}`,
    restockAccepted: {
      restockId: a.id,
      teamId: a.requestingTeamId,
      warehouseId: a.warehouseId,
      acceptedOn: acceptedAt.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
      acceptedAtUnix: a.acceptedAtUnix,
      warehouseAdditionalCost: a.warehouseAdditionalCost,
      warehouseAdditionalCostNote: a.warehouseAdditionalCostNote,
      actorId: a.acceptedByUserId,
    },
  });
  await expect
    .poll(async () => num((await asRoot("liability.v1.LiabilityService/LiabilityPositionList", { teamId: s17.team, page: { page: 1, limit: 50 } })).totalPayable), {
      timeout: 30_000,
      message: "S17 owes W17 the courier's charge",
    })
    .toBe(PAYMENT);
  const recorded = await asRoot("liability.v1.LiabilityPaymentService/LiabilityPaymentRecord", {
    teamId: s17.team,
    creditorTeamId: w17.team,
    amount: String(PAYMENT),
    note: `E2E paying the courier ${SUFFIX}`,
    documentIds: [await proof(s17.team, w17.team)],
    fromAccountId: s17.bca,
  });
  const p = (
    await asRoot("liability.v1.LiabilityPaymentService/LiabilityPaymentConfirm", {
      teamId: w17.team,
      paymentId: recorded.payment.id,
      toAccountId: w17.bca,
    })
  ).payment;
  await push("financial-account-team-payment", "warehouse.events.v1.LiabilityPaymentAccepted", {
    eventId: `liability-payment-accepted:${p.id}`,
    occurredAt: new Date(Number(p.confirmedAtUnix) * 1000).toISOString(),
    aggregateId: `liability-payment:${p.id}`,
    liabilityPaymentAccepted: {
      paymentId: p.id,
      payerTeamId: p.payerTeamId,
      creditorTeamId: p.creditorTeamId,
      amount: p.amount,
      fromAccountId: p.fromAccountId,
      toAccountId: p.toAccountId,
      actorId: p.confirmedBy,
    },
  });

  // GIVEN 18 — shop Melati's withdrawal lands an unknown account, moved into the registered BCA TikTok.
  const s18 = (ground.teams["18S"] = await team("18", "S"));
  const melati18 = await shop(s18, "18");
  ground.tiktok18 = await account(s18, "18S", "bca", OPENING, day(40), `BCA TikTok 18S ${SUFFIX}`);
  await withdrawal(s18, melati18, UNKNOWN, d, "18S");
  const landed = await accountsOfShop(s18, melati18);
  expect(landed, "given 18: the unknown account the withdrawal made").toHaveLength(1);
  ground.unknown18 = landed[0]!;
  await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountIdentify", {
    teamId: s18,
    accountId: ground.unknown18,
    moveIntoAccountId: ground.tiktok18,
  });

  // GIVEN 9's import, by the team's owner through the dialog.
  const importer = await browser.newPage();
  await signInAs(importer, username("9", "so"), PASSWORD, g9.team);
  const dialog = await importThroughDialog(
    importer,
    melati9,
    shopeeStatement([{ kind: SHOPEE_WITHDRAWAL, description: `Penarikan Dana E2E GR ${SUFFIX}`, amount: -1_000_000 }]),
  );
  await expect(dialog.getByTestId("import-summary")).toBeVisible({ timeout: 45_000 });
  await expect(dialog.getByTestId("tally-posted-value")).toHaveText("1");
  await importer.close();

  // What a listener posts, waited for: every role then reads the settled figure.
  const today0 = d;
  const at = (key: string, field: string, want: number): [string, () => Promise<number>, number] => [
    `given ${key} ${field}`,
    () => figure(ground.teams[key]!, ground.bca[key]!, field, today0, today0),
    want,
  ];
  const waits: [string, () => Promise<number>, number][] = [
    at("8S", "capital", -200_000),
    at("12S", "expense", -200_000),
    at("15S", "adsExpense", -150_000),
    at("16S", "moneyIn", 100_000),
    at("9S", "withdrawal", 1_000_000),
    at("10S", "restock", -RESTOCK),
    ...SELLING.map((r) => at(`11-${r.key}`, "restock", -RESTOCK)),
    at("13S", "expense", -75_000),
    at("14S", "expense", -60_000),
    at("17S", "teamPayment", -PAYMENT),
    at("17W", "teamPayment", PAYMENT),
    [`given 18 transfer in`, () => figure(s18, ground.tiktok18, "transfer", today0, today0), UNKNOWN],
  ];
  for (const [what, read, want] of waits) await posted(what, read, want);
}

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(420_000);
  await seed(browser);
});

const rolesOf = (sides: Side[]): Role[] => sides.flatMap((s): Role[] => (s === "S" ? [...SELLING] : [...WAREHOUSE]));
const whoOf = (sides: Side[]) => (sides.length === 2 ? "selling:all · warehouse:all" : "selling:all");

// ── 5–10, 12–17 · one movement, read in its column ───────────────────────────────────────────────────────────────────

for (const c of COLUMNS) {
  test.describe(`${whoOf(c.sides)} ${WANTS} (${c.case})`, () => {
    for (const r of rolesOf(c.sides)) {
      test(`${r.given} open account report`, async ({ page }) => {
        const side = sideOf(r);
        const key = `${c.g}${side}`;
        const want = typeof c.want === "number" ? c.want : c.want[side];
        const d = today();
        await sign(page, String(c.g), r, ground.teams[key]!);
        await openReport(page, String(c.g), r);

        await test.step(c.then, async () => {
          await expect.soft(await cell(page, d, c.column)).toHaveText(typeCell(want));
          if (c.notIn) await expect.soft(await cell(page, d, c.notIn)).toHaveText("—");
          // The same figure on BCA alone — the account the given names.
          await pickAccount(page, ground.bca[key]!);
          await expect.soft(await cell(page, d, c.column)).toHaveText(typeCell(want));
          if (c.notIn) await expect.soft(await cell(page, d, c.notIn)).toHaveText("—");
        });
      });
    }
  });
}

// ── 11 · a restock cancelled, the money returned ─────────────────────────────────────────────────────────────────────

test.describe(`selling:all ${WANTS} (${G11.case})`, () => {
  for (const r of SELLING) {
    test(`${r.given} open account report`, async ({ page }) => {
      const at = `11-${r.key}`;
      const d = today();
      await sign(page, at, r, ground.teams[at]!);
      await openReport(page, at, r);
      const restock = await cell(page, d, COLUMN.restock);

      await test.step("regression: before the cancel, today's Restock holds the payment", async () => {
        await expect.soft(restock).toHaveText(typeCell(-RESTOCK));
      });

      // The given — cancelled, the money returned (root, as the seller's manager would).
      await asRoot("inventory.v1.RestockRequestService/RestockRequestCancel", {
        teamId: ground.teams[at],
        requestId: ground.restocks[at]!.id,
        moneyReturned: true,
      });
      await posted(`given ${at} refund`, () => figure(ground.teams[at]!, ground.bca[at]!, "restock", d, d), 0);
      await openReport(page, at, r);

      await test.step(G11.then, async () => {
        // The Rp 300.000 came back INTO the Restock column the same day: −Rp 300.000 → nothing, the day nets to Rp 0.
        await expect.soft(await cell(page, d, COLUMN.restock)).toHaveText("—");
        await expect.soft(await cell(page, d, COLUMN.change)).toHaveText(signed(0));
        await expect.soft(await cell(page, d, COLUMN.close)).toHaveText(`Rp ${BIG.toLocaleString("id-ID")}`);
        // …and not in another column.
        for (const other of [COLUMN.expense, COLUMN.moneyIn, COLUMN.adjustment]) {
          await expect.soft(await cell(page, d, other)).toHaveText("—");
        }
      });
    });
  }
});

// ── 18 · the unknown account moved into BCA TikTok ───────────────────────────────────────────────────────────────────

test.describe(`selling:all ${WANTS} (${G18.case})`, () => {
  for (const r of SELLING) {
    test(`${r.given} open account report`, async ({ page }) => {
      const d = today();
      await sign(page, "18", r, ground.teams["18S"]!);
      await openReport(page, "18", r);

      await test.step(G18.then, async () => {
        // The whole team: both accounts are its own — the move nets to nothing; the withdrawal is the day's money.
        await expect.soft(await cell(page, d, COLUMN.transfer)).toHaveText("—");
        await expect.soft(await cell(page, d, COLUMN.withdrawal)).toHaveText(typeCell(UNKNOWN));
        // Out of the unknown account (archived at zero, still offered)…
        await pickAccount(page, ground.unknown18);
        await expect.soft(await cell(page, d, COLUMN.transfer)).toHaveText(typeCell(-UNKNOWN));
        await expect.soft(await cell(page, d, COLUMN.withdrawal)).toHaveText(typeCell(UNKNOWN));
        await expect.soft(page.getByTestId("account-report-close-value")).toHaveText("Rp 0");
        // …and into BCA TikTok.
        await pickAccount(page, ground.tiktok18);
        await expect.soft(await cell(page, d, COLUMN.transfer)).toHaveText(typeCell(UNKNOWN));
        await expect.soft(page.getByTestId("account-report-close-value")).toHaveText(`Rp ${(OPENING + UNKNOWN).toLocaleString("id-ID")}`);
      });
    });
  }
});
