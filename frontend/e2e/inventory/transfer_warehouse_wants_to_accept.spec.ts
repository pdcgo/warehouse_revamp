import { expect, test } from "@playwright/test";
import type { Browser, Locator, Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, call, login, root, rupiah, signInAs, today } from "../shared/metric_ground";
import { pickRack } from "../shared/pickers";

// warehouse:all wants to count a transfer in — the checks behind docs/acceptances/inventory/warehouse_transfer.md,
// section *receive*, givens 17–21 (when *accept transfer*). The givens name warehouse:all; each runs as ONE sample
// role, warehouse:owner (decision e2e-tests-one-role, #445 realign — who may act is the Go acceptance tests' job), signed
// in as a person of that role in warehouse B, counting the box in as a
// person does: the transfer's page › Accept › the count page (/inventories/transfer/<id>/accept: what arrived, how many
// are broken, the notes, the rack the good units go on, the courier's charge) › Accept › the confirm's Accept.
// terima-transfer-is-the-restocks-accept-page (docs/technical/frontend/warehouse_transfer_decision.md, #489): the count
// page IS the restock's accept body (features/receiving/ReceiveBoxView), so its ids are the restock's, keyed by the
// PRODUCT — accept-line-<pid>, accept-received-<pid>, accept-broken-<pid>, the problem blocks' dialogs,
// accept-placement-<pid>-0, the COD dialog — and restock_warehouse_wants_to_accept.spec.ts drives the same page. A
// transfer's line takes no expiry and shows no worth beside a problem (features/receiving/source.ts).
// transfer_warehouse_wants_to_arrive.spec.ts is the step before; transfer_wants_to_move_stock.spec.ts the transfer's end-to-end regression.
//
// Business rules (docs/business/inventory/warehouse_transfer_decision.md):
// - the-team-opens-the-sender-ships-the-receiver-accepts / a-transfer-has-seven-statuses — B accepts from `shipped`
//   (a box opened and counted on arrival is signed and accepted as one act) or from `arrived`.
// - the-transfer-is-where-goods-in-transit-are — the units are in transit until B accepts; the accept ends it.
// - the-receiver-mints-one-batch-per-source-batch — B mints one batch per source batch with good units, copying its
//   price, expiry and supplier; a-transfer-never-changes-a-units-price — neither of the trip's costs enters it.
// - broken-and-missing-at-the-door-are-problem-rows, a-transfer-problem-row-carries-a-note — missing = sent − arrived,
//   broken typed, each a row with its note; the-selling-team-bears-broken-missing-and-lost — their value (from the
//   newest layer, the-system-fills-a-transfers-prices) is the selling team's loss, shown to the team only
//   (a-warehouse-sees-no-seller-money).
// - the-on-site-charge-is-paid-by-b-at-accept, balance-posts-the-transfers-on-site-debt-from-the-event — the charge is
//   saved on the transfer; the selling team's debt to B is posted from *Warehouse Transfer Accepted* (so POLLED).
// - a-transfer-counts-each-side-on-its-own-day — RECEIVED (the good units) under B on the accept day, read by B.
// A then the selling team reads (in transit, its loss, its debt) is read by S's owner — a warehouse reads no seller
// money, and liability is no staff read.
//
// GROUND (beforeAll, as root, through the API from the test runner): a selling team S with a selling:owner, two
// suppliers X and Y of S's and an operational account paying the restocks; warehouse A with a rack; warehouse B with a
// person per role and two racks, B1 and B2. Per role five products of S's, one per given, on A's rack at Rp 10.000
// from supplier X expiring 31 Mar 2027 (given 21's product also 3 more, a later restock, at Rp 12.000 from Y expiring
// 30 Jun 2027); givens 17 and 19's products also 2 on B1 already (Rp 9.000, no supplier) — so "increases" reads a held
// figure. Every transfer A → B, no shipping cost, processed and shipped by A; all but given 18's set arrived by B.
//   17  2 of 3 sent (the third on a control transfer left shipped, so in transit has something left to show);
//       counted 2 arrived, put away on B2.
//       then: status accepted — the page's status Accepted, the role's own WarehouseTransferDetail, and the trail's step
//             Arrived → Accepted by the role's person.
//       then: ready stock of 1 product at warehouse B increases — 2 → 4, as the role reads it (ProductStockSummary, the
//             product's page On hand) and as S's owner reads it (Products under B's lens, Ready).
//       then: units on the rack they were put away on — B2's page holds 2 of it, B1 still 2, and the transfer's line says
//             Put away <B2> × 2.
//       then: batch at warehouse B with warehouse A's price, expiry and supplier — the one new batch in the role's own
//             BatchList carries the source's unit cost, expiry and supplier; its page shows Rp 10.000, 31 Mar 2027, 2.
//       then: in transit on the products page decreases — S's Products: In transit 3 pcs (Rp 30.000) → 1 pcs (Rp 10.000).
//       then: received recorded in transfer analytic metric — Analytic › Transfer by product, read by the role:
//             received 2.
//   18  1 sent, left SHIPPED; the role accepts it straight away.
//       then: status accepted, without signing for the box first — Accepted, and the trail holds no Arrived step: its
//             accept step runs Shipped → Accepted, by the role's person.
//   19  4 sent; counted 3 arrived, 1 broken (so 1 missing), a note on each, the 2 good units on B2.
//       then: broken and missing rows, with their notes — the line reads Arrived 3 · Broken 1 · Missing 1 with both
//             notes, and the role's own detail holds a BROKEN and a MISSING row of 1, each with its note.
//       then: broken or missing value shown as the team's loss — S's owner: *Broken or missing: Rp 20.000 — your team's
//             loss* and *2 units broken or missing*; B's page draws no loss.
//       then: ready stock at warehouse B increases by the good units only — 2 → 4 (not 5, not 6).
//   20  1 sent, arrived; counted in whole, a courier's charge of Rp 15.000 at B's door with its note.
//       then: courier charge shown on the transfer — *Courier's charge at the door* Rp 15.000 and the note, on B's page
//             and on S's, and in the role's own detail.
//       then: selling team's debt to warehouse B increases — S's pair with B (S's own LiabilityLogList) moves by
//             −Rp 15.000, and S's ledger with B holds *Courier on a transfer · transfer #N* Rp 15.000.
//   21  3 sent from two batches at A — 2 off the older at Rp 10.000, 1 off the newer at Rp 12.000; counted in whole.
//       then: 2 batches at warehouse B, each at its own price — two new batches in the role's own BatchList: 2 at
//             Rp 10.000 (X, March) and 1 at Rp 12.000 (Y, June); each batch's page shows its own unit cost.
//   26  (the doc's own given 26, in its words — C26, #563) 2 sent at Rp 10.000 from X expiring 31 Mar 2027, a product B
//       never held; arrived, counted in whole onto B2.
//       regression: B's Produk (WarehouseStockList) lists it at 0 BEFORE the count — the transfer's create linked it to
//             B (a-warehouses-product-list-is-its-links) — and its page /inventories/products/<id> opens, On hand 0.
//       then: status accepted — Accepted on the page and in the role's own WarehouseTransferDetail.
//       then: Product 1 listed on Warehouse 2's Produk with 2 on hand — B's Produk: the product's ONE row, On hand 2.

