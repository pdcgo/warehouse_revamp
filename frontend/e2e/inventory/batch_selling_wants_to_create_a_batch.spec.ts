import { expect, test } from "@playwright/test";
import type { Browser, Page, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { asRoot, root, signInAs } from "../shared/metric_ground";
import { BALANCE, PASSWORD, SUFFIX, THIS_MONTH, TODAY, id, ok, person, read, send, team } from "../shared/financial_report_ground";
import type { Json, Person } from "../shared/financial_report_ground";
import { pickRack, pickTeam } from "../shared/pickers";
import { tick } from "../shared/restock_helpers";

// selling owner wants to CREATE A BATCH — the server (#560) checked through the real API as each role, then the screens
// (#561, at the foot: *Create Batch* on Produk ▸ Batch, the trimmed form, both restock lists, the row's ⋯, the Terima page,
// the batch lists and pages, the ledger's kind, the found refusal's words) clicked as each role. Business rule:
// docs/business/inventory/batch_decision.md#the-selling-owner-creates-a-batch (points 1–7, its 🔄 lines and the ⚠ edit /
// cancel rows), with a-surplus-claims-the-oldest-loss-first (opname_decision.md) for its Terima's claim and
// a-neraca-that-does-not-balance-shows-its-selisih (financial_report/context_decision.md) for Modal; the screens as
// accepted in docs/technical/frontend/batches_decision.md#the-create-batch-prototype-is-accepted.
// No acceptance given exists for it yet (docs/acceptances has no created-batch row), so nothing here is marked.
//
// A created batch is a RESTOCK of its own kind (RESTOCK_KIND_CREATE_BATCH):
//   who      the selling Owner and up (Root, the Administrator) — the selling Admin and CS and every warehouse role are
//            refused (create_batch_owner_only for the selling ones; the warehouse is not of the team at all)
//   create   no paying account and no parcel (resi, its photo, courier, shipping, Order ID — each refused when sent); each
//            line its TYPED unit price (total = price × count); created at Tiba (ARRIVED), arrived by its creator; no
//            money moves (Kas stays, the Neraca does not move until Terima)
//   until    its lines edited (parcel fields refused) and it is cancelled by the Owner and up, nothing refunded; never
//   Terima   signed for (Tandai Tiba), given up as lost (Hilang), or resolved (a refund) — restock_is_created_batch
//   Terima   the restock accept with no courier's charge (created_batch_no_courier); each line first claims the team's
//            open `lost` rows of the product in that warehouse, OLDEST LOSS first, back into each row's batch at its
//            price, the warehouse's debt given back; only the rest mints a batch at the typed price (origin
//            CREATE_BATCH, delivery = the restock — *Buat Batch #N*), its history its own kind
//   reads    Analytic's Restock leaves it out, Ready stock counts it; the open-loss read the form's notice uses; the
//            selling Neraca's Modal holds every created batch's value at its Terima — Selisih 0 throughout
//
// THE STORY, one ground (serial — each step stands on the last): a selling team S (Owner, Admin, CS) with Account 1
// (Rp 500.000 opened today), its supplier, Celana / Topi / Kaos; its warehouse W (Owner, Admin, Staff) with a rack; a
// second warehouse V. Created batch #1 — Celana 3 × Rp 12.500 (the supplier) + Topi 2 × Rp 7.000, its Topi line edited
// to 4 × Rp 8.000, received whole. #2 (by Root) — cancelled. Then two plain restocks of Kaos into W: 2 at Rp 10.000
// (batch K1), then 1 at Rp 12.000 (batch K2); W loses K2's 1 FIRST, then K1's 2 (an open loss of 3, the warehouse owing
// Rp 32.000). #5 — Kaos 2 × Rp 15.000: claims K2's 1 (the OLDEST loss, though K1 is the older batch) and 1 of K1's,
// mints nothing. #6 — Kaos 4 × Rp 15.000: claims K1's last 1, mints 3 at Rp 15.000 (K3).
//
// THE SCREENS, after the story (nothing above reads a figure they move): W loses 2 of #1's Celana (an open loss of 2).
// The Owner's form makes #U — Celana 5 × Rp 15.000 (the notice under its line: 2 claimed back, 3 left for the new batch)
// + Sepatu 5 × Rp 20.000; Root's form makes #R for S — Topi 1 × Rp 5.000. Both lists draw them; the Admin and CS reach no
// form and get no edit or cancel. The Owner edits #U's Sepatu to 6 and cancels #R. W's Admin reports a found of Sepatu,
// which W never held — refused in both ways' words. W's Staff receives #U on screen: Celana's 2 go back into #1's batch,
// 3 + 6 mint at the typed prices, read as *Create Batch #U* on both batch lists, its pages and its ledger.

test.describe.configure({ mode: "serial", timeout: 180_000 });

const T = "QB"; // this spec's tag: team codes QB?<SUFFIX>, usernames e2eqb<key><SUFFIX>, product codes QB?<SUFFIX>
const R = "inventory.v1.RestockRequestService";
const I = "inventory.v1.InventoryService";
const A = "inventory.v1.InventoryAnalyticService";
const KIND = "RESTOCK_KIND_CREATE_BATCH";
const OPENING = 500_000;

type Product = { id: string; code: string; name: string };
type Role = "sOwner" | "sAdmin" | "sCs" | "wOwner" | "wAdmin" | "wStaff";

const ground = {
  seller: "",
  warehouse: "",
  other: "",
  rack: "",
  account: "",
  supplier: "",
  p: {} as Record<"celana" | "topi" | "kaos" | "sepatu", Product>,
  people: {} as Record<Role, Person>,
  // the created batches / restocks by the story's name, as their last answer
  rr: {} as Record<string, Json>,
  // Kaos's batches: K1 (2 at Rp 10.000), K2 (1 at Rp 12.000), K3 (3 at Rp 15.000, minted by #6)
  k: {} as Record<"K1" | "K2" | "K3", string>,
  // the warehouse's side of the pair with S, before the losses
  pairBefore: 0,
  // the screens' (#561): Sepatu's batch minted by #U's Terima
  sepatuBatch: "",
};

// ── the API ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const line = (p: Product, count: number, priceUnit: number, supplierId = "") => ({
  productId: p.id,
  productCode: p.code,
  name: p.name,
  count,
  priceUnit,
  ...(supplierId ? { supplierId } : {}),
});

/** RestockRequestCreate of a CREATED BATCH as `who`, into W — `extra` over the body (a parcel field, the account). */
const createBatch = (who: Person, items: Json[], extra: Json = {}) =>
  send(who.token, `${R}/RestockRequestCreate`, {
    teamId: ground.seller,
    warehouseId: ground.warehouse,
    kind: KIND,
    items,
    ...extra,
  });

/** A refused answer: its Connect code and, for a service refusal, its InventoryServiceError case. */
function refused(res: { status: number; json: Json }, code: string, kase = "", what = "") {
  expect(res.status, `${what} — refused: ${JSON.stringify(res.json)}`).not.toBe(200);
  expect(res.json.code, `${what} — its code: ${JSON.stringify(res.json)}`).toBe(code);
  if (!kase) return;

  const details = ((res.json.details ?? []) as Json[]).filter((d) => d.type === "warehouse.inventory.v1.InventoryServiceError");
  expect(details, `${what} — one InventoryServiceError detail: ${JSON.stringify(res.json)}`).toHaveLength(1);
  expect(Object.keys((details[0]!.debug ?? {}) as Json), `${what} — its case`).toEqual([kase]);
}

const detail = async (who: Person, teamId: string, requestId: string) =>
  (await ok(who.token, `${R}/RestockRequestDetail`, { teamId, requestId })).request as Json;

