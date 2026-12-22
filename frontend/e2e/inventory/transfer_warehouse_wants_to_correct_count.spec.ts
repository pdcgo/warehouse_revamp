import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, login, signInAs, today } from "../shared/metric_ground";

// warehouse:owner · warehouse:admin wants to correct a received count — the checks behind
// docs/acceptances/inventory/warehouse_transfer.md, section *receive*, given 34 (when *correct received count
// transfer*), and section *corrected count on the list*, given 39 (the same when, read on B's transfer list). The
// given names warehouse:owner and warehouse:admin (the receiving warehouse's Owner or Admin corrects,
// the-warehouse-corrects-a-wrong-stock-in-alone; staff is refused, so it has no row); it runs as ONE sample role,
// warehouse:owner (decision e2e-tests-one-role, #445 realign — who may act is the Go acceptance tests' job), signed in
// as a person of that role in warehouse B, correcting as a person does: the transfer's page › Correct Received Count →
// the form (the real count; units out come off the rack holding them, which the form picks) → a reason → Save
// Correction → the confirm (the-received-count-prototype-is-accepted).
// restock_warehouse_wants_to_correct_count.spec.ts is the restock's twin; restock_warehouse_wants_to_correct_received_count.spec.ts the
// end-to-end regression (a transfer typed one SHORT, corrected up).
//
// Business rules (docs/business/inventory/adjustment_decision.md):
// - the-warehouse-corrects-a-wrong-stock-in-alone — B's Owner or Admin, a required reason, posted at once.
// - a-stock-in-correction-keeps-the-batch-price — a count typed too HIGH: the phantom units leave B's batch of the line
//   and are missing at the door, *Missing (correction)*.
// - a-wrong-stock-in-is-a-received-count-correction — the history row *Received count corrected · 5 → 4*, with the
//   reason and who.
// - a-received-count-correction-counts-on-its-own-day — Transfer's *received* moves on the correction's day, signed:
//   accepted and corrected today, the day's received reads 5 − 1 = 4.
//
// GROUND (beforeAll, as root, through the API from the test runner): a selling team S and an operational account paying
// its restock; warehouse A with a rack; warehouse B with a person per role and one rack, B1. Per role a product of S's,
// 5 restocked onto A's rack at Rp 10.000; a transfer of the 5 A → B, processed and shipped by A, set arrived by B and
// ACCEPTED by B as 5 onto B1 — the box really held 4.
//   34  the role corrects 5 → 4 with a reason.
//       then: arrived count 4 — the transfer's line reads Arrived 4, *corrected from 5*; the role's own
//             WarehouseTransferDetail says arrived 4.
//       then: ready stock at warehouse B decreases by 1 — 5 → 4, as the role reads it (ProductStockSummary and the
//             product's page On hand), and B1's page 5 → 4.
//       then: correction and its reason shown on the transfer — the trail's ONE correction row *Received count
//             corrected · 5 → 4*, *1 Missing (correction)*, the reason and the role's person; the line's Missing
//             *1 (correction)*; the role's own detail carries the correction with its reason.
//       then: received adjusted in transfer analytic metric — Analytic › Transfer by product (`&product=<id>`), read by
//             the role: received 5 before the correction, 4 after.
//   39  its own product and transfer — 10 A → B, accepted by B as 10 of 10 onto B1 (nothing missing at the door) —
//       corrected 10 → 8 on the transfer's page (the list keeps the correction itself off its rows,
//       the-received-count-prototype-is-accepted).
//       then: missing items shown on its row — B's list, Masuk (`/inventories/transfer?direction=incoming`): the
//             transfer's row has no *missing* badge before; after the correction `transfer-missing-<id>` reads
//             *2 missing* — the door's 0 + the line's missing_by_correction, which WarehouseTransferList fills since
//             #480 (a-wrong-stock-in-is-a-received-count-correction; restock.md 86 is the restock list's twin).

test.use({ timezoneId: "Asia/Jakarta" });

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-transfer-correct-1";

const GIVEN = "warehouse owner · admin wants to correct a received count";
const WHEN = "correct received count transfer";
const C34 = "warehouse B · status: accepted · counted 5 · really 4 · reason";
const C39 = "Warehouse 2 · status: accepted · all arrived: 10 of 10 · received count too high: 8 · Product 1 · reason";

// ONE sample role (decision e2e-tests-one-role, #445 realign) — who may act is the Go acceptance tests' job.
const WAREHOUSE = [{ given: "warehouse:owner", role: "ROLE_WAREHOUSE_OWNER", key: "o" }] as const;
type Role = (typeof WAREHOUSE)[number];