test.use({ timezoneId: "Asia/Jakarta" });

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-transfer-accept-1";

const GIVEN = "warehouse:all wants to count a transfer in";
const WHEN = "accept transfer";
const C17 = "warehouse B · status: arrived · 1 product · all arrived · put away on a rack · no courier charge";
const C18 = "warehouse B · status: shipped · all arrived";
const C19 = "warehouse B · status: arrived · 1 broken · 1 missing · notes";
const C20 = "warehouse B · status: arrived · courier charge at the door";
const C21 = "warehouse B · status: arrived · 1 product from 2 batches at warehouse A with different prices";
// Given 26 in the acceptance file's own words (warehouse_transfer.md, *receive*) — its case as acceptance_mark reads it:
// the <li>s joined by " · ", a <code> tag read as a space (hence "Supplier 1 , expiring").
const C26 =
  "Warehouse 2 · status: arrived · 2 of Product 1 sent at Rp 10.000 from Supplier 1 , expiring 31 Mar 2027 · all arrived · put away on Rack 3 · no courier charge";

// ONE sample role (decision e2e-tests-one-role, #445 realign) — who may act is the Go acceptance tests' job.
const WAREHOUSE = [{ given: "warehouse:owner", role: "ROLE_WAREHOUSE_OWNER", key: "o" }] as const;
type Role = (typeof WAREHOUSE)[number];

const OLD = { price: 10_000, expires: "2027-03-31" };
const NEW = { price: 12_000, expires: "2027-06-30" };
const PRICE_B = 9_000;
const HELD_B = 2;
const CHARGE = 15_000;
const CHARGE_NOTE = `ongkir tagih di pintu ${SUFFIX}`;
const BROKEN_NOTE = `kardus penyok ${SUFFIX}`;
const MISSING_NOTE = `tidak ada di kotak ${SUFFIX}`;

const WH = {
  a: { name: `E2E Transfer Accept A ${SUFFIX}`, code: `XAWA${SUFFIX}` },
  b: { name: `E2E Transfer Accept B ${SUFFIX}`, code: `XAWB${SUFFIX}` },
};
const RACK_A = `xaa-r-${SUFFIX}`;
const RACK_B1 = `xab1-r-${SUFFIX}`;
const RACK_B2 = `xab2-r-${SUFFIX}`;
const username = (r: Role) => `xta${r.key}${SUFFIX}`;
const personName = (r: Role) => `Transfer Accept ${r.key} ${SUFFIX}`;
const SELLER_OWNER = `xtaso${SUFFIX}`;

interface Product {
  id: string;
  code: string;
  name: string;
}

type Batch = {
  id?: string;
  unitCost?: number;
  expiresOnUnix?: string;
  supplierId?: string;
  ready?: string;
};

interface Leg {
  transfer: string;
  item: string;
  /** The line's product — the accept page keys its line by it. */
  product: string;
}

interface PerRole {
  p17: Product;
  p18: Product;
  p19: Product;
  p20: Product;
  p21: Product;
  /** Given 26's product: never held by B before its transfer. */
  p26: Product;
  t17: Leg;
  t18: Leg;
  t19: Leg;
  t20: Leg;
  t21: Leg;
  t26: Leg;
  src17: Batch[];
  src21: Batch[];
}

const ground = {
  seller: "",
  sellerToken: "",
  whA: "",
  whB: "",
  rackA: "",
  rackB1: "",
  rackB2: "",
  supplierX: "",
  supplierY: "",
  restockAccount: "",
  category: "",
  r: {} as Record<string, PerRole>,
};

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

async function product(tag: string): Promise<Product> {
  const name = `Kaos Terima ${tag} ${SUFFIX}`;
  const made = (
    await asRoot("product.v1.ProductService/ProductCreate", {
      teamId: ground.seller,
      productCodePart: `A${tag}${SUFFIX}`,
      name,
      categoryId: ground.category,
    })
  ).product;

  return { id: String(made.id), code: made.productCode, name };
}

type RestockLine = { p: Product; count: number; price: number; supplierId?: string; expiresOn?: string };

// One restock of S's into a warehouse, counted in whole onto `rack` — one batch per line, priced line total ÷ count,
// with the line's supplier and expiry when it names them.
async function restockInto(warehouse: string, rack: string, lines: RestockLine[]) {
  const made = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.seller,
    warehouseId: warehouse,
    financeAccountId: ground.restockAccount,
    items: lines.map((l) => ({
      productId: l.p.id,
      productCode: l.p.code,
      name: l.p.name,
      count: l.count,
      total: l.count * l.price,
      ...(l.supplierId ? { supplierId: l.supplierId } : {}),
    })),
  });
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: warehouse,
    requestId: made.request.id,
    lines: (made.request.items as { id: string; count: string; productId: string }[]).map((i) => {
      const l = lines.find((x) => x.p.id === String(i.productId))!;

      return {
        itemId: i.id,
        receivedCount: i.count,
        placements: [{ placementId: rack, quantity: String(i.count) }],
        ...(l.expiresOn ? { expiresOn: l.expiresOn } : {}),
      };
    }),
  });
}

// A warehouse's batches of one product, as `token` reads them (its own BatchList).
async function batchesAt(token: string, warehouseId: string, productId: string): Promise<Batch[]> {
  type Listed = { ids?: string[]; items?: { batch?: { mapData: Record<string, Batch> } }[] };
  const listed = await call<Listed>(token, "inventory.v1.InventoryService/BatchList", {
    teamId: warehouseId,
    filter: { productId },
    page: { page: 1, limit: 20 },
  });
  const map = Object.assign({}, ...(listed.items ?? []).map((i) => i.batch?.mapData ?? {})) as Record<string, Batch>;

  return (listed.ids ?? []).map((id) => ({ ...map[String(id)], id: String(id) }));
}