/** Terima, every line counted whole onto the rack — `extra` over the body (a courier's charge). */
const acceptBody = (rr: Json, extra: Json = {}, expiresOn = "") => ({
  teamId: ground.warehouse,
  requestId: rr.id,
  lines: ((rr.items ?? []) as Json[]).map((it) => ({
    itemId: it.id,
    receivedCount: Number(it.count),
    placements: [{ placementId: ground.rack, quantity: Number(it.count) }],
    ...(expiresOn ? { expiresOn } : {}),
  })),
  ...extra,
});
const accept = async (rr: Json) => (await ok(ground.people.wStaff.token, `${R}/RestockRequestAccept`, acceptBody(rr))).request as Json;

/** The warehouse's batches of a product, by id (BatchList as its staff). */
async function batchesOf(p: Product): Promise<Record<string, Json>> {
  const res = await ok(ground.people.wStaff.token, `${I}/BatchList`, {
    teamId: ground.warehouse,
    filter: { productId: p.id },
    dataRequest: ["BATCH_LIST_DATA_TYPE_BATCH"],
    page: { page: 1, limit: 20 },
  });

  return Object.assign({}, ...((res.items ?? []) as Json[]).map((i) => i.batch?.mapData ?? {}));
}

/** The owning team's batches of a product, by id (OwnerBatchList as its Owner). */
async function ownerBatchesOf(p: Product): Promise<Record<string, Json>> {
  const res = await ok(ground.people.sOwner.token, `${I}/OwnerBatchList`, {
    teamId: ground.seller,
    filter: { productId: p.id },
    dataRequest: ["OWNER_BATCH_LIST_DATA_TYPE_BATCH"],
    page: { page: 1, limit: 20 },
  });

  return Object.assign({}, ...((res.items ?? []) as Json[]).map((i) => i.batch?.mapData ?? {}));
}

/** The open losses the form's notice reads — product id → units. */
async function openLosses(who: Person, warehouseId: string, products: Product[]) {
  const res = await ok(who.token, `${R}/CreatedBatchOpenLosses`, {
    teamId: ground.seller,
    warehouseId,
    productIds: products.map((p) => p.id),
  });

  return Object.fromEntries(((res.losses ?? []) as Json[]).map((l) => [id(l.productId), Number(l.units ?? 0)]));
}

/** The warehouse's side of its pair with S — LiabilityLogList's balance as W's owner. */
async function pair(): Promise<number> {
  const res = await ok(ground.people.wOwner.token, "liability.v1.LiabilityService/LiabilityLogList", {
    teamId: ground.warehouse,
    filter: { counterpartyId: ground.seller },
    dataRequest: ["LIABILITY_LOG_LIST_DATA_TYPE_LOG"],
    page: { page: 1, limit: 50 },
  });

  return Number(res.balance ?? 0);
}

/** Kaos's stock movements of the created batches' own kind, summed per batch. */
async function createBatchMovesOf(p: Product): Promise<Record<string, number>> {
  const res = await ok(ground.people.wStaff.token, `${I}/StockHistory`, {
    warehouseId: ground.warehouse,
    filter: { productId: p.id, kinds: ["MOVEMENT_KIND_CREATE_BATCH"] },
    dataRequest: ["STOCK_HISTORY_DATA_TYPE_MOVEMENT"],
    page: { page: 1, limit: 50 },
  });
  const moves = Object.values(Object.assign({}, ...((res.items ?? []) as Json[]).map((i) => i.movement?.mapData ?? {}))) as Json[];
  const out: Record<string, number> = {};
  for (const m of moves) {
    expect(m.kind, `movement ${m.id}'s kind`).toBe("MOVEMENT_KIND_CREATE_BATCH");
    out[id(m.batchId)] = (out[id(m.batchId)] ?? 0) + Number(m.delta ?? 0);
  }

  return out;
}

const NERACA = ["KAS_BANK", "PERSEDIAAN", "PIUTANG_ANTAR_TIM", "MODAL", "SELISIH"] as const;

/** S's Neraca this month (the current column, today) as its Owner — waits until it stands as `want`. */
async function neracaStands(want: Record<(typeof NERACA)[number], number>, what: string) {
  await expect
    .poll(
      async () => {
        const s = await read(ground.people.sOwner.token, BALANCE, ground.seller, "GROUP_TYPE_MONTHLY", THIS_MONTH.from);

        return Object.fromEntries(NERACA.map((l) => [l, (s.current.amounts[l] ?? 0) + 0]));
      },
      { timeout: 90_000, intervals: [1_000, 2_000, 3_000], message: `S's Neraca — ${what}` },
    )
    .toEqual(want);
}

/** CreatedBatchValueAsOf today, as `who` for `teamId`: [units, value]. */
async function createdValue(who: Person, teamId: string): Promise<[number, number]> {
  const res = await ok(who.token, `${A}/CreatedBatchValueAsOf`, { teamId, day: TODAY });

  return [Number(res.createdCount ?? 0), Number(res.createdValue ?? 0)];
}

// ── the ground ──────────────────────────────────────────────────────────────────────────────────────────────────────

test.beforeAll(async () => {
  test.setTimeout(240_000);

  // TeamCreate names an EXISTING person as the Owner, so both owners are made first in a scratch team of root's.
  const scratch = await team("TEAM_TYPE_SELLING", `E2E QB Scratch ${SUFFIX}`, `${T}X${SUFFIX}`, ROOT_USER_ID);
  const sOwner = await person(T, scratch, "sown", "ROLE_SELLING_ADMIN");
  const wOwner = await person(T, scratch, "wown", "ROLE_SELLING_ADMIN");

  ground.seller = await team("TEAM_TYPE_SELLING", `E2E QB Buat Batch Seller ${SUFFIX}`, `${T}S${SUFFIX}`, sOwner.id);
  ground.warehouse = await team("TEAM_TYPE_WAREHOUSE", `E2E QB Buat Batch Gudang ${SUFFIX}`, `${T}W${SUFFIX}`, wOwner.id);
  ground.other = await team("TEAM_TYPE_WAREHOUSE", `E2E QB Buat Batch Gudang Lain ${SUFFIX}`, `${T}V${SUFFIX}`, ROOT_USER_ID);

  ground.people = {
    sOwner,
    sAdmin: await person(T, ground.seller, "sadm", "ROLE_SELLING_ADMIN"),
    sCs: await person(T, ground.seller, "scs", "ROLE_SELLING_CS"),
    wOwner,
    wAdmin: await person(T, ground.warehouse, "wadm", "ROLE_WAREHOUSE_ADMIN"),
    wStaff: await person(T, ground.warehouse, "wstf", "ROLE_WAREHOUSE_STAFF"),
  };

  // W's fee and pair with S: what it loses of S's goods, it owes S (business_level §Warehouse 5).
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 1, minFee: 0 });

  ground.account = id(
    (
      await ok(sOwner.token, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.seller,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E QB Account 1 ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-QB-${SUFFIX}`,
        openingBalance: OPENING,
        openingOn: TODAY,
      })
    ).account.id,
  );
  ground.rack = id((await ok(wOwner.token, "inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `qb-${SUFFIX}` })).rack.id);
  ground.supplier = id(
    (await ok(sOwner.token, "supplier.v1.SupplierService/SupplierCreate", { teamId: ground.seller, name: `E2E QB Pemasok ${SUFFIX}` })).supplier.id,
  );

  const category = (await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E QB Buat Batch ${SUFFIX}` })).category.id;
  for (const [key, letter, name] of [
    ["celana", "C", "Celana Buat Batch"],
    ["topi", "T", "Topi Buat Batch"],
    ["kaos", "K", "Kaos Buat Batch"],
    // the screens' own product (#561): never stocked in W until #U's Terima
    ["sepatu", "P", "Sepatu Buat Batch"],
  ] as const) {
    const p = (
      await ok(sOwner.token, "product.v1.ProductService/ProductCreate", {
        teamId: ground.seller,
        productCodePart: `${T}${letter}${SUFFIX}`,
        name,
        categoryId: category,
      })
    ).product;
    ground.p[key] = { id: id(p.id), code: String(p.productCode), name };
  }
});

// ── create ──────────────────────────────────────────────────────────────────────────────────────────────────────────

