import { expect, test } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, root } from "../shared/metric_ground";
import { BALANCE, SUFFIX, THIS_MONTH, TODAY, id, ok, person, read, send, team } from "../shared/financial_report_ground";
import type { Json, Person } from "../shared/financial_report_ground";

// selling owner wants to CREATE A BATCH — the server (#560), checked through the real API as each role, since the screens
// are #561. Business rule: docs/business/inventory/batch_decision.md#the-selling-owner-creates-a-batch (points 1–7, its
// 🔄 lines and the ⚠ edit / cancel rows), with a-surplus-claims-the-oldest-loss-first (opname_decision.md) for its
// Terima's claim and a-neraca-that-does-not-balance-shows-its-selisih (financial_report/context_decision.md) for Modal.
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
  p: {} as Record<"celana" | "topi" | "kaos", Product>,
  people: {} as Record<Role, Person>,
  // the created batches / restocks by the story's name, as their last answer
  rr: {} as Record<string, Json>,
  // Kaos's batches: K1 (2 at Rp 10.000), K2 (1 at Rp 12.000), K3 (3 at Rp 15.000, minted by #6)
  k: {} as Record<"K1" | "K2" | "K3", string>,
  // the warehouse's side of the pair with S, before the losses
  pairBefore: 0,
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