const T = "inventory.v1.WarehouseTransferService/";

test.describe.configure({ timeout: 150_000 });

test.beforeAll(async () => {
  test.setTimeout(300_000);

  ground.seller = await team(`E2E Transfer Accept Seller ${SUFFIX}`, `XASL${SUFFIX}`, "TEAM_TYPE_SELLING");
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.seller,
    username: SELLER_OWNER,
    password: PASSWORD,
    name: `Transfer Accept Seller ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });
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
  ground.rackB2 = await rack(ground.whB, RACK_B2);
  ground.category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E Transfer Accept ${SUFFIX}` })).category.id);
  const supplier = async (name: string) =>
    String((await asRoot("supplier.v1.SupplierService/SupplierCreate", { teamId: ground.seller, name })).supplier.id);
  ground.supplierX = await supplier(`E2E Transfer Accept X ${SUFFIX}`);
  ground.supplierY = await supplier(`E2E Transfer Accept Y ${SUFFIX}`);

  // The account that pays the restocks — any active account pays (any-active-account-pays).
  ground.restockAccount = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.seller,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E transfer accept restock ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-XTA-R-${SUFFIX}`,
        openingBalance: 10_000_000,
        openingOn: today(),
      })
    ).account.id,
  );

  const products: Record<string, Record<string, Product>> = {};
  for (const r of WAREHOUSE) {
    const k = r.key.toUpperCase();
    products[r.key] = {
      p17: await product(`17${k}`),
      p18: await product(`18${k}`),
      p19: await product(`19${k}`),
      p20: await product(`20${k}`),
      p21: await product(`21${k}`),
      p26: await product(`26${k}`),
    };
  }
  const of = (key: string, count: number, layer = OLD, supplierId = ground.supplierX) =>
    WAREHOUSE.map((r) => ({ p: products[r.key]![key]!, count, price: layer.price, supplierId, expiresOn: layer.expires }));

  // The OLDER layer at A (every given's stock), then given 21's NEWER layer; then what B already holds of 17 and 19.
  await restockInto(ground.whA, ground.rackA, [
    ...of("p17", 3),
    ...of("p18", 1),
    ...of("p19", 4),
    ...of("p20", 1),
    ...of("p21", 2),
    ...of("p26", 2),
  ]);
  await restockInto(ground.whA, ground.rackA, of("p21", 3, NEW, ground.supplierY));
  await restockInto(
    ground.whB,
    ground.rackB1,
    WAREHOUSE.flatMap((r) => [
      { p: products[r.key]!.p17!, count: HELD_B, price: PRICE_B },
      { p: products[r.key]!.p19!, count: HELD_B, price: PRICE_B },
    ]),
  );

  ground.sellerToken = await login(SELLER_OWNER, PASSWORD);

  // A transfer of `count` A → B, processed and shipped by A (own vehicle — Ship asks for no courier), then set arrived
  // by B unless `arrive` is false; its one line's id from S's own detail.
  const leg = async (p: Product, count: number, arrive = true): Promise<Leg> => {
    const made = await asRoot(`${T}WarehouseTransferCreate`, {
      teamId: ground.seller,
      fromWarehouseId: ground.whA,
      toWarehouseId: ground.whB,
      lines: [{ productId: p.id, count: String(count) }],
    });
    const transfer = String(made.transfer.id);
    await asRoot(`${T}WarehouseTransferProcess`, { teamId: ground.whA, transferId: transfer });
    await asRoot(`${T}WarehouseTransferShip`, { teamId: ground.whA, transferId: transfer });
    if (arrive) await asRoot(`${T}WarehouseTransferArrive`, { teamId: ground.whB, transferId: transfer });
    const detail = await asRoot(`${T}WarehouseTransferDetail`, { teamId: ground.seller, transferId: transfer });

    expect(String(detail.transfer.items[0].productId), "the transfer's one line is the product's").toBe(p.id);

    return { transfer, item: String(detail.transfer.items[0].id), product: p.id };
  };

  for (const r of WAREHOUSE) {
    const p = products[r.key]!;
    // The source layers at A, read before any transfer takes from them.
    const src17 = await batchesAt(await root(), ground.whA, p.p17!.id);
    const src21 = await batchesAt(await root(), ground.whA, p.p21!.id);
    expect(src17.length, "given 17's product: one batch at A").toBe(1);
    expect(src17[0]!.supplierId, "given 17's source names supplier X").toBe(ground.supplierX);
    expect(Number(src17[0]!.expiresOnUnix ?? 0), "given 17's source expires").toBeGreaterThan(0);
    expect(src21.length, "given 21's product: two batches at A").toBe(2);

    const t17 = await leg(p.p17!, 2);
    await leg(p.p17!, 1, false); // the control — still in transit after given 17's accept
    const t18 = await leg(p.p18!, 1, false);
    const t19 = await leg(p.p19!, 4);
    const t20 = await leg(p.p20!, 1);
    const t21 = await leg(p.p21!, 3);
    const t26 = await leg(p.p26!, 2);
    ground.r[r.key] = {
      p17: p.p17!,
      p18: p.p18!,
      p19: p.p19!,
      p20: p.p20!,
      p21: p.p21!,
      p26: p.p26!,
      t17,
      t18,
      t19,
      t20,
      t21,
      t26,
      src17,
      src21,
    };
  }
});

// ── the WHEN ────────────────────────────────────────────────────────────────────────────────────────────────────────

async function openTransfer(page: Page, transfer: string, status: string) {
  await page.goto(`/inventories/transfer/${transfer}`);
  await expect(page.getByTestId("transfer-detail-page")).toBeVisible();
  await expect(page.getByTestId("transfer-detail-title")).toContainText(`#${transfer}`);
  await expect(page.getByTestId("transfer-detail-status")).toHaveText(status);
}

type Count = {
  sent: number;
  arrived: number;
  broken?: number;
  brokenNote?: string;
  missingNote?: string;
  rack: string;
  charge?: number;
  chargeNote?: string;
};