test("selling owner creates a batch: at Tiba by its creator, no account, each line at its typed unit price, no money moved", async () => {
  const { sOwner, wStaff } = ground.people;
  const { celana, topi } = ground.p;

  // Before anything: Account 1's opening is the Kas and the Modal.
  await neracaStands({ KAS_BANK: OPENING, PERSEDIAAN: 0, PIUTANG_ANTAR_TIM: 0, MODAL: OPENING, SELISIH: 0 }, "before any batch");

  const res = await createBatch(sOwner, [line(celana, 3, 12_500, ground.supplier), line(topi, 2, 7_000)]);
  expect(res.status, `RestockRequestCreate: ${JSON.stringify(res.json)}`).toBe(200);
  const rr = res.json.request as Json;
  ground.rr.cb1 = rr;

  expect(rr.kind).toBe(KIND);
  expect(rr.status, "created straight at Tiba").toBe("RESTOCK_REQUEST_STATUS_ARRIVED");
  expect(id(rr.createdByUserId), "created by the Owner").toBe(sOwner.id);
  expect(id(rr.arrivedByUserId), "arrived by its creator, at create").toBe(sOwner.id);
  expect(id(rr.financeAccountId), "names no paying account").toBe("0");
  expect([rr.receipt ?? "", id(rr.shipmentId), Number(rr.shipmentCost ?? 0), rr.invoiceRefId ?? ""], "no parcel").toEqual(["", "0", 0, ""]);
  const items = (rr.items ?? []) as Json[];
  expect(
    items.map((it) => [id(it.productId), Number(it.count), Number(it.priceUnit), Number(it.total), id(it.supplierId)]),
    "each line at its TYPED unit price, total = price × count, the supplier kept",
  ).toEqual([
    [celana.id, 3, 12_500, 37_500, ground.supplier],
    [topi.id, 2, 7_000, 14_000, "0"],
  ]);

  // The warehouse sees it as a restock row of its own kind, waiting at Tiba for Terima.
  const seen = await detail(wStaff, ground.warehouse, rr.id);
  expect([seen.kind, seen.status]).toEqual([KIND, "RESTOCK_REQUEST_STATUS_ARRIVED"]);

  // No money moved and nothing is stock yet: the Neraca stands where it stood (a created batch is not in transit).
  await neracaStands({ KAS_BANK: OPENING, PERSEDIAAN: 0, PIUTANG_ANTAR_TIM: 0, MODAL: OPENING, SELISIH: 0 }, "created, before Terima");
});

test("selling admin · cs and every warehouse role cannot create a batch", async () => {
  const { sAdmin, sCs, wOwner, wAdmin, wStaff } = ground.people;
  const items = [line(ground.p.celana, 1, 1_000)];

  for (const [who, name] of [
    [sAdmin, "selling admin"],
    [sCs, "selling cs"],
  ] as const) {
    refused(await createBatch(who, items), "permission_denied", "createBatchOwnerOnly", name);
  }
  // The warehouse is not of the selling team at all: the request policy refuses it before the handler.
  for (const [who, name] of [
    [wOwner, "warehouse owner"],
    [wAdmin, "warehouse admin"],
    [wStaff, "warehouse staff"],
  ] as const) {
    refused(await createBatch(who, items), "permission_denied", "", name);
  }
});

test("a created batch names no account and has no parcel — each refused when sent; a restock still names its account", async () => {
  const { sOwner } = ground.people;
  const items = [line(ground.p.celana, 1, 1_000)];

  for (const [extra, what] of [
    [{ financeAccountId: ground.account }, "a paying account"],
    [{ receipt: `QBRESI${SUFFIX}` }, "a tracking number"],
    [{ receiptFile: "restock/qb-label.jpg" }, "a label photo"],
    [{ shipmentId: "1" }, "a courier"],
    [{ shipmentCost: 9_000 }, "shipping"],
    [{ invoiceRefId: `QBORD${SUFFIX}` }, "an Order ID"],
  ] as const) {
    refused(await createBatch(sOwner, items, extra), "invalid_argument", "", `created batch with ${what}`);
  }

  // A plain restock without its account is refused as before (a-restock-must-name-the-account-that-paid).
  refused(
    await send(sOwner.token, `${R}/RestockRequestCreate`, {
      teamId: ground.seller,
      warehouseId: ground.warehouse,
      kind: "RESTOCK_KIND_RESTOCK",
      items: [{ ...items[0], total: 1_000 }],
    }),
    "invalid_argument",
    "",
    "a restock with no account",
  );
});

// ── until Terima: edit, cancel; no parcel's acts ───────────────────────────────────────────────────────────────────

test("selling owner edits its lines until Terima at their typed price — the admin cannot, a parcel field cannot", async () => {
  const { sOwner, sAdmin } = ground.people;
  const { celana, topi } = ground.p;
  const rr = ground.rr.cb1!;
  const [c, t] = rr.items as Json[];
  const body = (items: Json[], extra: Json = {}) => ({ teamId: ground.seller, requestId: rr.id, warehouseId: ground.warehouse, items, ...extra });
  const lines = [
    { ...line(celana, 3, 12_500, ground.supplier), id: c!.id },
    { ...line(topi, 4, 8_000), id: t!.id },
  ];

  refused(await send(sAdmin.token, `${R}/RestockRequestUpdate`, body(lines)), "permission_denied", "createBatchOwnerOnly", "the admin's edit");
  refused(
    await send(sOwner.token, `${R}/RestockRequestUpdate`, body(lines, { receipt: `QBRESI${SUFFIX}` })),
    "failed_precondition",
    "restockArrivedLinesOnly",
    "an edit adding a tracking number",
  );

  const edited = (await ok(sOwner.token, `${R}/RestockRequestUpdate`, body(lines))).request as Json;
  expect(
    ((edited.items ?? []) as Json[]).map((it) => [id(it.productId), Number(it.count), Number(it.priceUnit), Number(it.total)]),
    "Topi now 4 at its typed Rp 8.000",
  ).toEqual([
    [celana.id, 3, 12_500, 37_500],
    [topi.id, 4, 8_000, 32_000],
  ]);
  expect([edited.kind, edited.status]).toEqual([KIND, "RESTOCK_REQUEST_STATUS_ARRIVED"]);
  ground.rr.cb1 = edited;
});

test("selling owner cancels a created batch at Tiba — nothing refunded; root may create one, the admin cannot cancel it", async () => {
  const { sOwner, sAdmin } = ground.people;

  // Root, outside the team, creates one (an override, stamped as such).
  const created = await send(await root(), `${R}/RestockRequestCreate`, {
    teamId: ground.seller,
    warehouseId: ground.warehouse,
    kind: KIND,
    items: [line(ground.p.topi, 1, 5_000)],
  });
  expect(created.status, `root's created batch: ${JSON.stringify(created.json)}`).toBe(200);
  const rr = created.json.request as Json;
  expect([rr.kind, rr.status]).toEqual([KIND, "RESTOCK_REQUEST_STATUS_ARRIVED"]);
  // `created_by_is_override` is LIST ONLY (restock_request.proto): the Owner reads the override on Detail's trail,
  // whose first row is the create's.
  const logs = ((await detail(sOwner, ground.seller, String(rr.id))).logs ?? []) as Json[];
  const first = [...logs].sort((a, b) => Number(a.id) - Number(b.id))[0];
  expect(first?.isOverride, `the trail's first row: ${JSON.stringify(logs)}`).toBe(true);

  const cancel = (who: Person) => send(who.token, `${R}/RestockRequestCancel`, { teamId: ground.seller, requestId: rr.id });
  refused(await cancel(sAdmin), "permission_denied", "createBatchOwnerOnly", "the admin's cancel");

  const res = await cancel(sOwner);
  expect(res.status, `the Owner's cancel: ${JSON.stringify(res.json)}`).toBe(200);
  expect((res.json.request as Json).status).toBe("RESTOCK_REQUEST_STATUS_CANCELLED");

  refused(await cancel(sOwner), "failed_precondition", "createdBatchNotOpen", "a second cancel");

  // Nothing was paid, so nothing comes back: Kas and the Neraca stand.
  await neracaStands({ KAS_BANK: OPENING, PERSEDIAAN: 0, PIUTANG_ANTAR_TIM: 0, MODAL: OPENING, SELISIH: 0 }, "after the cancel");
});