const PRICE = 10_000;
const COUNTED = 5;
const REALLY = 4;

const WH = {
  a: { name: `E2E Transfer Correct A ${SUFFIX}`, code: `XCWA${SUFFIX}` },
  b: { name: `E2E Transfer Correct B ${SUFFIX}`, code: `XCWB${SUFFIX}` },
};
const RACK_A = `xca-r-${SUFFIX}`;
const RACK_B1 = `xcb1-r-${SUFFIX}`;
const username = (r: Role) => `xcc${r.key}${SUFFIX}`;
const personName = (r: Role) => `Transfer Correct ${r.key} ${SUFFIX}`;
const reason = (r: Role) => `dihitung ulang di rak, isi kardus 4 ${r.key} ${SUFFIX}`;

interface Product {
  id: string;
  code: string;
  name: string;
}

interface Leg {
  transfer: string;
  item: string;
}

const ground = {
  seller: "",
  whA: "",
  whB: "",
  rackA: "",
  rackB1: "",
  account: "",
  category: "",
  r: {} as Record<string, { p: Product; t: Leg }>,
};

const T = "inventory.v1.WarehouseTransferService/";

// A call that may be refused — its status and JSON, never a throw.
async function send(token: string, method: string, body: unknown) {
  const res = await fetch(`${API_URL}/warehouse.${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> };
}

async function team(name: string, code: string, type: string): Promise<string> {
  return String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);
}

test.describe.configure({ timeout: 150_000 });

test.beforeAll(async () => {
  test.setTimeout(240_000);

  ground.seller = await team(`E2E Transfer Correct Seller ${SUFFIX}`, `XCSL${SUFFIX}`, "TEAM_TYPE_SELLING");
  ground.whA = await team(WH.a.name, WH.a.code, "TEAM_TYPE_WAREHOUSE");
  ground.whB = await team(WH.b.name, WH.b.code, "TEAM_TYPE_WAREHOUSE");
  for (const r of WAREHOUSE) {
    await asRoot("user.v1.UserService/CreateUser", {
      teamId: ground.whB,
      username: username(r),
      password: PASSWORD,
      name: personName(r),
      role: r.role,
    });
  }
  const rack = async (teamId: string, code: string) =>
    String((await asRoot("inventory.v1.RackService/RackCreate", { teamId, code, name: code })).rack.id);
  ground.rackA = await rack(ground.whA, RACK_A);
  ground.rackB1 = await rack(ground.whB, RACK_B1);
  ground.category = String(
    (await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E Transfer Correct ${SUFFIX}` })).category.id,
  );

  // The account that pays the restock — any active account pays (any-active-account-pays).
  ground.account = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.seller,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E transfer correct restock ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-XCC-R-${SUFFIX}`,
        openingBalance: 10_000_000,
        openingOn: today(),
      })
    ).account.id,
  );

  // Per role: a product of S's, 5 restocked onto A's rack.
  const products: Record<string, Product> = {};
  for (const r of WAREHOUSE) {
    const tag = `22${r.key.toUpperCase()}`;
    const name = `Kaos Koreksi ${tag} ${SUFFIX}`;
    const made = (
      await asRoot("product.v1.ProductService/ProductCreate", {
        teamId: ground.seller,
        productCodePart: `C${tag}${SUFFIX}`,
        name,
        categoryId: ground.category,
      })
    ).product;
    products[r.key] = { id: String(made.id), code: made.productCode, name };
  }
  const restock = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.seller,
    warehouseId: ground.whA,
    financeAccountId: ground.account,
    items: WAREHOUSE.map((r) => {
      const p = products[r.key]!;

      return { productId: p.id, productCode: p.code, name: p.name, count: COUNTED, total: COUNTED * PRICE };
    }),
  });
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.whA,
    requestId: restock.request.id,
    lines: (restock.request.items as { id: string; count: string }[]).map((i) => ({
      itemId: i.id,
      receivedCount: i.count,
      placements: [{ placementId: ground.rackA, quantity: String(i.count) }],
    })),
  });

  // The GIVEN — per role, a transfer of the 5 A → B: processed and shipped by A (own vehicle — Ship asks for no
  // courier), set arrived by B, then accepted by B as 5 onto B1 (counted 5 — the box really held 4).
  for (const r of WAREHOUSE) {
    const p = products[r.key]!;
    const made = await asRoot(`${T}WarehouseTransferCreate`, {
      teamId: ground.seller,
      fromWarehouseId: ground.whA,
      toWarehouseId: ground.whB,
      lines: [{ productId: p.id, count: String(COUNTED) }],
    });
    const transfer = String(made.transfer.id);
    const item = String(made.transfer.items[0].id);
    await asRoot(`${T}WarehouseTransferProcess`, { teamId: ground.whA, transferId: transfer });
    await asRoot(`${T}WarehouseTransferShip`, { teamId: ground.whA, transferId: transfer });
    await asRoot(`${T}WarehouseTransferArrive`, { teamId: ground.whB, transferId: transfer });
    await asRoot(`${T}WarehouseTransferAccept`, {
      teamId: ground.whB,
      transferId: transfer,
      lines: [{ itemId: item, arrivedCount: String(COUNTED), placements: [{ placementId: ground.rackB1, quantity: String(COUNTED) }] }],
    });
    ground.r[r.key] = { p, t: { transfer, item } };
  }
});

// ── the WHEN ────────────────────────────────────────────────────────────────────────────────────────────────────────

async function openTransfer(page: Page, transfer: string) {
  await page.goto(`/inventories/transfer/${transfer}`);
  await expect(page.getByTestId("transfer-detail-page")).toBeVisible();
  await expect(page.getByTestId("transfer-detail-title")).toContainText(`#${transfer}`);
  await expect(page.getByTestId("transfer-detail-status")).toHaveText("Accepted");
}