// From the transfer's page: Accept → the count page, filled as `c` says, Accept, the confirm's Accept — the
// WarehouseTransferAccept answer must be a 200, and the page goes back to the transfer.
// terima-transfer-is-the-restocks-accept-page: the count page is the restock's accept body (ReceiveBoxView), its line
// keyed by the PRODUCT. It was its own form — accept-title, accept-line-<item>-sent/-arrived/-broken/-broken-note/
// -missing-note/-placements/-placement-0-qty/-placed, accept-charge-amount/-note, accept-summary-good and a confirm that
// said *n of m units go onto your racks*.
async function acceptIt(page: Page, g: Leg, c: Count) {
  const pid = g.product;
  const good = c.arrived - (c.broken ?? 0);
  const missing = c.sent - c.arrived;

  await page.getByTestId(`transfer-action-accept-${g.transfer}`).click();
  await expect(page).toHaveURL(new RegExp(`/inventories/transfer/${g.transfer}/accept$`));
  const form = page.getByTestId("accept-page");
  await expect(form).toBeVisible();
  // The header names the act; the transfer's card beside the lines names its number (it was one title,
  // *Accept Transfer #N*). What the line is checked against is what was SENT.
  await expect(form.getByRole("heading", { name: "Accept Transfer", exact: true })).toBeVisible();
  await expect(page.getByTestId("accept-transfer")).toContainText(`Transfer #${g.transfer}`);
  await expect(page.getByTestId(`accept-line-${pid}`)).toBeVisible();
  await expect(page.getByTestId(`accept-ordered-${pid}`)).toContainText("Sent");
  await expect(page.getByTestId(`accept-ordered-${pid}-pcs`)).toHaveText(`${c.sent} pcs`);

  // What is in the box, and how many of those are broken; good and missing are worked out, never typed
  // (missing = sent − arrived).
  await page.getByTestId(`accept-received-${pid}`).fill(String(c.arrived));
  if (c.broken) await page.getByTestId(`accept-broken-${pid}`).fill(String(c.broken));
  await expect(page.getByTestId(`accept-good-${pid}`)).toHaveText(String(good));
  await expect(page.getByTestId(`accept-broken-count-${pid}`)).toHaveText(String(c.broken ?? 0));
  await expect(page.getByTestId(`accept-missing-${pid}`)).toHaveText(String(missing));
  // a-warehouse-sees-no-seller-money: a transfer's problem carries no worth on B's screen.
  await expect(page.getByTestId(`accept-broken-value-${pid}`)).toHaveCount(0);
  await expect(page.getByTestId(`accept-missing-value-${pid}`)).toHaveCount(0);
  if (c.brokenNote) await writeProblemNote(page, "broken", pid, c.brokenNote);
  if (c.missingNote) await writeProblemNote(page, "missing", pid, c.missingNote);

  // The good units onto the rack: the first placement row follows the good units, so only its rack is chosen — a
  // checked pick (pickRack: under load a click can leave the list open with nothing chosen).
  const place = page.getByTestId(`accept-placement-${pid}-0`);
  await pickRack(place, c.rack);
  await expect(page.getByTestId(`accept-placement-qty-${pid}-0`)).toHaveValue(String(good));
  await expect(page.getByTestId(`accept-balanced-${pid}`)).toHaveText(`${good} placed`);

  // the-accept-cod-is-its-info-and-a-button: with none yet, Add opens the charge's dialog (portalled — read from the
  // page); Save writes it to the page, which then says it.
  if (c.charge) {
    await page.getByTestId("accept-courier-add").click();
    const charge = page.getByTestId("accept-courier-dialog");
    await expect(charge).toBeVisible();
    await page.getByTestId("accept-courier-charge").fill(String(c.charge));
    await page.getByTestId("accept-courier-note").fill(c.chargeNote ?? "");
    await expect(page.getByTestId("accept-courier-save")).toBeEnabled();
    await page.getByTestId("accept-courier-save").click();
    await expect(charge).toHaveCount(0);
    await expect(page.getByTestId("accept-courier-owed")).toHaveText(rupiah(c.charge));
    if (c.chargeNote) await expect(page.getByTestId("accept-courier-paid-note")).toHaveText(c.chargeNote);
  } else {
    await expect(page.getByTestId("accept-courier-none")).toBeVisible();
  }

  // The box's own Good card over the lines — it was accept-summary-good. `pc` for one (restock.detail.stat.pcs).
  await expect(page.getByTestId("accept-stat-good")).toContainText(new RegExp(`(^|\\D)${good} pcs?(\\D|$)`));
  await expect(page.getByTestId("accept-submit")).toBeEnabled();
  await page.getByTestId("accept-submit").click();
  const dialog = page.getByRole("alertdialog", { name: `Accept Transfer #${g.transfer}` });
  await expect(dialog).toBeVisible();
  // the-confirm-says-the-count: the figures first, then what happens to them.
  await expect(dialog.getByTestId("accept-confirm-good")).toHaveText(`${good} pcs`);
  await expect(dialog.getByTestId("accept-confirm-broken")).toHaveText(`${c.broken ?? 0} pcs`);
  await expect(dialog.getByTestId("accept-confirm-missing")).toHaveText(`${missing} pcs`);
  if (c.charge) await expect(dialog.getByTestId("accept-confirm-charge")).toContainText(rupiah(c.charge));
  else await expect(dialog.getByTestId("accept-confirm-charge")).toHaveText("No COD charge paid by the warehouse.");

  const answer = page.waitForResponse((res) => res.url().includes(`${T}WarehouseTransferAccept`));
  await dialog.getByTestId("confirm-action").click();
  const res = await answer;
  expect(res.ok(), `WarehouseTransferAccept: ${res.status()} ${await res.text()}`).toBe(true);
  await expect(page).toHaveURL(new RegExp(`/inventories/transfer/${g.transfer}$`));
  await expect(page.getByTestId("transfer-detail-status")).toHaveText("Accepted");
}

// A problem's note on the line — info with one button (the-problem-notes-are-info-that-opens-a-dialog): Add opens the
// block's dialog (portalled, so read from the page), the note is typed there, and Save writes it to the line, which
// then says it.
async function writeProblemNote(page: Page, kind: "broken" | "missing", pid: string, note: string) {
  const block = `accept-${kind}-block-${pid}`;
  await expect(page.getByTestId(`${block}-empty`)).toBeVisible();
  await page.getByTestId(`${block}-edit`).click();
  const dialog = page.getByTestId(`${block}-dialog`);
  await expect(dialog).toBeVisible();
  await page.getByTestId(`accept-${kind}-note-${pid}`).fill(note);
  await page.getByTestId(`${block}-save`).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId(`${block}-note`)).toHaveText(note);
}

// ── the reads ───────────────────────────────────────────────────────────────────────────────────────────────────────

async function detail(token: string, teamId: string, transfer: string) {
  const res = await send(token, `${T}WarehouseTransferDetail`, { teamId, transferId: transfer });
  expect(res.status, JSON.stringify(res.json)).toBe(200);

  return res.json.transfer as Record<string, any>;
}