test("a created batch is never signed for at the door, given up as lost, or resolved", async () => {
  const { sOwner, wOwner } = ground.people;
  const rr = ground.rr.cb1!;

  refused(
    await send(wOwner.token, `${R}/RestockRequestArrive`, { teamId: ground.warehouse, requestId: rr.id }),
    "failed_precondition",
    "restockIsCreatedBatch",
    "Tandai Tiba",
  );
  refused(
    await send(sOwner.token, `${R}/RestockRequestMarkLost`, { teamId: ground.seller, requestId: rr.id, description: "hilang" }),
    "failed_precondition",
    "restockIsCreatedBatch",
    "Hilang",
  );
  refused(
    await send(sOwner.token, `${R}/RestockResolutionCreate`, {
      teamId: ground.seller,
      restockId: rr.id,
      type: "RESTOCK_RESOLUTION_TYPE_REFUND",
      refundAmount: 1_000,
      financeAccountId: ground.account,
      idempotencyKey: `qb-refund-${SUFFIX}`,
    }),
    "failed_precondition",
    "restockIsCreatedBatch",
    "a refund",
  );
});

// ── Terima ──────────────────────────────────────────────────────────────────────────────────────────────────────────

test("warehouse staff receives a created batch: no courier's charge; one batch per line at the typed price, Buat Batch #N", async () => {
  const { sOwner, wStaff, wOwner } = ground.people;
  const { celana, topi } = ground.p;
  const rr = ground.rr.cb1!;

  refused(
    await send(wStaff.token, `${R}/RestockRequestAccept`, acceptBody(rr, { warehouseAdditionalCost: 5_000 })),
    "invalid_argument",
    "createdBatchNoCourier",
    "a courier's charge at Terima",
  );

  const expires = `${Number(TODAY.slice(0, 4)) + 1}${TODAY.slice(4)}`;
  const accepted = (await ok(wStaff.token, `${R}/RestockRequestAccept`, acceptBody(rr, {}, expires))).request as Json;
  expect([accepted.kind, accepted.status, id(accepted.acceptedByUserId)]).toEqual([KIND, "RESTOCK_REQUEST_STATUS_ACCEPTED", wStaff.id]);

  for (const [p, count, price, supplier] of [
    [celana, 3, 12_500, ground.supplier],
    [topi, 4, 8_000, "0"],
  ] as const) {
    const all = Object.values(await batchesOf(p));
    expect(all, `${p.name}: one batch`).toHaveLength(1);
    const b = all[0]!;
    expect(
      [b.origin, id(b.deliveryId), Number(b.unitCost), Number(b.arrived), Number(b.ready), id(b.supplierId), Number(b.expiresOnUnix ?? 0) > 0],
      `${p.name}'s batch: Buat Batch #${rr.id} at the typed price, its expiry typed at the accept`,
    ).toEqual(["BATCH_ORIGIN_CREATE_BATCH", id(rr.id), price, count, count, supplier, true]);

    const owned = Object.values(await ownerBatchesOf(p));
    expect(owned.map((o) => [o.origin, id(o.deliveryId), Number(o.unitCost)]), `${p.name} on the owner's batch list`).toEqual([
      ["BATCH_ORIGIN_CREATE_BATCH", id(rr.id), price],
    ]);
  }
  // Its history is its own kind.
  const celanaBatch = Object.keys(await batchesOf(celana))[0]!;
  expect(await createBatchMovesOf(celana), "Celana's history: +3 of the created batch's own kind").toEqual({ [celanaBatch]: 3 });

  // After Terima it is no longer the Owner's to edit or cancel.
  refused(
    await send(sOwner.token, `${R}/RestockRequestCancel`, { teamId: ground.seller, requestId: rr.id }),
    "failed_precondition",
    "createdBatchNotOpen",
    "a cancel after Terima",
  );

  // The Neraca: Persediaan +69.500 and Modal +69.500 — the goods the Owner brought in; Kas untouched, Selisih 0.
  await neracaStands(
    { KAS_BANK: OPENING, PERSEDIAAN: 69_500, PIUTANG_ANTAR_TIM: 0, MODAL: OPENING + 69_500, SELISIH: 0 },
    "after created batch #1's Terima",
  );
  expect(await createdValue(sOwner, ground.seller), "S's created batches by today: 7 units, Rp 69.500").toEqual([7, 69_500]);
  expect(await createdValue(wOwner, ground.warehouse), "a warehouse owns no created batch").toEqual([0, 0]);
});

// ── an open loss, claimed first ─────────────────────────────────────────────────────────────────────────────────────

test("the open losses a created batch claims: read for the selling owner only", async () => {
  const { sOwner, sAdmin, sCs, wOwner, wStaff, wAdmin } = ground.people;
  const { kaos, celana } = ground.p;

  // Two plain restocks of Kaos into W, paid from Account 1: 2 at Rp 10.000 (K1), then 1 at Rp 12.000 (K2).
  for (const [key, count, total] of [
    ["K1", 2, 20_000],
    ["K2", 1, 12_000],
  ] as const) {
    const raised = (
      await ok(sOwner.token, `${R}/RestockRequestCreate`, {
        teamId: ground.seller,
        warehouseId: ground.warehouse,
        financeAccountId: ground.account,
        items: [{ productId: kaos.id, productCode: kaos.code, name: kaos.name, count, total }],
      })
    ).request as Json;
    expect(raised.kind, "a plain restock reads as one").toBe("RESTOCK_KIND_RESTOCK");
    const before = new Set(Object.keys(await batchesOf(kaos)));
    await accept(raised);
    const minted = Object.keys(await batchesOf(kaos)).filter((b) => !before.has(b));
    expect(minted, `${key}: one new batch`).toHaveLength(1);
    ground.k[key] = minted[0]!;
  }

  expect(await openLosses(sOwner, ground.warehouse, [kaos, celana]), "no loss yet").toEqual({});
  ground.pairBefore = await pair();

  // W loses K2's 1 FIRST (the oldest loss), then K1's 2 — the older batch's units are the NEWER loss.
  const lose = (batchId: string, quantity: number, why: string) =>
    ok(wAdmin.token, `${I}/StockAdjust`, {
      warehouseId: ground.warehouse,
      productId: kaos.id,
      rackId: ground.rack,
      reasonType: "STOCK_ADJUST_REASON_LOST",
      batchId,
      quantity,
      reason: `${why} ${SUFFIX}`,
    });
  await lose(ground.k.K2, 1, "hilang dari rak, yang pertama");
  await lose(ground.k.K1, 2, "hilang dari rak, yang kedua");

  expect(await openLosses(sOwner, ground.warehouse, [kaos, celana]), "Kaos: 3 lost here and open; Celana none").toEqual({ [kaos.id]: 3 });
  expect(await openLosses(sOwner, ground.other, [kaos, celana]), "another warehouse: none").toEqual({});
  await expect.poll(pair, { timeout: 60_000, message: "W owes S the 3 lost at their price" }).toBeCloseTo(ground.pairBefore - 32_000, 3);

  for (const [who, name] of [
    [sAdmin, "selling admin"],
    [sCs, "selling cs"],
    [wOwner, "warehouse owner"],
    [wStaff, "warehouse staff"],
  ] as const) {
    refused(
      await send(who.token, `${R}/CreatedBatchOpenLosses`, { teamId: ground.seller, warehouseId: ground.warehouse, productIds: [kaos.id] }),
      "permission_denied",
      "",
      `${name}'s open-loss read`,
    );
  }

  // The Neraca: Kas −32.000 (the two restocks), the lost goods now owed by W — Persediaan as before, Selisih 0.
  await neracaStands(
    { KAS_BANK: OPENING - 32_000, PERSEDIAAN: 69_500, PIUTANG_ANTAR_TIM: 32_000, MODAL: OPENING + 69_500, SELISIH: 0 },
    "after the restocks and the losses",
  );
});