// From the transfer's page: Correct Received Count → the form — the real count (units out come off B1, which the form
// picks as the one rack holding the batch), the reason — Save Correction, the confirm; the answer must be a 200.
// `counted` is what the line was sent and accepted as (given 34: 5, given 39: 10).
async function correctIt(page: Page, g: Leg, real: number, why: string, counted: number = COUNTED) {
  await page.getByTestId(`transfer-action-correct-count-${g.transfer}`).click();
  const form = page.getByTestId("rc-dialog");
  await expect(form).toBeVisible();
  // a-received-count-line-reads-product-batch-then-the-count: the line's figures are four, each its name then its number
  // on a pill (was "Sent 5 · Received 5") — each number read from its own pill.
  const figures: [string, string, number][] = [
    ["ceiling", "Sent", counted],
    ["received", "Received", counted],
    ["broken", "Broken", 0],
    ["missing", "Missing", 0],
  ];
  for (const [key, label, value] of figures) {
    await expect(form.getByTestId(`rc-line-${g.item}-${key}`)).toContainText(label);
    await expect(form.getByTestId(`rc-line-${g.item}-${key}-value`)).toHaveText(String(value));
  }

  const box = form.getByTestId(`rc-line-${g.item}-real`);
  await box.fill(String(real));
  await expect(box).toHaveValue(String(real));
  // The units out, a card under the line (same decision): Missing (correction) and its pcs (was "1 Missing (correction)").
  await expect(form.getByTestId(`rc-line-${g.item}-effect`)).toContainText("Missing (correction)");
  await expect(form.getByTestId(`rc-line-${g.item}-effect-pcs`)).toHaveText(`${counted - real} pcs`);
  await expect(form.getByTestId(`rc-line-${g.item}-from`)).toContainText(RACK_B1);
  await form.getByTestId("rc-reason").fill(why);

  await expect(page.getByTestId("rc-save")).toBeEnabled();
  const saved = page.waitForResponse((res) => res.url().endsWith(`/warehouse.${T}WarehouseTransferReceivedCountCorrect`));
  await page.getByTestId("rc-save").click();
  await page.getByRole("alertdialog").getByTestId("confirm-action").click();
  const res = await saved;
  expect(res.status(), `WarehouseTransferReceivedCountCorrect: ${await res.text()}`).toBe(200);
  await expect(form).toBeHidden();
}

// ── the reads ───────────────────────────────────────────────────────────────────────────────────────────────────────

async function detail(token: string, transfer: string) {
  const res = await send(token, `${T}WarehouseTransferDetail`, { teamId: ground.whB, transferId: transfer });
  expect(res.status, JSON.stringify(res.json)).toBe(200);

  return res.json.transfer as Record<string, any>;
}

// The product's READY units at B, as the role reads them: the server (ProductStockSummary) and the product's page.
async function readyAtB(page: Page, token: string, p: Product, ready: number) {
  const res = await send(token, "inventory.v1.InventoryService/ProductStockSummary", { teamId: ground.whB, productId: p.id });
  expect(res.status, JSON.stringify(res.json)).toBe(200);
  expect(Number(res.json.readyQty ?? 0)).toBe(ready);

  await page.goto(`/inventories/products/${p.id}`);
  await expect(page.getByTestId("warehouse-product-page")).toBeVisible();
  await expect(page.getByTestId("warehouse-product-onhand")).toHaveText(new RegExp(`(^|\\D)${ready}$`));
}