const STATUS = {
  shipped: "WAREHOUSE_TRANSFER_STATUS_SHIPPED",
  arrived: "WAREHOUSE_TRANSFER_STATUS_ARRIVED",
  accepted: "WAREHOUSE_TRANSFER_STATUS_ACCEPTED",
};

// A trail step on the page: its move (from → to) and who took it.
async function stepShown(page: Page, logId: string, from: string, to: string, by: string): Promise<Locator> {
  const step = page.getByTestId(`transfer-timeline-${logId}`);
  await expect(step).toBeVisible();
  await expect(step.getByTestId(`transfer-timeline-${logId}-move`)).toContainText(from);
  await expect(step.getByTestId(`transfer-timeline-${logId}-move`)).toContainText(to);
  await expect(step.getByTestId(`transfer-timeline-${logId}-by`)).toContainText(by);

  return step;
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

// The product's Ready cell on S's Products under B's lens — the column found by its header, not by position.
async function sellerReadyAtB(page: Page, p: Product, ready: number) {
  await page.goto(`/products?warehouse=${ground.whB}`);
  const row = page.getByTestId(`product-row-${p.code}`);
  await expect(row).toBeVisible();
  const headers = (await page.getByTestId("products-table").getByRole("columnheader").allInnerTexts()).map((h) => h.trim());
  const i = headers.findIndex((h) => /^Ready/.test(h));
  expect(i, `a Ready column among ${JSON.stringify(headers)}`).toBeGreaterThanOrEqual(0);
  await expect(row.getByRole("cell").nth(i)).toHaveText(new RegExp(`^${ready} pcs`));
}

// S's Products, no lens: the product's In transit and its worth (the cell's title).
async function inTransit(page: Page, p: Product, units: number, value: number) {
  await page.goto("/products");
  await expect(page.getByTestId(`product-row-${p.code}`)).toBeVisible();
  await expect(page.getByTestId(`in-transit-${p.code}`)).toHaveText(`${units} pcs`);
  await expect(page.getByTestId(`in-transit-${p.code}`)).toHaveAttribute("title", rupiah(value));
}

// What a rack of B says it holds of the product, on its own page.
async function onRack(page: Page, rack: string, p: Product, units: number) {
  await page.goto(`/inventories/racks/${rack}`);
  await expect(page.getByTestId("rack-detail-stock").getByTestId(`rack-stock-onhand-${p.id}`)).toHaveText(String(units));
}

// An Analytic cell, re-read until it lands (the fold answers after the write).
async function lands(page: Page, url: string, testId: string, want: string) {
  await expect(async () => {
    await page.goto(url);
    await expect(page.getByTestId(testId)).toHaveText(want, { timeout: 3_000 });
  }).toPass({ timeout: 45_000 });
}

// A batch's page as the crew reads it: its unit cost, expiry and units on screen, and the page's own BatchDetail answer
// (which carries the supplier — the page draws none).
async function batchPage(page: Page, batchId: string): Promise<Batch> {
  const answer = page.waitForResponse((r) => r.url().endsWith("/BatchDetail") && r.status() === 200);
  await page.goto(`/inventories/batches/${batchId}`);
  const read = ((await (await answer).json()) as { batch?: Batch }).batch ?? {};
  await expect(page.getByTestId("batch-detail-unit-cost")).toBeVisible({ timeout: 15_000 });

  return read;
}

const EXPIRY_TEXT: Record<string, RegExp[]> = { [OLD.expires]: [/31/, /Mar/], [NEW.expires]: [/30/, /Jun/] };

// The batch page's expiry as the app writes it: Info's *Kedaluwarsa* is the shared `Fact` since hfrada's e2c30970
// (the-batch-info-reads-label-over-value 🔄 2026-12-24), so it reads the detail page's FULL date (formatUnixDate) —
// "Mar 31, 2027", the year always — as a-table-date-is-short-and-every-time-is-wib keeps it off a table only (a
// detail page keeps the full form). Was the short form, its year only past the 6-month line (#397).
async function expectExpiry(page: Page, iso: string) {
  const cell = page.getByTestId("batch-detail-expiry");
  for (const part of EXPIRY_TEXT[iso]!) await expect(cell).toContainText(part);
  await expect(cell).toContainText(iso.slice(0, 4));
}

// The minted batches: the role's BatchList of the product at B, minus what B held before the accept.
async function minted(token: string, p: Product, before: Batch[]): Promise<Batch[]> {
  const had = new Set(before.map((b) => b.id));

  return (await batchesAt(token, ground.whB, p.id)).filter((b) => !had.has(b.id));
}

// A cell of the transfer's line, its column found by its header.
async function lineCell(page: Page, item: string, header: string): Promise<Locator> {
  const headers = (await page.getByTestId("transfer-lines-table").getByRole("columnheader").allInnerTexts()).map((h) => h.trim());
  const i = headers.indexOf(header);
  expect(i, `a ${header} column among ${JSON.stringify(headers)}`).toBeGreaterThanOrEqual(0);

  return page.getByTestId(`transfer-line-${item}`).getByRole("cell").nth(i);
}

// Where a line's good units went, on the transfer's page — a pill per rack
// (the-warehouse-detail-reads-a-problem-in-badges-and-a-place-as-a-pill): its code (`data-rack-code`) and its units in
// the circle (`-place-count`). The pill draws the rack's NAME beside its code (here the same words), so its text alone
// reads the code twice; it read "<code> × <n>" as text.
async function putAwayIs(page: Page, item: string, want: { code: string; units: number }[]) {
  const id = `transfer-line-${item}`;
  const pills = page.getByTestId(`${id}-put-away`).getByTestId(`${id}-place`);
  await expect(pills).toHaveCount(want.length);
  for (const [i, w] of want.entries()) {
    await expect(pills.nth(i)).toHaveAttribute("data-rack-code", w.code);
    await expect(pills.nth(i).getByTestId(`${id}-place-count`)).toHaveText(String(w.units));
  }
}

// S and B's pair from S's side (S's own LiabilityLogList — what S owes reads negative), and its entries.
async function pairOfSeller(): Promise<number> {
  const res = await call(ground.sellerToken, "liability.v1.LiabilityService/LiabilityLogList", {
    teamId: ground.seller,
    filter: { counterpartyId: ground.whB },
    dataRequest: ["LIABILITY_LOG_LIST_DATA_TYPE_LOG"],
    page: { page: 1, limit: 50 },
  });

  return Number(res.balance ?? 0);
}

async function sellerPage(browser: Browser): Promise<Page> {
  const seller = await browser.newPage();
  await signInAs(seller, SELLER_OWNER, PASSWORD, ground.seller);

  return seller;
}

// ── 17 · arrived, all arrived, put away on a rack, no courier charge ───────────────────────────────────────────────

test.describe(`${GIVEN} (${C17})`, () => {
  for (const r of WAREHOUSE) {
    test(`${r.given} ${WHEN} (${C17})`, async ({ page, browser }) => {
      const g = ground.r[r.key]!;
      const p = g.p17;
      const token = await login(username(r), PASSWORD);
      const seller = await sellerPage(browser);

      // Before: 2 of it ready at B (on B1), 3 in transit (this transfer's 2 and the control's 1).
      await signInAs(page, username(r), PASSWORD, ground.whB);
      await readyAtB(page, token, p, HELD_B);
      await sellerReadyAtB(seller, p, HELD_B);
      await inTransit(seller, p, 3, 3 * OLD.price);
      const before = await batchesAt(token, ground.whB, p.id);

      // The given: B's person opens the arrived transfer — Accept is its next act.
      await openTransfer(page, g.t17.transfer, "Arrived");
      await expect(page.getByTestId("transfer-detail-side")).toHaveText("Incoming");

      // THE WHEN — counted: 2 arrived, none broken, both onto B2, no courier charge.
      await acceptIt(page, g.t17, { sent: 2, arrived: 2, rack: ground.rackB2 });

      await test.step("then: status accepted", async () => {
        await openTransfer(page, g.t17.transfer, "Accepted");
        await expect(page.getByTestId(`transfer-action-accept-${g.t17.transfer}`)).toHaveCount(0);
        const t = await detail(token, ground.whB, g.t17.transfer);
        expect(t.status).toBe(STATUS.accepted);
        const log = (t.logs as Record<string, any>[]).find((l) => l.toStatus === STATUS.accepted);
        expect(log, JSON.stringify(t.logs)).toBeTruthy();
        expect(log!.fromStatus).toBe(STATUS.arrived);
        await stepShown(page, String(log!.id), "Arrived", "Accepted", personName(r));
      });

      await test.step("then: ready stock of 1 product at warehouse B increases", async () => {
        await readyAtB(page, token, p, HELD_B + 2);
        await sellerReadyAtB(seller, p, HELD_B + 2);
      });

      await test.step("then: units on the rack they were put away on", async () => {
        await onRack(page, ground.rackB2, p, 2);
        await onRack(page, ground.rackB1, p, HELD_B);
        await openTransfer(page, g.t17.transfer, "Accepted");
        await expect(page.getByTestId(`transfer-line-${g.t17.item}-arrived`)).toHaveText("2");
        await putAwayIs(page, g.t17.item, [{ code: RACK_B2, units: 2 }]);
      });

      await test.step("then: batch at warehouse B with warehouse A's price, expiry and supplier", async () => {
        const src = g.src17[0]!;
        const made = await minted(token, p, before);
        expect(made.length, `one batch minted at B: ${JSON.stringify(made)}`).toBe(1);
        const m = made[0]!;
        expect(Number(m.unitCost ?? 0)).toBe(OLD.price);
        expect(Number(m.unitCost ?? 0)).toBe(Number(src.unitCost ?? -1));
        expect(m.expiresOnUnix).toBe(src.expiresOnUnix);
        expect(m.supplierId).toBe(ground.supplierX);
        expect(String(m.ready ?? "0")).toBe("2");

        const read = await batchPage(page, m.id!);
        await expect(page.getByTestId("batch-detail-unit-cost")).toContainText(OLD.price.toLocaleString("id-ID"));
        await expectExpiry(page, OLD.expires);
        await expect(page.getByTestId("batch-detail-ready")).toHaveText("2");
        expect(read.supplierId, "the batch page's own answer names the source's supplier").toBe(ground.supplierX);
      });

      await test.step("then: in transit on the products page decreases", async () => {
        await inTransit(seller, p, 1, OLD.price);
      });

      await test.step("then: received recorded in transfer analytic metric", async () => {
        const url = `/analytic?g=product&m=metrics/inventory/transfer&r=7d&product=${p.id}`;
        await lands(page, url, `analytic-cell-${p.id}-received_count`, "2");
      });

      await seller.close();
    });
  }
});

// ── 18 · shipped, accepted without signing for the box first ───────────────────────────────────────────────────────

test.describe(`${GIVEN} (${C18})`, () => {
  for (const r of WAREHOUSE) {
    test(`${r.given} ${WHEN} (${C18})`, async ({ page }) => {
      const g = ground.r[r.key]!;
      const token = await login(username(r), PASSWORD);

      // The given: the shipped transfer offers B both Set Arrived and Accept.
      await signInAs(page, username(r), PASSWORD, ground.whB);
      await openTransfer(page, g.t18.transfer, "Shipped");
      await expect(page.getByTestId(`transfer-action-arrive-${g.t18.transfer}`)).toBeVisible();

      // THE WHEN — Accept straight away: the box opened and counted as it came.
      await acceptIt(page, g.t18, { sent: 1, arrived: 1, rack: ground.rackB2 });

      await test.step("then: status accepted, without signing for the box first", async () => {
        await openTransfer(page, g.t18.transfer, "Accepted");
        await expect(page.getByTestId(`transfer-action-arrive-${g.t18.transfer}`)).toHaveCount(0);
        const t = await detail(token, ground.whB, g.t18.transfer);
        expect(t.status).toBe(STATUS.accepted);
        const logs = t.logs as Record<string, any>[];
        expect(
          logs.filter((l) => l.toStatus === STATUS.arrived),
          JSON.stringify(logs),
        ).toHaveLength(0);
        const log = logs.find((l) => l.toStatus === STATUS.accepted);
        expect(log, JSON.stringify(logs)).toBeTruthy();
        expect(log!.fromStatus).toBe(STATUS.shipped);
        await stepShown(page, String(log!.id), "Shipped", "Accepted", personName(r));
        await putAwayIs(page, g.t18.item, [{ code: RACK_B2, units: 1 }]);
      });
    });
  }
});

// ── 19 · arrived, 1 broken, 1 missing, notes ───────────────────────────────────────────────────────────────────────

test.describe(`${GIVEN} (${C19})`, () => {
  for (const r of WAREHOUSE) {
    test(`${r.given} ${WHEN} (${C19})`, async ({ page, browser }) => {
      const g = ground.r[r.key]!;
      const p = g.p19;
      const token = await login(username(r), PASSWORD);
      const brokenNote = `${BROKEN_NOTE} ${r.key}`;
      const missingNote = `${MISSING_NOTE} ${r.key}`;

      // Before: 2 of it ready at B.
      await signInAs(page, username(r), PASSWORD, ground.whB);
      await readyAtB(page, token, p, HELD_B);

      // THE WHEN — 4 sent; 3 in the box, 1 of them broken (so 1 missing), a note on each; the 2 good onto B2.
      await openTransfer(page, g.t19.transfer, "Arrived");
      await acceptIt(page, g.t19, { sent: 4, arrived: 3, broken: 1, brokenNote, missingNote, rack: ground.rackB2 });

      await test.step("then: broken and missing rows, with their notes", async () => {
        await openTransfer(page, g.t19.transfer, "Accepted");
        await expect(page.getByTestId(`transfer-line-${g.t19.item}-arrived`)).toHaveText("3");
        await expect(await lineCell(page, g.t19.item, "Broken")).toHaveText("1");
        await expect(page.getByTestId(`transfer-line-${g.t19.item}-missing`)).toHaveText("1");
        // a-lines-problems-are-a-note-row-under-it: each problem is a note card in a row of its own under the line — its
        // note whole, its kind and count under it — no longer inside the line's row.
        const notes = page.getByTestId(`transfer-line-${g.t19.item}-problems`);
        await expect(notes.getByTestId(`transfer-line-${g.t19.item}-broken-note`)).toHaveText(brokenNote);
        await expect(notes.getByTestId(`transfer-line-${g.t19.item}-broken-kind-count`)).toHaveText("1");
        await expect(notes.getByTestId(`transfer-line-${g.t19.item}-missing-note`)).toHaveText(missingNote);
        await expect(notes.getByTestId(`transfer-line-${g.t19.item}-missing-kind-count`)).toHaveText("1");

        const t = await detail(token, ground.whB, g.t19.transfer);
        const problems = (t.items[0].problems ?? []) as Record<string, any>[];
        const broken = problems.filter((x) => x.type === "WAREHOUSE_TRANSFER_PROBLEM_TYPE_BROKEN");
        const missing = problems.filter((x) => x.type === "WAREHOUSE_TRANSFER_PROBLEM_TYPE_MISSING");
        expect(broken, JSON.stringify(problems)).toHaveLength(1);
        expect(missing, JSON.stringify(problems)).toHaveLength(1);
        expect(String(broken[0]!.count)).toBe("1");
        expect(broken[0]!.note).toBe(brokenNote);
        expect(String(missing[0]!.count)).toBe("1");
        expect(missing[0]!.note).toBe(missingNote);
      });

      await test.step("then: broken or missing value shown as the team's loss", async () => {
        // The team's: 1 broken + 1 missing, each at the layer's Rp 10.000.
        const seller = await sellerPage(browser);
        await openTransfer(seller, g.t19.transfer, "Accepted");
        // the-selling-transfer-page-reads-as-the-restock-page: the goods' value is a summary card, what broken and missing
        // units lost under it once counted; what the count found sits as badges in the title row.
        await expect(seller.getByTestId("transfer-detail-stat-value")).toContainText(`${rupiah(2 * OLD.price)} lost`);
        await expect(seller.getByTestId("transfer-detail-broken")).toHaveText("1 broken");
        await expect(seller.getByTestId("transfer-detail-missing")).toHaveText("1 missing");
        const t = await detail(ground.sellerToken, ground.seller, g.t19.transfer);
        const total = ((t.items[0].problems ?? []) as Record<string, any>[]).reduce((s, x) => s + Number(x.total ?? 0), 0);
        expect(total).toBe(2 * OLD.price);
        await seller.close();

        // B, a warehouse, sees no seller money: no loss on its page.
        await openTransfer(page, g.t19.transfer, "Accepted");
        await expect(page.getByTestId("transfer-lines-table")).toBeVisible();
        // the money is the selling team's: no Goods value card (and so no loss under it) on a warehouse's page
        await expect(page.getByTestId("transfer-detail-stats")).toBeVisible();
        await expect(page.getByTestId("transfer-detail-stat-value")).toHaveCount(0);
      });

      await test.step("then: ready stock at warehouse B increases by the good units only", async () => {
        await readyAtB(page, token, p, HELD_B + 2);
        await onRack(page, ground.rackB2, p, 2);
      });
    });
  }
});

// ── 20 · arrived, a courier's charge at B's door ───────────────────────────────────────────────────────────────────

test.describe(`${GIVEN} (${C20})`, () => {
  for (const r of WAREHOUSE) {
    test(`${r.given} ${WHEN} (${C20})`, async ({ page, browser }) => {
      const g = ground.r[r.key]!;
      const token = await login(username(r), PASSWORD);
      const chargeNote = `${CHARGE_NOTE} ${r.key}`;

      // Before: what S owes B (the earlier roles' charges have landed — each test waits for its own).
      const owedBefore = await pairOfSeller();

      // THE WHEN — counted in whole, and the courier asked Rp 15.000 at the door.
      await signInAs(page, username(r), PASSWORD, ground.whB);
      await openTransfer(page, g.t20.transfer, "Arrived");
      await acceptIt(page, g.t20, { sent: 1, arrived: 1, rack: ground.rackB2, charge: CHARGE, chargeNote });

      await test.step("then: courier charge shown on the transfer", async () => {
        await openTransfer(page, g.t20.transfer, "Accepted");
        // the-warehouse-detail-says-its-cod-short: the warehouse's page — now in its restock page's shape, Delivery's facts
        // in place of the parcel card — names the charge Courier COD; it read "Courier's charge at the door".
        await expect(page.getByTestId("transfer-detail-delivery").getByText("Courier COD", { exact: true })).toBeVisible();
        await expect(page.getByTestId("transfer-detail-on-site")).toContainText(rupiah(CHARGE));
        await expect(page.getByTestId("transfer-detail-on-site")).toContainText(chargeNote);
        const t = await detail(token, ground.whB, g.t20.transfer);
        expect(Number(t.warehouseAdditionalCost ?? 0)).toBe(CHARGE);
        expect(t.warehouseAdditionalCostNote).toBe(chargeNote);
        // The selling team's side of this check is its own test below (parked app bug, #541).
      });

      await test.step("then: selling team's debt to warehouse B increases", async () => {
        // Posted by liability from *Warehouse Transfer Accepted*, so re-read until it lands.
        await expect.poll(pairOfSeller, { timeout: 45_000 }).toBe(owedBefore - CHARGE);

        const seller = await sellerPage(browser);
        await expect(async () => {
          await seller.goto(`/liability/${ground.whB}`);
          const entry = seller
            .getByTestId("liability-detail-all")
            .locator('[data-testid^="liability-detail-entry-"]')
            .filter({ hasText: `transfer #${g.t20.transfer}` });
          await expect(entry).toHaveCount(1, { timeout: 3_000 });
          await expect(entry).toContainText("Courier on a transfer");
          await expect(entry).toContainText(rupiah(CHARGE));
        }).toPass({ timeout: 30_000 });
        await seller.close();
      });
    });
  }

  // ── the selling team's side — its own test, so a failure here hides none of the thens above ────────────────────────
  // The charge at B's door is money the selling team OWES B (the-on-site-charge-is-paid-by-b-at-accept,
  // balance-posts-the-transfers-on-site-debt-from-the-event), so its transfer page shows it once accepted. The #541 merge
  // (hfrada's d2b5f644) had dropped it from the reworked page; #543 brought it back as the restock page's Ongkir COD
  // section — the figure, B's note, and the line that B paid it and the team owes it (not part of the total).
  // Ran after the role test above, on its accepted t20.
  test(`regression: the selling team's transfer page shows the courier's charge at B's door (${C20})`, async ({ browser }) => {
    for (const r of WAREHOUSE) {
      const g = ground.r[r.key]!;
      const seller = await sellerPage(browser);
      await openTransfer(seller, g.t20.transfer, "Accepted");
      const onSite = seller.getByTestId("transfer-detail-on-site");
      await expect(onSite).toContainText(rupiah(CHARGE));
      await expect(onSite).toContainText(`${CHARGE_NOTE} ${r.key}`);
      await expect(onSite).toContainText(`Paid by ${WH.b.name} when the box was handed over. Your team owes it to the warehouse`);
      await seller.close();
    }
  });
});

// ── 21 · arrived, 1 product from 2 batches at A with different prices ──────────────────────────────────────────────

test.describe(`${GIVEN} (${C21})`, () => {
  for (const r of WAREHOUSE) {
    test(`${r.given} ${WHEN} (${C21})`, async ({ page }) => {
      const g = ground.r[r.key]!;
      const p = g.p21;
      const token = await login(username(r), PASSWORD);
      const before = await batchesAt(token, ground.whB, p.id);

      // THE WHEN — the 3 (2 off A's older batch, 1 off its newer) counted in whole onto B2.
      await signInAs(page, username(r), PASSWORD, ground.whB);
      await openTransfer(page, g.t21.transfer, "Arrived");
      await acceptIt(page, g.t21, { sent: 3, arrived: 3, rack: ground.rackB2 });

      await test.step("then: 2 batches at warehouse B, each at its own price", async () => {
        const made = await minted(token, p, before);
        expect(made.length, `two batches minted at B: ${JSON.stringify(made)}`).toBe(2);
        const at = (price: number) => made.find((m) => Math.abs(Number(m.unitCost ?? 0) - price) < 0.01);
        const older = g.src21.find((b) => Math.abs(Number(b.unitCost ?? 0) - OLD.price) < 0.01)!;
        const newer = g.src21.find((b) => Math.abs(Number(b.unitCost ?? 0) - NEW.price) < 0.01)!;
        const cases = [
          { m: at(OLD.price), units: "2", price: OLD.price, src: older, supplier: ground.supplierX, expires: OLD.expires },
          { m: at(NEW.price), units: "1", price: NEW.price, src: newer, supplier: ground.supplierY, expires: NEW.expires },
        ];
        for (const c of cases) {
          expect(c.m, `a batch at ${rupiah(c.price)} among ${JSON.stringify(made)}`).toBeTruthy();
          expect(String(c.m!.ready ?? "0")).toBe(c.units);
          expect(c.m!.expiresOnUnix).toBe(c.src.expiresOnUnix);
          expect(c.m!.supplierId).toBe(c.supplier);

          const read = await batchPage(page, c.m!.id!);
          await expect(page.getByTestId("batch-detail-unit-cost")).toContainText(c.price.toLocaleString("id-ID"));
          await expectExpiry(page, c.expires);
          await expect(page.getByTestId("batch-detail-ready")).toHaveText(c.units);
          expect(read.supplierId).toBe(c.supplier);
        }
      });
    });
  }
});

// ── 26 · the doc's given, a product new to B: 2 sent, all arrived, put away, no courier charge (#563) ─────────────────

// B's own Produk (WarehouseStockList — a-warehouses-product-list-is-its-links: every product linked to B, at 0 too): the
// rows of this product, searched by its code.
async function produkRows(page: Page, p: Product): Promise<Locator> {
  await page.goto(`/products?q=${encodeURIComponent(p.code)}`);

  return page.locator('[data-testid^="stock-row-"]').filter({ hasText: p.code });
}

test.describe(`${GIVEN} (${C26})`, () => {
  for (const r of WAREHOUSE) {
    test(`${r.given} ${WHEN} (${C26})`, async ({ page }) => {
      const g = ground.r[r.key]!;
      const p = g.p26;
      const token = await login(username(r), PASSWORD);
      await signInAs(page, username(r), PASSWORD, ground.whB);

      // Before the count: B holds none of it, but the transfer's create linked it to B — its Produk lists ONE row at 0,
      // and its page opens with nothing on hand. Its list used to be what B had held (no row until the accept).
      await test.step("regression: #563 listed on Warehouse 2's Produk at 0 before the count, its page opens", async () => {
        const rows = await produkRows(page, p);
        await expect(rows).toHaveCount(1);
        await expect(rows.locator('[data-testid^="stock-onhand-"]')).toHaveText("0");
        await readyAtB(page, token, p, 0);
      });

      // THE WHEN — the 2 counted in whole onto B2 (the given's Rack 3), no courier charge.
      await openTransfer(page, g.t26.transfer, "Arrived");
      await acceptIt(page, g.t26, { sent: 2, arrived: 2, rack: ground.rackB2 });

      await test.step("then: status accepted", async () => {
        await openTransfer(page, g.t26.transfer, "Accepted");
        expect((await detail(token, ground.whB, g.t26.transfer)).status).toBe(STATUS.accepted);
      });

      await test.step("then: Product 1 listed on Warehouse 2 's Produk with 2 on hand", async () => {
        const rows = await produkRows(page, p);
        await expect(rows).toHaveCount(1);
        await expect(rows.locator('[data-testid^="stock-onhand-"]')).toHaveText("2");
      });
    });
  }
});