test("a created batch's Terima claims the oldest open loss first, back into its batch at its price, and mints only the rest", async () => {
  const { sOwner } = ground.people;
  const { kaos } = ground.p;
  const { K1, K2 } = ground.k;

  // #5 — Kaos 2 at Rp 15.000: claims K2's 1 (the oldest loss), then 1 of K1's 2; nothing left to mint.
  const cb5 = (await createBatch(sOwner, [line(kaos, 2, 15_000)])).json.request as Json;
  expect(cb5?.status, "created batch #5").toBe("RESTOCK_REQUEST_STATUS_ARRIVED");
  expect(await openLosses(sOwner, ground.warehouse, [kaos]), "creating claims nothing — Terima does").toEqual({ [kaos.id]: 3 });
  await accept(cb5);

  let b = await batchesOf(kaos);
  expect(Object.keys(b).sort(), "no batch minted — both units went back into old batches").toEqual([K1, K2].sort());
  expect([Number(b[K2]!.ready), Number(b[K1]!.ready)], "K2 back to 1 (its loss the oldest), K1 to 1 of its 2").toEqual([1, 1]);
  expect([Number(b[K2]!.unitCost), Number(b[K1]!.unitCost)], "each at its own price, never the typed Rp 15.000").toEqual([12_000, 10_000]);
  expect(await openLosses(sOwner, ground.warehouse, [kaos]), "1 of K1's loss still open").toEqual({ [kaos.id]: 1 });
  await expect
    .poll(pair, { timeout: 60_000, message: "the warehouse's debt given back: Rp 12.000 + Rp 10.000" })
    .toBeCloseTo(ground.pairBefore - 10_000, 3);

  // #6 — Kaos 4 at Rp 15.000: claims K1's last lost unit, mints the 3 left at the typed price.
  const cb6 = (await createBatch(sOwner, [line(kaos, 4, 15_000)])).json.request as Json;
  await accept(cb6);

  b = await batchesOf(kaos);
  const minted = Object.keys(b).filter((x) => x !== K1 && x !== K2);
  expect(minted, "one batch minted, for the units left over").toHaveLength(1);
  ground.k.K3 = minted[0]!;
  const k3 = b[ground.k.K3]!;
  expect(
    [k3.origin, id(k3.deliveryId), Number(k3.unitCost), Number(k3.arrived), Number(k3.ready)],
    `the minted batch: Buat Batch #${cb6.id}, 3 at Rp 15.000`,
  ).toEqual(["BATCH_ORIGIN_CREATE_BATCH", id(cb6.id), 15_000, 3, 3]);
  expect([Number(b[K1]!.ready), Number(b[K2]!.ready)], "K1 whole again, K2 too").toEqual([2, 1]);
  expect(await openLosses(sOwner, ground.warehouse, [kaos]), "no loss open").toEqual({});
  await expect.poll(pair, { timeout: 60_000, message: "the whole Rp 32.000 given back" }).toBeCloseTo(ground.pairBefore, 3);

  // Every unit the two Terimas put back or minted is of the created batch's own kind, in its own batch.
  expect(await createBatchMovesOf(kaos), "Kaos's create-batch moves per batch").toEqual({ [K1]: 2, [K2]: 1, [ground.k.K3]: 3 });
  ground.rr.cb5 = cb5;
  ground.rr.cb6 = cb6;
});

// ── what reads it ───────────────────────────────────────────────────────────────────────────────────────────────────

test("the selling Neraca's Modal holds the created batches' value at Terima — Selisih 0; Analytic's Restock leaves them out", async () => {
  const { sOwner } = ground.people;

  // Persediaan: Celana 37.500 + Topi 32.000 + K1 2 × 10.000 + K2 1 × 12.000 + K3 3 × 15.000 = 146.500. Modal: the
  // opening + #1's 69.500 + #6's minted 45.000 (#5 minted nothing — its units went back into K1 and K2).
  await neracaStands(
    { KAS_BANK: OPENING - 32_000, PERSEDIAAN: 146_500, PIUTANG_ANTAR_TIM: 0, MODAL: OPENING + 69_500 + 45_000, SELISIH: 0 },
    "after every Terima",
  );
  expect(await createdValue(sOwner, ground.seller), "S's created batches by today: 10 minted, Rp 114.500").toEqual([10, 114_500]);

  const metric = async (metricId: string) => {
    const res = await ok(sOwner.token, `${A}/MetricData`, {
      teamId: ground.seller,
      groupBy: "GROUP_TYPE_SUMMARY",
      filters: [{ dateRangeFilter: { dateMin: TODAY, dateMax: TODAY } }],
      metricIds: [metricId],
    });
    return ((res.metricDatas ?? []) as Json[])[0] ?? {};
  };

  // Analytic's Restock: the two plain restocks only — 3 units, Rp 32.000, 2 raised; never a created batch.
  const restock = (await metric("metrics/inventory/restock")).restockSummary ?? {};
  expect(
    [Number(restock.orderedCount ?? 0), Number(restock.createdTransactionCount ?? 0), Number(restock.acceptedCount ?? 0), Number(restock.acceptedValue ?? 0)],
    "Restock: ordered, raised, accepted units and value",
  ).toEqual([3, 2, 3, 32_000]);

  // Ready stock counts it as any batch: 3 + 4 + 6 units, Rp 146.500.
  const ready = (await metric("metrics/inventory/ready")).readySummary ?? {};
  expect([Number(ready.onHandCount ?? 0), Number(ready.onHandValue ?? 0)], "Ready: on hand, its value").toEqual([13, 146_500]);
});

// ── the screens (#561) ──────────────────────────────────────────────────────────────────────────────────────────────
//
// Each test signs its person in on a fresh page and clicks what they would; the server's answer and the restock's own
// Detail are read back, never trusted from the screen alone. Nothing above reads a figure these move.

const W_NAME = `E2E QB Buat Batch Gudang ${SUFFIX}`;
const W_CODE = `${T}W${SUFFIX}`;
const S_CODE = `${T}S${SUFFIX}`;

/** A NEW page signed in as `who` in `teamId` — its own context, so no earlier session on a page can renew over it. */
async function freshPage(browser: Browser, who: Person, teamId: string): Promise<Page> {
  const page = await browser.newPage();
  await signInAs(page, who.username, PASSWORD, teamId);

  return page;
}

/** The answer of `method` the page waits for while `act` runs (its request is `res.request()`). */
async function answered(page: Page, method: string, act: () => Promise<unknown>): Promise<Response> {
  const [res] = await Promise.all([page.waitForResponse((r) => r.url().endsWith(`/warehouse.${method}`)), act()]);

  return res;
}

/** The form's products: ticked in the picker, then confirmed. */
async function pickProducts(page: Page, products: Product[]) {
  await page.getByTestId("restock-pick-products").click();
  for (const p of products) await tick(page, p.code);
  await page.getByTestId("product-picker-confirm").click();
}

/** Which of the form's `count` lines holds `p` — a line's card names its product's code. */
async function lineOf(page: Page, p: Product, count: number): Promise<number> {
  await expect(page.getByTestId(`restock-line-${count - 1}`)).toBeVisible();
  for (let i = 0; i < count; i++) {
    if ((await page.getByTestId(`restock-line-${i}`).innerText()).includes(p.code)) return i;
  }
  throw new Error(`no line of the form names ${p.code}`);
}

/** The selling list's row of `rid` with its ⋯ open — waited on until the menu has drawn its items (Catatan, anyone's). */
async function openRowMenu(page: Page, rid: string) {
  await page.goto("/inventories/restock");
  const row = page.getByTestId(`restock-row-${rid}`);
  await expect(row).toBeVisible();
  await row.getByTestId(`restock-actions-${rid}`).click();
  await expect(page.getByTestId(`restock-action-notes-${rid}`)).toBeVisible();

  return row;
}