// What B1 says it holds of the product, on its own page.
async function onB1(page: Page, p: Product, units: number) {
  await page.goto(`/inventories/racks/${ground.rackB1}`);
  await expect(page.getByTestId("rack-detail-stock").getByTestId(`rack-stock-onhand-${p.id}`)).toHaveText(String(units));
}

// An Analytic cell, re-read until it lands (the fold answers after the write).
async function lands(page: Page, url: string, testId: string, want: string) {
  await expect(async () => {
    await page.goto(url);
    await expect(page.getByTestId(testId)).toHaveText(want, { timeout: 3_000 });
  }).toPass({ timeout: 45_000 });
}

// ── 34 · accepted, counted 5, really 4, a reason ───────────────────────────────────────────────────────────────────

test.describe(`${GIVEN} (${C34})`, () => {
  for (const r of WAREHOUSE) {
    test(`${r.given} ${WHEN} (${C34})`, async ({ page }) => {
      const g = ground.r[r.key]!;
      const p = g.p;
      const why = reason(r);
      const token = await login(username(r), PASSWORD);
      const metric = `/analytic?g=product&m=metrics/inventory/transfer&r=7d&product=${p.id}`;

      // The given, as the role reads it: the transfer accepted as 5, all 5 ready at B on B1, received 5 today, no
      // correction yet.
      await signInAs(page, username(r), PASSWORD, ground.whB);
      await readyAtB(page, token, p, COUNTED);
      await onB1(page, p, COUNTED);
      await lands(page, metric, `analytic-cell-${p.id}-received_count`, String(COUNTED));
      await openTransfer(page, g.t.transfer);
      await expect(page.getByTestId("transfer-detail-side")).toHaveText("Incoming");
      await expect(page.getByTestId(`transfer-line-${g.t.item}-arrived`)).toHaveText(String(COUNTED));
      await expect(page.locator('[data-kind="correction"]')).toHaveCount(0);

      // THE WHEN — the real count 4, with a reason.
      await correctIt(page, g.t, REALLY, why);

      await test.step("then: arrived count 4", async () => {
        await openTransfer(page, g.t.transfer);
        await expect.soft(page.getByTestId(`transfer-line-${g.t.item}-arrived`)).toContainText(String(REALLY));
        await expect.soft(page.getByTestId(`transfer-line-${g.t.item}-arrived-was`)).toHaveText(`corrected from ${COUNTED}`);
        const t = await detail(token, g.t.transfer);
        const line = (t.items as Record<string, any>[]).find((i) => String(i.id) === g.t.item);
        expect.soft(String(line?.arrivedCount ?? "0"), JSON.stringify(t.items)).toBe(String(REALLY));
      });

      await test.step("then: ready stock at warehouse B decreases by 1", async () => {
        await readyAtB(page, token, p, REALLY);
        await onB1(page, p, REALLY);
      });

      await test.step("then: correction and its reason shown on the transfer", async () => {
        await openTransfer(page, g.t.transfer);
        const row = page.locator('[data-kind="correction"]');
        await expect.soft(row).toHaveCount(1);
        await expect.soft(row.locator('[data-testid$="-correction-title"]')).toHaveText(
          `Received count corrected · ${COUNTED} → ${REALLY}`,
        );
        await expect.soft(row.locator('[data-testid$="-correction-what"]')).toContainText(`${COUNTED - REALLY} Missing (correction)`);
        await expect.soft(row.locator('[data-testid$="-correction-reason"]')).toContainText(why);
        await expect.soft(row.locator('[data-testid$="-by"]')).toContainText(personName(r));
        await expect.soft(page.getByTestId(`transfer-line-${g.t.item}-missing`)).toHaveText(`${COUNTED - REALLY} (correction)`);

        const t = await detail(token, g.t.transfer);
        const corrections = (t.countCorrections ?? []) as Record<string, any>[];
        expect.soft(corrections, JSON.stringify(corrections)).toHaveLength(1);
        expect.soft(String(corrections[0]?.fromCount ?? "")).toBe(String(COUNTED));
        expect.soft(String(corrections[0]?.toCount ?? "")).toBe(String(REALLY));
        expect.soft(corrections[0]?.reason).toBe(why);
      });

      await test.step("then: received adjusted in transfer analytic metric", async () => {
        await lands(page, metric, `analytic-cell-${p.id}-received_count`, String(REALLY));
      });
    });
  }
});