test("selling owner creates a batch on screen: Produk ▸ Batch › Create Batch — no payment or parcel, each line at its unit price, an open loss said under its line", async ({
  page,
}) => {
  const { sOwner, wAdmin } = ground.people;
  const { celana, sepatu } = ground.p;

  // GIVEN — W loses 2 of created batch #1's Celana: an open loss of 2 there, none of Sepatu.
  const celanaBatch = Object.keys(await batchesOf(celana))[0]!;
  await ok(wAdmin.token, `${I}/StockAdjust`, {
    warehouseId: ground.warehouse,
    productId: celana.id,
    rackId: ground.rack,
    reasonType: "STOCK_ADJUST_REASON_LOST",
    batchId: celanaBatch,
    quantity: 2,
    reason: `dua celana hilang dari rak ${SUFFIX}`,
  });
  expect(await openLosses(sOwner, ground.warehouse, [celana, sepatu]), "Celana: 2 lost and open").toEqual({ [celana.id]: 2 });

  // WHEN — Produk ▸ Batch › Create Batch.
  await signInAs(page, sOwner.username, PASSWORD, ground.seller);
  await page.goto("/products/batches");
  await page.getByTestId("open-create-batch").click();
  await expect(page).toHaveURL(/\/products\/batches\/new$/);
  await expect(page.getByTestId("create-batch-page")).toBeVisible();

  await test.step("regression: the restock form trimmed — Create Batch, no paying account, no parcel", async () => {
    await expect(page.getByRole("heading", { name: "Create Batch", exact: true })).toBeVisible();
    await expect(page.getByTestId("create-batch-subtitle")).toContainText("no payment");
    for (const gone of ["restock-finance-account", "restock-courier", "restock-receipt", "restock-shipping-cost", "submit-restock"]) {
      await expect(page.getByTestId(gone), `${gone} is not drawn`).toHaveCount(0);
    }
  });

  // …Celana and Sepatu, warehouse W, each line's count and UNIT price, a note.
  await pickProducts(page, [celana, sepatu]);
  const c = await lineOf(page, celana, 2);
  const s = await lineOf(page, sepatu, 2);
  await pickTeam(page, page.getByTestId("restock-warehouse"), W_CODE);
  await page.getByTestId(`restock-qty-${c}`).fill("5");
  await page.getByTestId(`restock-unit-price-${c}`).fill("15000");
  await page.getByTestId(`restock-qty-${s}`).fill("5");
  await page.getByTestId(`restock-unit-price-${s}`).fill("20000");
  await page.getByTestId("restock-note").fill(`Stok awal saat mulai pakai aplikasi ${SUFFIX}`);

  await test.step("regression: Celana's open loss is said under its line — 2 claimed back first, the rest a new batch; Sepatu's line says nothing", async () => {
    const notice = page.getByTestId(`restock-line-${c}-open-loss-text`);
    const opening = `2 units lost at ${W_NAME} are still open — claimed back to their batch first.`;
    await expect(notice).toHaveText(`${opening} The other 3 units become a new batch.`);
    await expect(page.getByTestId(`restock-line-${s}-open-loss`)).toHaveCount(0);

    // The second sentence follows the count typed: 2, all claimed back — no new batch from this line.
    await page.getByTestId(`restock-qty-${c}`).fill("2");
    await expect(notice).toHaveText(`${opening} No new batch comes from this line.`);
    await page.getByTestId(`restock-qty-${c}`).fill("5");
    await expect(notice).toHaveText(`${opening} The other 3 units become a new batch.`);
  });

  await expect(page.getByTestId("restock-form-ready")).toBeVisible();
  const res = await answered(page, `${R}/RestockRequestCreate`, () => page.getByTestId("submit-create-batch").click());
  const body = await res.json();
  expect(res.status(), JSON.stringify(body)).toBe(200);

  await test.step("regression: sent as a created batch — no account, no parcel, each line's typed unit price", async () => {
    const sent = res.request().postDataJSON() as Json;
    expect.soft(sent.kind).toBe(KIND);
    expect.soft(id(sent.teamId)).toBe(ground.seller);
    expect.soft(id(sent.warehouseId)).toBe(ground.warehouse);
    expect.soft([id(sent.financeAccountId), sent.receipt ?? "", id(sent.shipmentId), sent.invoiceRefId ?? ""]).toEqual(["0", "", "0", ""]);
    expect
      .soft(((sent.items ?? []) as Json[]).map((it) => [id(it.productId), Number(it.count), Number(it.priceUnit)]).sort())
      .toEqual(
        [
          [celana.id, 5, 15_000],
          [sepatu.id, 5, 20_000],
        ].sort(),
      );
  });

  await test.step("regression: Batch created — back on Produk ▸ Batch", async () => {
    await expect(page.getByText("Batch created — waiting for the warehouse's Accept")).toBeVisible();
    await expect(page).toHaveURL(/\/products\/batches$/);
  });

  // THEN — the server holds it as a created batch at Tiba, by the Owner, each line at its typed price.
  const rr = await detail(sOwner, ground.seller, id(body.request.id));
  expect([rr.kind, rr.status, id(rr.createdByUserId), id(rr.financeAccountId)]).toEqual([
    KIND,
    "RESTOCK_REQUEST_STATUS_ARRIVED",
    sOwner.id,
    "0",
  ]);
  expect(
    ((rr.items ?? []) as Json[]).map((it) => [id(it.productId), Number(it.count), Number(it.priceUnit), Number(it.total)]).sort(),
  ).toEqual(
    [
      [celana.id, 5, 15_000, 75_000],
      [sepatu.id, 5, 20_000, 100_000],
    ].sort(),
  );
  ground.rr.ui = rr;
});

test("root creates a batch for a selling team on screen: Create Batch › the team picked on the form", async ({ page }) => {
  const { topi } = ground.p;

  await signInAs(page, ROOT_USERNAME, ROOT_PASSWORD, "1");
  await page.goto("/products/batches");
  await page.getByTestId("open-create-batch").click();
  await expect(page.getByTestId("restock-form-pick-team")).toBeVisible();
  await pickTeam(page, page.getByTestId("restock-form-team-picker"), S_CODE);
  await expect(page.getByTestId("create-batch-page")).toBeVisible();

  await pickProducts(page, [topi]);
  await expect(page.getByTestId("restock-line-0")).toContainText(topi.code);
  await pickTeam(page, page.getByTestId("restock-warehouse"), W_CODE);
  await page.getByTestId("restock-qty-0").fill("1");
  await page.getByTestId("restock-unit-price-0").fill("5000");
  await expect(page.getByTestId("restock-form-ready")).toBeVisible();

  const res = await answered(page, `${R}/RestockRequestCreate`, () => page.getByTestId("submit-create-batch").click());
  const body = await res.json();
  expect(res.status(), JSON.stringify(body)).toBe(200);
  const sent = res.request().postDataJSON() as Json;
  expect([sent.kind, id(sent.teamId), id(sent.warehouseId)], "for S, into W").toEqual([KIND, ground.seller, ground.warehouse]);

  const rr = await detail(ground.people.sOwner, ground.seller, id(body.request.id));
  expect([rr.kind, rr.status]).toEqual([KIND, "RESTOCK_REQUEST_STATUS_ARRIVED"]);
  expect(((rr.items ?? []) as Json[]).map((it) => [id(it.productId), Number(it.count), Number(it.priceUnit)])).toEqual([[topi.id, 1, 5_000]]);
  ground.rr.root = rr;
});

test("both restock lists draw a created batch at Tiba as Create Batch over no shipping — the warehouse's step is Accept", async ({ page, browser }) => {
  const { sOwner, wStaff } = ground.people;
  const rid = id(ground.rr.ui!.id);

  await signInAs(page, sOwner.username, PASSWORD, ground.seller);
  await page.goto("/inventories/restock");
  const mine = page.getByTestId(`restock-row-${rid}`);
  await expect(mine).toBeVisible();
  await test.step("regression: the selling list — at Tiba, the teal Create Batch badge over no shipping, no resi", async () => {
    await expect.soft(mine.getByTestId("restock-status-4")).toBeVisible();
    await expect.soft(mine.getByTestId(`restock-created-batch-${rid}-badge`)).toHaveText("Create Batch");
    await expect.soft(mine.getByTestId(`restock-created-batch-${rid}-none`)).toHaveText("no shipping");
    await expect.soft(mine.getByTestId(`restock-receipt-${rid}`)).toHaveCount(0);
  });

  const wh = await freshPage(browser, wStaff, ground.warehouse);
  await wh.goto("/inventories/restock?status=all");
  await expect(wh.getByTestId("restock-inbound-page")).toBeVisible();
  const theirs = wh.getByTestId(`restock-row-${rid}`);
  await expect(theirs).toBeVisible();
  await test.step("regression: the warehouse's list — at Tiba, the same badge, no resi; its one step is Accept", async () => {
    await expect.soft(theirs.getByTestId("restock-status-4")).toBeVisible();
    await expect.soft(theirs.getByTestId(`restock-created-batch-${rid}-badge`)).toHaveText("Create Batch");
    await expect.soft(theirs.getByTestId(`restock-created-batch-${rid}-none`)).toHaveText("no shipping");
    await expect.soft(theirs.getByTestId(`restock-receipt-${rid}`)).toHaveCount(0);
    await expect.soft(theirs.getByTestId(`restock-action-accept-${rid}`)).toHaveText("Accept");
    await expect.soft(theirs.getByTestId(`restock-action-sign-${rid}`)).toHaveCount(0);
  });
  await wh.close();
});

test("selling admin · cs reach no Create Batch and get no edit or cancel on a created batch; a warehouse is sent to its own batch list", async ({
  browser,
}) => {
  const { sAdmin, sCs, wStaff } = ground.people;
  const rid = id(ground.rr.ui!.id);

  for (const [who, name] of [
    [sAdmin, "selling admin"],
    [sCs, "selling cs"],
  ] as const) {
    const page = await freshPage(browser, who, ground.seller);
    await test.step(`regression: ${name} — no Create Batch on Produk ▸ Batch; its address lands back there`, async () => {
      await page.goto("/products/batches");
      // the list drawn means the team (and the role) is read — #1's batches are S's
      await expect(page.getByTestId("selling-batches-table")).toBeVisible();
      await expect(page.getByTestId("open-create-batch")).toHaveCount(0);
      await page.goto("/products/batches/new");
      await expect(page).toHaveURL(/\/products\/batches$/);
      await expect(page.getByTestId("create-batch-page")).toHaveCount(0);
    });

    await test.step(`regression: ${name} — a created batch's ⋯ offers no Edit Lines and no Cancel`, async () => {
      await openRowMenu(page, rid);
      await expect(page.getByTestId(`restock-action-edit-lines-${rid}`)).toHaveCount(0);
      await expect(page.getByTestId(`restock-action-cancel-${rid}`)).toHaveCount(0);
      await page.keyboard.press("Escape");
    });
    await page.close();
  }

  await test.step("regression: a warehouse opening the form's address lands on its own batch list", async () => {
    const page = await freshPage(browser, wStaff, ground.warehouse);
    await page.goto("/products/batches/new");
    await expect(page).toHaveURL(/\/inventories\/batches$/);
    await page.close();
  });
});

test("selling owner edits a created batch from the row's ⋯: Edit Create Batch, its lines at their unit price, no payment", async ({ page }) => {
  const { sOwner } = ground.people;
  const { celana, sepatu } = ground.p;
  const rid = id(ground.rr.ui!.id);

  await signInAs(page, sOwner.username, PASSWORD, ground.seller);
  await openRowMenu(page, rid);
  await expect(page.getByTestId(`restock-action-cancel-${rid}`)).toBeVisible();
  await page.getByTestId(`restock-action-edit-lines-${rid}`).click();
  await expect(page).toHaveURL(new RegExp(`/inventories/restock/${rid}/edit$`));
  await expect(page.getByTestId("restock-edit-page")).toBeVisible();

  const c = await lineOf(page, celana, 2);
  const s = await lineOf(page, sepatu, 2);
  await test.step("regression: Edit Create Batch — each line at its stored unit price, no payment; the open loss said here too", async () => {
    await expect.soft(page.getByRole("heading", { name: "Edit Create Batch", exact: true })).toBeVisible();
    await expect.soft(page.getByTestId(`restock-unit-price-${c}`)).toHaveValue(/^15\.?000$/);
    await expect.soft(page.getByTestId(`restock-unit-price-${s}`)).toHaveValue(/^20\.?000$/);
    await expect.soft(page.getByTestId("restock-finance-account")).toHaveCount(0);
    await expect.soft(page.getByTestId(`restock-line-${c}-open-loss-text`)).toContainText(`2 units lost at ${W_NAME}`);
  });

  // WHEN — Sepatu 5 → 6, saved.
  await page.getByTestId(`restock-qty-${s}`).fill("6");
  await expect(page.getByTestId("restock-form-ready")).toBeVisible();
  const res = await answered(page, `${R}/RestockRequestUpdate`, () => page.getByTestId("submit-restock").click());
  expect(res.status(), await res.text()).toBe(200);

  // THEN — still a created batch at Tiba; Sepatu 6 at its Rp 20.000, Celana untouched.
  const rr = await detail(sOwner, ground.seller, rid);
  expect([rr.kind, rr.status]).toEqual([KIND, "RESTOCK_REQUEST_STATUS_ARRIVED"]);
  expect(
    ((rr.items ?? []) as Json[]).map((it) => [id(it.productId), Number(it.count), Number(it.priceUnit), Number(it.total)]).sort(),
  ).toEqual(
    [
      [celana.id, 5, 15_000, 75_000],
      [sepatu.id, 6, 20_000, 120_000],
    ].sort(),
  );
  ground.rr.ui = rr;
});

test("selling owner cancels a created batch from the row's ⋯ — no money question, nothing comes back", async ({ page }) => {
  const { sOwner } = ground.people;
  const rid = id(ground.rr.root!.id);

  await signInAs(page, sOwner.username, PASSWORD, ground.seller);
  const row = await openRowMenu(page, rid);
  await page.getByTestId(`restock-action-cancel-${rid}`).click();

  const dialog = page.getByRole("alertdialog", { name: `Cancel Create Batch #${rid}`, exact: true });
  await expect(dialog).toBeVisible();
  await test.step("regression: Cancel Create Batch #N — no money question, the line says why", async () => {
    await expect.soft(page.getByTestId("restock-cancel-no-money")).toHaveText("No money comes back — this batch paid nothing.");
    await expect.soft(page.getByTestId("restock-cancel-money")).toHaveCount(0);
    await expect.soft(page.getByTestId("confirm-action")).toBeEnabled();
  });

  const res = await answered(page, `${R}/RestockRequestCancel`, () => page.getByTestId("confirm-action").click());
  expect(res.status(), await res.text()).toBe(200);
  expect(Boolean((res.request().postDataJSON() as Json).moneyReturned), "no money returned").toBe(false);
  await expect(dialog).toHaveCount(0);
  await expect(row.getByTestId("restock-status-3")).toBeVisible();
  expect((await detail(sOwner, ground.seller, rid)).status).toBe("RESTOCK_REQUEST_STATUS_CANCELLED");
});