// ── 39 · accepted 10 of 10, the count too high: really 8 — the row on B's transfer list ────────────────────────────────

// B's transfer list, Masuk — the transfer's row, as the role reads it on a fresh load.
async function incomingRow(page: Page, transfer: string) {
  const path = "/inventories/transfer?direction=incoming";
  await page.goto(path);
  await expect(page.getByTestId("transfers-table")).toBeVisible();
  await expect(page.getByTestId("transfer-direction-incoming")).toHaveAttribute("aria-selected", "true");
  const row = page.getByTestId(`transfer-row-${transfer}`);
  await expect(row).toBeVisible();

  return row;
}

test.describe(`warehouse:owner wants to correct a received count (${C39})`, () => {
  const r = WAREHOUSE[0];
  const SENT = 10;
  const REAL = 8;
  const g = {} as { p: Product; t: Leg };

  // Its own product (the case's Product 1), 10 restocked onto A's rack; a transfer of the 10 A → B, processed and
  // shipped by A, set arrived by B and accepted by B as 10 of 10 onto B1 — nothing missing at the door.
  test.beforeAll(async () => {
    test.setTimeout(120_000);
    const name = `Kaos Koreksi 39 ${SUFFIX}`;
    const made = (
      await asRoot("product.v1.ProductService/ProductCreate", {
        teamId: ground.seller,
        productCodePart: `C39${SUFFIX}`,
        name,
        categoryId: ground.category,
      })
    ).product;
    g.p = { id: String(made.id), code: made.productCode, name };
    const restock = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: ground.seller,
      warehouseId: ground.whA,
      financeAccountId: ground.account,
      items: [{ productId: g.p.id, productCode: g.p.code, name, count: SENT, total: SENT * PRICE }],
    });
    await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: ground.whA,
      requestId: restock.request.id,
      lines: (restock.request.items as { id: string; count: string }[]).map((i) => ({
        itemId: i.id,
        receivedCount: i.count,
        placements: [{ placementId: ground.rackA, quantity: String(i.count) }],
      })),
    });
    const sent = await asRoot(`${T}WarehouseTransferCreate`, {
      teamId: ground.seller,
      fromWarehouseId: ground.whA,
      toWarehouseId: ground.whB,
      lines: [{ productId: g.p.id, count: String(SENT) }],
    });
    g.t = { transfer: String(sent.transfer.id), item: String(sent.transfer.items[0].id) };
    await asRoot(`${T}WarehouseTransferProcess`, { teamId: ground.whA, transferId: g.t.transfer });
    await asRoot(`${T}WarehouseTransferShip`, { teamId: ground.whA, transferId: g.t.transfer });
    await asRoot(`${T}WarehouseTransferArrive`, { teamId: ground.whB, transferId: g.t.transfer });
    await asRoot(`${T}WarehouseTransferAccept`, {
      teamId: ground.whB,
      transferId: g.t.transfer,
      lines: [{ itemId: g.t.item, arrivedCount: String(SENT), placements: [{ placementId: ground.rackB1, quantity: String(SENT) }] }],
    });
  });

  test(`${r.given} ${WHEN} (${C39})`, async ({ page }) => {
    const why = `kardus berisi 8, bukan 10 ${r.key} ${SUFFIX}`;

    // The given, as the role reads it: on B's list the transfer's row is accepted 10 of 10 with nothing missing.
    await signInAs(page, username(r), PASSWORD, ground.whB);
    const before = await incomingRow(page, g.t.transfer);
    await expect(before.getByTestId(`transfer-missing-${g.t.transfer}`)).toHaveCount(0);

    // THE WHEN — on the transfer's page: the real count 8, with a reason.
    await openTransfer(page, g.t.transfer);
    await expect(page.getByTestId(`transfer-line-${g.t.item}-arrived`)).toHaveText(String(SENT));
    await correctIt(page, g.t, REAL, why, SENT);

    await test.step("then: missing items shown on its row", async () => {
      // B's list, read fresh (WarehouseTransferList, not a cache of the form's answer): the row's problem cell reads
      // *2 missing* — the door's 0 + the line's missing_by_correction.
      const row = await incomingRow(page, g.t.transfer);
      await expect.soft(row.getByTestId(`transfer-missing-${g.t.transfer}`)).toHaveText(`${SENT - REAL} missing`, { timeout: 10_000 });
      await expect.soft(row.getByTestId(`transfer-broken-${g.t.transfer}`)).toHaveCount(0);
    });
  });
});