test("warehouse admin reporting a found of a product its team never stocked here is told both ways in", async ({ page }) => {
  const { wAdmin } = ground.people;
  const { sepatu } = ground.p;

  // GIVEN — Sepatu is on #U, waiting at Tiba: W has never held a batch of it.
  expect(Object.keys(await batchesOf(sepatu)), "no Sepatu batch in W").toHaveLength(0);

  // WHEN — Sepatu's page in W › Adjust › the rack, Found, 1, a note › Send for Approval.
  await signInAs(page, wAdmin.username, PASSWORD, ground.warehouse);
  await page.goto(`/inventories/products/${sepatu.id}`);
  await expect(page.getByTestId("warehouse-product-page")).toBeVisible();
  await page.getByTestId("wp-action-adjust").click();
  const dialog = page.getByTestId("adjust-dialog");
  await expect(dialog).toBeVisible();
  await pickRack(dialog, ground.rack);
  await dialog.getByTestId("adjust-reason-option-found").click();
  await dialog.getByTestId("adjust-amount").fill("1");
  await dialog.getByTestId("adjust-reason").fill(`sepatu ketemu di rak ${SUFFIX}`);
  const res = await answered(page, "inventory.v1.FoundRequestService/FoundRequestCreate", () => dialog.getByTestId("submit-adjust").click());

  // THEN — refused (found_never_stocked_here), in words naming both ways in: a restock, or the team's Owner's batch.
  expect(res.status(), "refused").not.toBe(200);
  await expect(dialog.getByTestId("adjust-error")).toContainText(
    "was never stocked here for its team — bring it in by restock, or its team's Owner creates a batch.",
  );
});

test("warehouse staff accepts a created batch on screen: no courier's charge; it reads Create Batch #N on both batch lists, its pages and its ledger", async ({
  page,
  browser,
}) => {
  const { sOwner, wStaff } = ground.people;
  const { celana, sepatu } = ground.p;
  const rr = ground.rr.ui!;
  const rid = id(rr.id);
  const celanaFirst = Object.keys(await batchesOf(celana));
  expect(celanaFirst, "Celana: #1's batch alone").toHaveLength(1);

  // WHEN — the row's Accept › every line counted whole onto the rack › Accept.
  await signInAs(page, wStaff.username, PASSWORD, ground.warehouse);
  await page.goto("/inventories/restock?status=all");
  await page.getByTestId(`restock-row-${rid}`).getByTestId(`restock-action-accept-${rid}`).click();
  await expect(page).toHaveURL(new RegExp(`/inventories/restock/${rid}/accept$`));
  for (const p of [celana, sepatu]) await expect(page.getByTestId(`accept-line-${p.id}`)).toBeVisible();

  await test.step("regression: the Accept page draws no courier's charge part — nothing came by courier", async () => {
    await expect(page.getByTestId("accept-courier")).toHaveCount(0);
    await expect(page.getByTestId("accept-courier-none")).toHaveCount(0);
    await expect(page.getByTestId("accept-courier-add")).toHaveCount(0);
  });

  for (const p of [celana, sepatu]) {
    await page.getByTestId(`accept-all-arrived-${p.id}`).click();
    await pickRack(page.getByTestId(`accept-placement-${p.id}-0`), ground.rack);
    await expect(page.getByTestId(`accept-balanced-${p.id}`)).toBeVisible();
  }
  await page.getByTestId("accept-submit").click();
  const res = await answered(page, `${R}/RestockRequestAccept`, () => page.getByTestId("confirm-action").click());
  expect(res.status(), await res.text()).toBe(200);
  expect(Number((res.request().postDataJSON() as Json).warehouseAdditionalCost ?? 0), "no charge sent").toBe(0);
  // Back where Accept was opened — the list (a-form-returns-where-it-was-opened).
  await expect(page).toHaveURL(/\/inventories\/restock\?status=all$/);

  // THEN — Celana's 2 went back into #1's batch (the open loss), its 3 left minted at Rp 15.000; Sepatu's 6 at Rp 20.000.
  const celanaNow = await batchesOf(celana);
  const celanaNew = Object.keys(celanaNow).filter((b) => !celanaFirst.includes(b));
  expect(celanaNew, "Celana: one new batch").toHaveLength(1);
  const cb = celanaNow[celanaNew[0]!]!;
  expect([cb.origin, id(cb.deliveryId), Number(cb.unitCost), Number(cb.arrived)]).toEqual(["BATCH_ORIGIN_CREATE_BATCH", rid, 15_000, 3]);
  expect(Number(celanaNow[celanaFirst[0]!]!.ready), "#1's Celana whole again").toBe(3);
  const sepatuNow = await batchesOf(sepatu);
  const sepatuIds = Object.keys(sepatuNow);
  expect(sepatuIds, "Sepatu: one batch").toHaveLength(1);
  const sepatuBatch = sepatuIds[0]!;
  const sb = sepatuNow[sepatuBatch]!;
  expect([sb.origin, id(sb.deliveryId), Number(sb.unitCost), Number(sb.arrived)]).toEqual(["BATCH_ORIGIN_CREATE_BATCH", rid, 20_000, 6]);
  ground.sepatuBatch = sepatuBatch;

  await test.step("regression: the warehouse's batch list — Asal reads Create Batch #N over its teal badge, opening the record", async () => {
    await page.goto("/inventories/batches");
    const source = page.getByTestId(`batches-source-${sepatuBatch}`);
    await expect(source).toHaveText(`Create Batch #${rid}`);
    await expect(page.getByTestId(`batches-source-${sepatuBatch}-kind`)).toHaveText("Create Batch");
    await expect(page.getByTestId(`batches-source-${sepatuBatch}-kind`)).toHaveAttribute("data-kind", "create");
    await source.click();
    await expect(page).toHaveURL(new RegExp(`/inventories/restock/${rid}$`));
  });

  await test.step("regression: the batch's page — its pill reads Create Batch #N and opens the record", async () => {
    await page.goto(`/inventories/batches/${sepatuBatch}`);
    const pill = page.getByTestId("batch-detail-order");
    await expect(pill).toHaveAttribute("data-kind", "create");
    await expect(pill).toContainText(`Create Batch #${rid}`);
    await pill.click();
    await expect(page).toHaveURL(new RegExp(`/inventories/restock/${rid}$`));
  });

  await test.step("regression: the selling batch list and the batch's page read the same", async () => {
    const mine = await freshPage(browser, sOwner, ground.seller);
    await mine.goto("/products/batches");
    await expect(mine.getByTestId(`selling-batches-source-${sepatuBatch}`)).toHaveText(`Create Batch #${rid}`);
    await expect(mine.getByTestId(`selling-batches-source-${sepatuBatch}-kind`)).toHaveAttribute("data-kind", "create");
    await mine.goto(`/products/batches/${sepatuBatch}?product=${sepatu.id}`);
    const pill = mine.getByTestId("selling-batch-detail-source");
    await expect(pill).toHaveAttribute("data-kind", "create");
    await expect(pill).toContainText(`Create Batch #${rid}`);
    await mine.close();
  });
});

test("a created batch's units read Create Batch in the batch's ledger; the activity filter offers it right after Received", async ({ page }) => {
  const { wStaff } = ground.people;
  const sepatuBatch = ground.sepatuBatch;

  await signInAs(page, wStaff.username, PASSWORD, ground.warehouse);
  await page.goto(`/inventories/batches/${sepatuBatch}`);
  const ledger = page.getByTestId("batch-detail-history-table");
  await expect(ledger).toContainText("Create Batch");

  const kind = page.getByTestId("batch-detail-kind");
  await kind.click();
  const options = page.locator('[data-testid^="batch-detail-kind-"]').filter({ visible: true });
  await expect(page.getByTestId("batch-detail-kind-13")).toBeVisible();
  const ids = (await options.evaluateAll((els) => els.map((e) => e.getAttribute("data-testid") ?? ""))).filter((t) => /^batch-detail-kind-\d+$/.test(t));
  expect(ids.indexOf("batch-detail-kind-13"), `Create Batch right after Received: ${ids.join(", ")}`).toBe(ids.indexOf("batch-detail-kind-1") + 1);
  await expect(page.getByTestId("batch-detail-kind-13")).toHaveText("Create Batch");

  // Picked, the ledger keeps the created batch's row.
  await page.getByTestId("batch-detail-kind-13").click();
  await expect(kind).toHaveValue("Create Batch");
  await expect(ledger).toContainText("Create Batch");
});
