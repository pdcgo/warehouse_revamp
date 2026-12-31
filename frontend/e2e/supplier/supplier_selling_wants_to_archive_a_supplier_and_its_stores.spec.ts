import { writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, login, root, today } from "../shared/metric_ground";
import { readXlsx } from "../shared/xlsx";

// A SUPPLIER AND ITS STORE CAN BE ARCHIVED — the server (#571; the screens are #570's).
// docs/business/supplier/context_decision.md:
//   · a-supplier-and-its-store-can-be-archived — a supplier and each of its stores is archived / unarchived by whoever may
//     edit the supplier (the selling Owner and Admin of its team, Root, the Administrator, and the admin team — #569's
//     exception, the-admin-team-manages-every-teams-suppliers); CS reads. An archived supplier is out of the live lists,
//     Discover and EVERY picker, read under the archive; an archived store leaves the store pickers and the Toko tab's
//     live list. Archiving a supplier hides its stores with it while each store keeps its OWN flag, so unarchiving brings
//     back exactly the stores that were live. Work in flight: a restock already naming it goes on, a NEW one naming it is
//     refused. Delete is unchanged — soft, and works on an archived one.
//   · its ✅ Built line: archive takes a not-deleted row (again: still archived), unarchive only an archived one
//     (NotFound otherwise); a store is archived / brought back while its supplier is archived too; SupplierList and
//     SupplierChannelList read the archive with status ARCHIVED under every scope; an archived store also leaves
//     SupplierList's store search, type filter and CHANNELS badges; an archived supplier's page, Toko tab, Ubah, Hapus and
//     the store writes work as on a live one; inventory refuses a NEW restock — or an edit naming one anew — with
//     restock_supplier_archived / restock_store_archived (FailedPrecondition), a store newly named under a kept archived
//     supplier refused as the supplier.
//   · the-admin-team-suppliers-prototype-is-accepted — the reads the pictures need: the Arsip Pemasok page for a selling
//     team (OWN) and for the admin team (EVERY_TEAM + its team filter), a supplier's archived stores on request
//     (*Toko pemasok di arsip (n)*, n = page_info), an archived supplier's page still reads.
//
// API calls per role (no screen yet), each with its own Login token against the real server — the hand-off's thens.
// Its own teams and people (codes SK?<SUFFIX>, usernames e2esarc…); root's own team is never written.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-sarc-pass-1";
const ROOT_TEAM = "1";
const SUPPLIERS = "supplier.v1.SupplierService";
const STORES = "supplier.v1.SupplierChannelService";
const RESTOCKS = "inventory.v1.RestockRequestService";
const ARCHIVED = "SUPPLIER_STATUS_ARCHIVED";
const STORE_ARCHIVED = "SUPPLIER_CHANNEL_STATUS_ARCHIVED";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

interface Person {
  name: string;
  token: string;
}

type Key =
  | "aOwner"
  | "aAdmin"
  | "aCs"
  | "bOwner"
  | "wOwner"
  | "wAdmin"
  | "wStaff"
  | "mOwner"
  | "mAdmin"
  | "administrator"
  | "root";

interface Product {
  id: string;
  code: string;
  name: string;
}

const ground = {
  sellerA: "",
  sellerB: "",
  warehouse: "",
  adminTeam: "",
  rack: "",
  productA: { id: "", code: "", name: "" } as Product,
  productB: { id: "", code: "", name: "" } as Product,
  accountA: "",
  accountB: "",
  // A's LIVE supplier: one live Shopee store, one ARCHIVED Lazada store (its only Lazada one).
  keep: "",
  keepName: `E2E SArc Sumber Tetap ${SUFFIX}`,
  keepStore: "",
  keepStoreName: `E2E SArc Toko Hidup ${SUFFIX}`,
  keepStoreArch: "",
  keepStoreArchName: `E2E SArc TokoArsip ${SUFFIX}`,
  // A's ARCHIVED supplier, its one store left live (its own flag).
  arch: "",
  archName: `E2E SArc Sumber Arsip ${SUFFIX}`,
  archStore: "",
  archStoreName: `E2E SArc Toko Sumber Arsip ${SUFFIX}`,
  // B's live supplier.
  keepB: "",
  people: {} as Record<Key, Person>,
};

/** An RPC as `token`: its status and JSON body, whatever it answered. */
async function send(token: string, method: string, body: unknown): Promise<{ status: number; json: Json }> {
  const res = await fetch(`${API_URL}/warehouse.${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify(body),
  });
  const text = await res.text();

  return { status: res.status, json: (text === "" ? {} : JSON.parse(text)) as Json };
}

/** An RPC `who` must be answered: its JSON body. */
async function ok(who: Person, method: string, body: unknown): Promise<Json> {
  const res = await send(who.token, method, body);
  expect(res.status, `${who.name} · ${method} ${JSON.stringify(body)} → ${JSON.stringify(res.json)}`).toBe(200);

  return res.json;
}

/** An RPC `who` must be refused with `code` (permission_denied unless named). */
async function refused(who: Person, method: string, body: unknown, code = "permission_denied") {
  const res = await send(who.token, method, body);
  expect(res.json.code, `${who.name} · ${method} ${JSON.stringify(body)} → ${res.status} ${JSON.stringify(res.json)}`).toBe(code);
}

/**
 * A refusal inventory TYPES (each-service-declares-its-refusals-as-one-error-oneof): FailedPrecondition, plus ONE
 * `warehouse.inventory.v1.InventoryServiceError` detail whose case is `kase`, read from the detail's protojson `debug` —
 * the case the screen says in id / en (serviceError.inventory.<case>).
 */
async function refusedAs(who: Person, method: string, body: unknown, kase: string) {
  const res = await send(who.token, method, body);
  const what = `${who.name} · ${method} ${JSON.stringify(body)} → ${res.status} ${JSON.stringify(res.json)}`;
  expect(res.json.code, what).toBe("failed_precondition");
  const details = ((res.json.details ?? []) as { type?: string; debug?: Record<string, unknown> }[]).filter(
    (d) => d.type === "warehouse.inventory.v1.InventoryServiceError",
  );
  expect(details, `${what}: one InventoryServiceError detail`).toHaveLength(1);
  expect(Object.keys(details[0]!.debug ?? {}), `${what}: its case`).toEqual([kase]);
}

/** A SERVER STREAM as `who` (the Toko tab's export): every message, and the error its end-stream frame carries. */
async function stream(who: Person, method: string, body: unknown): Promise<{ messages: Json[]; error: Json | null }> {
  const json = new TextEncoder().encode(JSON.stringify(body));
  const frame = new Uint8Array(5 + json.length);
  new DataView(frame.buffer).setUint32(1, json.length);
  frame.set(json, 5);

  const res = await fetch(`${API_URL}/warehouse.${method}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/connect+json",
      "Connect-Protocol-Version": "1",
      Authorization: "Bearer " + who.token,
    },
    body: frame,
  });
  const buf = new Uint8Array(await res.arrayBuffer());
  if (!(res.headers.get("content-type") ?? "").includes("connect+json")) {
    return { messages: [], error: { code: `http ${res.status}`, message: new TextDecoder().decode(buf) } };
  }

  const messages: Json[] = [];
  let error: Json | null = null;
  let at = 0;
  while (at + 5 <= buf.length) {
    const flags = buf[at]!;
    const size = new DataView(buf.buffer, buf.byteOffset + at + 1, 4).getUint32(0);
    const text = new TextDecoder().decode(buf.subarray(at + 5, at + 5 + size));
    const parsed = (text ? JSON.parse(text) : {}) as Json;
    if (flags & 0x02) {
      error = (parsed.error as Json | undefined) ?? null;
    } else {
      messages.push(parsed);
    }
    at += 5 + size;
  }

  return { messages, error };
}

const id = (v: unknown) => String(v ?? "0");
const ids = (res: Json) => ((res.ids ?? []) as unknown[]).map(id);
const sorted = (xs: string[]) => [...xs].sort();
// proto3 JSON leaves a false out — an unset `archived` is a live row.
const archivedOf = (row: Json | undefined) => Boolean(row?.archived);
const PAGE = { page: 1, limit: 200 };

async function team(type: string, name: string, teamCode: string, owner: string): Promise<string> {
  // A team code is at most 10 characters (SK + 1 + 6 digits).
  return id((await asRoot("team.v1.TeamService/TeamCreate", { type, name, teamCode, ownerUserId: owner })).team.id);
}

async function person(teamId: string, key: string, role: string): Promise<Person & { id: string }> {
  const username = `e2esarc${key}${SUFFIX}`; // lowercase letters and digits only
  const created = await asRoot("user.v1.UserService/CreateUser", {
    teamId,
    username,
    password: PASSWORD,
    name: `SArc ${key} ${SUFFIX}`,
    role,
  });

  return { id: id(created.user.id), name: key, token: await login(username, PASSWORD) };
}

async function product(teamId: string, tag: string, category: string): Promise<Product> {
  const name = `Kaos SArc ${tag} ${SUFFIX}`;
  const made = (await asRoot("product.v1.ProductService/ProductCreate", { teamId, productCodePart: `SK${tag}${SUFFIX}`, name, categoryId: category }))
    .product;

  return { id: id(made.id), code: String(made.productCode), name };
}

// The account that pays a team's restocks — any active account pays (any-active-account-pays).
async function account(teamId: string, tag: string): Promise<string> {
  return id(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E SArc restocks ${tag} ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-SARC-${tag}-${SUFFIX}`,
        openingBalance: 10_000_000,
        openingOn: today(),
      })
    ).account.id,
  );
}

async function supplierOf(owner: Person, teamId: string, name: string): Promise<string> {
  return id((await ok(owner, `${SUPPLIERS}/SupplierCreate`, { teamId, name })).supplier.id);
}

async function storeOf(owner: Person, teamId: string, supplierId: string, channelType: string, name: string): Promise<string> {
  return id((await ok(owner, `${STORES}/SupplierChannelCreate`, { teamId, supplierId, channelType, name })).channel.id);
}

/** SupplierList as `who` from `teamId` — the ids, the rows (SUPPLIER), each row's live stores (CHANNELS) and the total. */
async function listOf(who: Person, teamId: string, filter: Json) {
  const res = await ok(who, `${SUPPLIERS}/SupplierList`, {
    teamId,
    filter,
    dataRequest: ["SUPPLIER_LIST_DATA_TYPE_SUPPLIER", "SUPPLIER_LIST_DATA_TYPE_CHANNELS"],
    page: PAGE,
  });
  const items = (res.items ?? []) as Json[];
  const rows = Object.assign({}, ...items.map((i) => i.supplier?.mapData ?? {})) as Record<string, Json>;
  const channels = Object.assign({}, ...items.map((i) => i.channels?.mapData ?? {})) as Record<string, Json>;

  return {
    ids: ids(res),
    rows,
    storesOf: (supplierId: string) => (((channels[supplierId]?.channels ?? []) as Json[]).map((c) => id(c.id))),
    total: id(res.pageInfo?.totalItems),
  };
}

/** One supplier's stores as `who` scoped to `teamId` — live (no status) or the archive fold. */
async function storesOf(who: Person, teamId: string, supplierId: string, status?: string) {
  const res = await ok(who, `${STORES}/SupplierChannelList`, {
    teamId,
    filter: { supplierId, ...(status ? { status } : {}) },
    page: PAGE,
  });

  return { ids: ids(res), total: id(res.pageInfo?.totalItems) };
}

/** The stores SupplierChannelByIds resolves — archived and deleted ones included, marked. */
async function channelsOf(who: Person, teamId: string, storeIds: string[]): Promise<Record<string, Json>> {
  return (await ok(who, `${STORES}/SupplierChannelByIds`, { teamId, ids: storeIds })).channels as Record<string, Json>;
}

/** The supplier SupplierByIds resolves — deleted and archived ones included, marked. */
async function byIds(who: Person, teamId: string, supplierId: string): Promise<Json | undefined> {
  const res = await ok(who, `${SUPPLIERS}/SupplierByIds`, { teamId, filter: { ids: [supplierId] } });
  const rows = ((res.items ?? {})[supplierId]?.items ?? []) as Json[];

  return rows.map((row) => row.supplier?.mapData?.[supplierId]).find(Boolean) as Json | undefined;
}

/** The "Toko pemasok" column of the Toko tab's export of `supplierId`, as `who` sees it with `status`. */
async function exportedStores(who: Person, teamId: string, supplierId: string, tag: string, status?: string): Promise<string[]> {
  const res = await stream(who, `${STORES}/SupplierChannelExport`, { teamId, filter: { supplierId, ...(status ? { status } : {}) } });
  expect(res.error, `${who.name} · SupplierChannelExport ${tag} → ${JSON.stringify(res)}`).toBeNull();
  const url = String(res.messages.map((m) => m.downloadUrl).filter(Boolean).pop() ?? "");
  expect(url, `SupplierChannelExport ${tag} ends in a link`).not.toBe("");

  const file = await fetch(new URL(url, API_URL).toString());
  expect(file.status, `the stored file ${tag}`).toBe(200);
  const path = test.info().outputPath(`toko-${tag}.xlsx`);
  writeFileSync(path, Buffer.from(await file.arrayBuffer()));
  const rows = readXlsx(path).get("Toko") ?? [];
  const [header = [], ...body] = rows;
  const col = header.indexOf("Toko pemasok");
  expect(col, `the file's header ${JSON.stringify(header)} has Toko pemasok`).toBeGreaterThanOrEqual(0);

  return body.map((r) => r[col] ?? "");
}

/**
 * The four archive writes as `who` scoped to `teamId` — every one must answer `code`. Archive aims at a live row, unarchive
 * at an archived one; a write the access check refuses never reaches the handler, so the ids need not be the caller's.
 */
async function fourRefused(who: Person, teamId: string, code = "permission_denied") {
  await refused(who, `${SUPPLIERS}/SupplierArchive`, { teamId, supplierId: ground.keep }, code);
  await refused(who, `${SUPPLIERS}/SupplierUnarchive`, { teamId, supplierId: ground.arch }, code);
  await refused(who, `${STORES}/SupplierChannelArchive`, { teamId, channelId: ground.keepStore }, code);
  await refused(who, `${STORES}/SupplierChannelUnarchive`, { teamId, channelId: ground.keepStoreArch }, code);
}

/** A's ground is as the setup left it — keep and its Shopee store live, arch and the Lazada store archived. */
async function groundIsUntouched() {
  const p = ground.people;
  const a = ground.sellerA;
  expect(archivedOf((await ok(p.aOwner, `${SUPPLIERS}/SupplierDetail`, { teamId: a, supplierId: ground.keep })).supplier), "keep stays live").toBe(false);
  expect(archivedOf((await ok(p.aOwner, `${SUPPLIERS}/SupplierDetail`, { teamId: a, supplierId: ground.arch })).supplier), "arch stays archived").toBe(true);

  const channels = await channelsOf(p.aOwner, a, [ground.keepStore, ground.keepStoreArch, ground.archStore]);
  expect(archivedOf(channels[ground.keepStore]), "keep's Shopee store stays live").toBe(false);
  expect(archivedOf(channels[ground.keepStoreArch]), "keep's Lazada store stays archived").toBe(true);
  expect(archivedOf(channels[ground.archStore]), "arch's store keeps its own (live) flag").toBe(false);

  const own = await listOf(p.aOwner, a, { scope: "SUPPLIER_LIST_SCOPE_OWN", q: SUFFIX });
  expect(own.ids).toContain(ground.keep);
  expect(own.ids).not.toContain(ground.arch);
}

test.describe("supplier_service: a supplier and its store are archived and unarchived (#571)", () => {
  test.describe.configure({ mode: "serial", timeout: 180_000 });

  test("Setup: selling teams A and B, a warehouse, an admin team, their people; A's live and archived suppliers", async () => {
    // TeamCreate names an EXISTING person as the Owner, so the three owners are made first in a scratch team of root's.
    const scratch = await team("TEAM_TYPE_SELLING", `E2E SArc Scratch ${SUFFIX}`, `SKX${SUFFIX}`, ROOT_USER_ID);
    const aOwner = await person(scratch, "aown", "ROLE_SELLING_ADMIN");
    const bOwner = await person(scratch, "bown", "ROLE_SELLING_ADMIN");
    const wOwner = await person(scratch, "wown", "ROLE_SELLING_ADMIN");

    ground.sellerA = await team("TEAM_TYPE_SELLING", `E2E SArc Seller A ${SUFFIX}`, `SKA${SUFFIX}`, aOwner.id);
    ground.sellerB = await team("TEAM_TYPE_SELLING", `E2E SArc Seller B ${SUFFIX}`, `SKB${SUFFIX}`, bOwner.id);
    ground.warehouse = await team("TEAM_TYPE_WAREHOUSE", `E2E SArc Gudang ${SUFFIX}`, `SKW${SUFFIX}`, wOwner.id);
    ground.adminTeam = await team("TEAM_TYPE_ADMIN", `E2E SArc Admin Team ${SUFFIX}`, `SKM${SUFFIX}`, ROOT_USER_ID);

    ground.people = {
      aOwner: { ...aOwner, name: "A's Owner" },
      aAdmin: { ...(await person(ground.sellerA, "aadm", "ROLE_SELLING_ADMIN")), name: "A's Admin" },
      aCs: { ...(await person(ground.sellerA, "acs", "ROLE_SELLING_CS")), name: "A's CS" },
      bOwner: { ...bOwner, name: "B's Owner" },
      wOwner: { ...wOwner, name: "the warehouse's Owner" },
      wAdmin: { ...(await person(ground.warehouse, "wadm", "ROLE_WAREHOUSE_ADMIN")), name: "the warehouse's Admin" },
      wStaff: { ...(await person(ground.warehouse, "wstf", "ROLE_WAREHOUSE_STAFF")), name: "the warehouse's Staff" },
      mOwner: { ...(await person(ground.adminTeam, "mown", "ROLE_ADMIN_OWNER")), name: "the Admin Team Owner" },
      mAdmin: { ...(await person(ground.adminTeam, "madm", "ROLE_ADMIN_ADMINISTRATOR")), name: "the Admin Team Admin" },
      administrator: { ...(await person(ROOT_TEAM, "adm", "ROLE_ADMINISTRATOR")), name: "the Administrator" },
      root: { name: "Root", token: await root() },
    };

    const p = ground.people;
    const a = ground.sellerA;
    const category = id((await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E SArc ${SUFFIX}` })).category.id);
    ground.productA = await product(a, "A", category);
    ground.productB = await product(ground.sellerB, "B", category);
    ground.accountA = await account(a, "A");
    ground.accountB = await account(ground.sellerB, "B");
    const rackCode = `SKR${SUFFIX}`;
    ground.rack = id((await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: rackCode, name: rackCode })).rack.id);

    ground.keep = await supplierOf(p.aOwner, a, ground.keepName);
    ground.keepStore = await storeOf(p.aOwner, a, ground.keep, "MARKETPLACE_SHOPEE", ground.keepStoreName);
    ground.keepStoreArch = await storeOf(p.aOwner, a, ground.keep, "MARKETPLACE_LAZADA", ground.keepStoreArchName);
    ground.arch = await supplierOf(p.aOwner, a, ground.archName);
    ground.archStore = await storeOf(p.aOwner, a, ground.arch, "MARKETPLACE_TOKOPEDIA", ground.archStoreName);
    ground.keepB = await supplierOf(p.bOwner, ground.sellerB, `E2E SArc Sumber B ${SUFFIX}`);
    await storeOf(p.bOwner, ground.sellerB, ground.keepB, "MARKETPLACE_SHOPEE", `E2E SArc Toko B ${SUFFIX}`);

    await ok(p.aOwner, `${STORES}/SupplierChannelArchive`, { teamId: a, channelId: ground.keepStoreArch });
    await ok(p.aOwner, `${SUPPLIERS}/SupplierArchive`, { teamId: a, supplierId: ground.arch });

    await groundIsUntouched();
  });

  for (const [key, inTeam] of [
    ["aOwner", "sellerA"],
    ["aAdmin", "sellerA"],
    ["root", "sellerA"],
    ["administrator", "sellerA"],
    ["mOwner", "sellerA"],
    ["mAdmin", "sellerB"],
  ] as const) {
    test(`${key} archives and unarchives a supplier and its store in ${inTeam === "sellerA" ? "A" : "B"} — each store keeps its own flag`, async () => {
      const p = ground.people;
      const who = p[key];
      const teamId = ground[inTeam];
      const owner = inTeam === "sellerA" ? p.aOwner : p.bOwner;
      const name = `E2E SArc ${key} ${SUFFIX}`;
      const supplier = await supplierOf(owner, teamId, name);
      const x = await storeOf(owner, teamId, supplier, "MARKETPLACE_SHOPEE", `${name} Toko X`);
      const y = await storeOf(owner, teamId, supplier, "MARKETPLACE_TOKOPEDIA", `${name} Toko Y`);
      const own = (filter: Json = {}) => listOf(owner, teamId, { scope: "SUPPLIER_LIST_SCOPE_OWN", q: name, ...filter });

      await test.step("SupplierChannelArchive on store X → X alone is archived; its supplier and store Y stay live", async () => {
        const res = await ok(who, `${STORES}/SupplierChannelArchive`, { teamId, channelId: x });
        expect(id(res.channel?.id)).toBe(x);
        expect(archivedOf(res.channel), "the answer is the store, archived").toBe(true);

        expect((await storesOf(owner, teamId, supplier)).ids, "the Toko tab's live list").toEqual([y]);
        expect(await storesOf(owner, teamId, supplier, STORE_ARCHIVED), "the fold — Toko pemasok di arsip (1)").toEqual({ ids: [x], total: "1" });
        expect(archivedOf((await ok(owner, `${SUPPLIERS}/SupplierDetail`, { teamId, supplierId: supplier })).supplier)).toBe(false);
      });

      await test.step("SupplierArchive → the supplier is archived, and again answers archived; no store's flag moves", async () => {
        const res = await ok(who, `${SUPPLIERS}/SupplierArchive`, { teamId, supplierId: supplier });
        expect(id(res.supplier?.id)).toBe(supplier);
        expect(archivedOf(res.supplier), "the answer is the supplier, archived").toBe(true);
        expect(archivedOf((await ok(who, `${SUPPLIERS}/SupplierArchive`, { teamId, supplierId: supplier })).supplier), "again → still archived").toBe(true);

        const channels = await channelsOf(owner, teamId, [x, y]);
        expect(archivedOf(channels[x]), "X keeps its own flag (archived)").toBe(true);
        expect(archivedOf(channels[y]), "Y keeps its own flag (live)").toBe(false);
      });

      await test.step("My Supplier leaves it out; its Arsip Pemasok holds it", async () => {
        expect((await own()).ids).not.toContain(supplier);
        const archive = await own({ status: ARCHIVED });
        expect(archive.ids).toEqual([supplier]);
        expect(archivedOf(archive.rows[supplier])).toBe(true);
        expect(archive.total).toBe("1");
      });

      await test.step("SupplierUnarchive → back in My Supplier with exactly the stores that were live", async () => {
        const res = await ok(who, `${SUPPLIERS}/SupplierUnarchive`, { teamId, supplierId: supplier });
        expect(id(res.supplier?.id)).toBe(supplier);
        expect(archivedOf(res.supplier), "the answer is the supplier, live").toBe(false);

        const live = await own();
        expect(live.ids).toEqual([supplier]);
        expect(live.storesOf(supplier), "its badges: the live store only").toEqual([y]);
        expect((await own({ status: ARCHIVED })).ids).toEqual([]);
        expect((await storesOf(owner, teamId, supplier)).ids).toEqual([y]);
        expect((await storesOf(owner, teamId, supplier, STORE_ARCHIVED)).ids).toEqual([x]);
      });

      await test.step("SupplierUnarchive of a live supplier, SupplierChannelUnarchive of a live store → not_found", async () => {
        await refused(who, `${SUPPLIERS}/SupplierUnarchive`, { teamId, supplierId: supplier }, "not_found");
        await refused(who, `${STORES}/SupplierChannelUnarchive`, { teamId, channelId: y }, "not_found");
      });

      await test.step("SupplierChannelUnarchive on X → X is back in the live list; the fold is empty", async () => {
        const res = await ok(who, `${STORES}/SupplierChannelUnarchive`, { teamId, channelId: x });
        expect(id(res.channel?.id)).toBe(x);
        expect(archivedOf(res.channel)).toBe(false);
        expect(sorted((await storesOf(owner, teamId, supplier)).ids)).toEqual(sorted([x, y]));
        expect(await storesOf(owner, teamId, supplier, STORE_ARCHIVED)).toEqual({ ids: [], total: "0" });
      });
    });
  }

  test("Nobody else archives or unarchives: CS, the warehouse, another selling team, the admin team outside a selling team — nothing moves", async () => {
    const p = ground.people;
    const a = ground.sellerA;

    await test.step("A's CS: the four in its own team → permission_denied (CS reads)", async () => {
      await fourRefused(p.aCs, a);
    });

    for (const who of [p.wOwner, p.wAdmin, p.wStaff]) {
      await test.step(`${who.name}: the four scoped to A, and scoped to its own warehouse → permission_denied`, async () => {
        await fourRefused(who, a);
        await fourRefused(who, ground.warehouse);
      });
    }

    await test.step("B's Owner: the four on A's rows scoped to A → permission_denied; scoped to its own team B → not_found", async () => {
      await fourRefused(p.bOwner, a);
      await fourRefused(p.bOwner, ground.sellerB, "not_found");
    });

    for (const who of [p.mOwner, p.mAdmin]) {
      await test.step(`${who.name}: the four scoped to its own admin team, a warehouse and the root team → permission_denied`, async () => {
        await fourRefused(who, ground.adminTeam);
        await fourRefused(who, ground.warehouse);
        await fourRefused(who, ROOT_TEAM);
      });
    }

    await test.step("A's ground is untouched — keep and its store live, arch and the archived store still archived", groundIsUntouched);
  });

  test("The lists: live by default under every scope and for every reader, the archive on request; an archived store leaves the search, the type filter and the badges", async () => {
    const p = ground.people;
    const a = ground.sellerA;

    await test.step("no status, every scope → no archived supplier", async () => {
      for (const [who, teamId, filter] of [
        [p.aOwner, a, { scope: "SUPPLIER_LIST_SCOPE_OWN", q: SUFFIX }],
        [p.aCs, a, { scope: "SUPPLIER_LIST_SCOPE_OWN", q: SUFFIX }],
        [p.bOwner, ground.sellerB, { scope: "SUPPLIER_LIST_SCOPE_OTHER_TEAMS", q: SUFFIX }],
        [p.bOwner, ground.sellerB, { scope: "SUPPLIER_LIST_SCOPE_EVERY_TEAM", q: SUFFIX }],
        [p.mOwner, ground.adminTeam, { scope: "SUPPLIER_LIST_SCOPE_EVERY_TEAM", ownerTeamId: a }],
        [p.wOwner, ground.warehouse, { scope: "SUPPLIER_LIST_SCOPE_EVERY_TEAM", q: SUFFIX }],
        [p.root, ROOT_TEAM, { scope: "SUPPLIER_LIST_SCOPE_EVERY_TEAM", q: SUFFIX }],
      ] as const) {
        const list = await listOf(who, teamId, filter);
        const what = `${who.name} · ${JSON.stringify(filter)} → ${JSON.stringify(list.ids)}`;
        expect(list.ids, what).toContain(ground.keep);
        expect(list.ids, what).not.toContain(ground.arch);
        expect(Object.values(list.rows).some(archivedOf), `${what}: no archived row`).toBe(false);
      }
    });

    await test.step("status ARCHIVED → the archived ones only: A's Arsip Pemasok, the restock popup's other tab, the admin team's with its team filter", async () => {
      const own = await listOf(p.aOwner, a, { scope: "SUPPLIER_LIST_SCOPE_OWN", status: ARCHIVED });
      expect(own.ids, "A's Arsip Pemasok").toEqual([ground.arch]);
      expect(own.total).toBe("1");
      expect(archivedOf(own.rows[ground.arch])).toBe(true);
      expect(own.storesOf(ground.arch), "the archived supplier's row: its live store, by its own flag").toEqual([ground.archStore]);

      expect((await listOf(p.bOwner, ground.sellerB, { scope: "SUPPLIER_LIST_SCOPE_OTHER_TEAMS", q: SUFFIX, status: ARCHIVED })).ids).toEqual([
        ground.arch,
      ]);

      for (const who of [p.mOwner, p.mAdmin]) {
        const forA = await listOf(who, ground.adminTeam, { scope: "SUPPLIER_LIST_SCOPE_EVERY_TEAM", ownerTeamId: a, status: ARCHIVED });
        expect(forA.ids, `${who.name}: the archive, team A`).toEqual([ground.arch]);
        expect(forA.total).toBe("1");
        const forB = await listOf(who, ground.adminTeam, { scope: "SUPPLIER_LIST_SCOPE_EVERY_TEAM", ownerTeamId: ground.sellerB, status: ARCHIVED });
        expect(forB.ids, `${who.name}: the archive, team B`).toEqual([]);
      }
    });

    await test.step("an archived store: not matched by the search, not in the type filter, not among the badges", async () => {
      const own = (filter: Json) => listOf(p.aOwner, a, { scope: "SUPPLIER_LIST_SCOPE_OWN", ...filter });
      expect((await own({ q: ground.keepStoreArchName })).ids, "searched by the archived store's name").not.toContain(ground.keep);
      expect((await own({ q: ground.keepStoreName })).ids, "control: by the live store's name").toContain(ground.keep);
      expect((await own({ q: SUFFIX, channelType: "MARKETPLACE_LAZADA" })).ids, "its only Lazada store is archived").not.toContain(ground.keep);
      expect((await own({ q: SUFFIX, channelType: "MARKETPLACE_SHOPEE" })).ids, "control: its live Shopee store").toContain(ground.keep);
      expect((await own({ q: ground.keepName })).storesOf(ground.keep), "the badges").toEqual([ground.keepStore]);
    });

    await test.step("SupplierChannelList — the Toko tab: live stores by default, the fold on request, for every reader", async () => {
      for (const [who, teamId] of [
        [p.aOwner, a],
        [p.aCs, a],
        [p.bOwner, ground.sellerB],
        [p.mOwner, a],
        [p.wStaff, ground.warehouse],
      ] as const) {
        expect((await storesOf(who, teamId, ground.keep)).ids, `${who.name}: the live list`).toEqual([ground.keepStore]);
        expect(await storesOf(who, teamId, ground.keep, STORE_ARCHIVED), `${who.name}: the fold`).toEqual({ ids: [ground.keepStoreArch], total: "1" });
        expect((await storesOf(who, teamId, ground.arch)).ids, `${who.name}: an archived supplier's Toko tab answers`).toEqual([ground.archStore]);
      }
    });

    await test.step("SupplierChannelExport follows the same filter: the live stores, or the fold's archived ones", async () => {
      expect(await exportedStores(p.aOwner, a, ground.keep, "live")).toEqual([ground.keepStoreName]);
      expect(await exportedStores(p.aOwner, a, ground.keep, "archived", STORE_ARCHIVED)).toEqual([ground.keepStoreArchName]);
    });
  });

  test("An archived supplier's page still reads; its update, its stores' writes and delete (soft) work as on a live one", async () => {
    const p = ground.people;
    const a = ground.sellerA;

    await test.step("SupplierDetail reads it, marked archived — its team, the admin team's monitor read, another team's Discover", async () => {
      for (const [who, teamId] of [
        [p.aOwner, a],
        [p.aCs, a],
        [p.mOwner, a],
        [p.bOwner, ground.sellerB],
      ] as const) {
        const supplier = (await ok(who, `${SUPPLIERS}/SupplierDetail`, { teamId, supplierId: ground.arch })).supplier as Json;
        expect(supplier.name, who.name).toBe(ground.archName);
        expect(archivedOf(supplier), `${who.name}: marked archived`).toBe(true);
      }
    });

    await test.step("SupplierByIds and SupplierChannelByIds resolve archived rows, marked — what a past restock line reads", async () => {
      expect(archivedOf(await byIds(p.bOwner, ground.sellerB, ground.arch))).toBe(true);
      expect(archivedOf(await byIds(p.aCs, a, ground.keep))).toBe(false);
      const channels = await channelsOf(p.bOwner, ground.sellerB, [ground.keepStoreArch, ground.keepStore]);
      expect(channels[ground.keepStoreArch]?.name).toBe(ground.keepStoreArchName);
      expect(archivedOf(channels[ground.keepStoreArch])).toBe(true);
      expect(archivedOf(channels[ground.keepStore])).toBe(false);
    });

    await test.step("SupplierUpdate on the archived supplier → changed, still archived, still out of My Supplier", async () => {
      await ok(p.aAdmin, `${SUPPLIERS}/SupplierUpdate`, { teamId: a, supplierId: ground.arch, name: ground.archName, address: "Jl. Arsip 1" });
      const supplier = (await ok(p.aOwner, `${SUPPLIERS}/SupplierDetail`, { teamId: a, supplierId: ground.arch })).supplier as Json;
      expect(supplier.address).toBe("Jl. Arsip 1");
      expect(archivedOf(supplier)).toBe(true);
      expect((await listOf(p.aOwner, a, { scope: "SUPPLIER_LIST_SCOPE_OWN", q: SUFFIX })).ids).not.toContain(ground.arch);
    });

    await test.step("store writes under the archived supplier: create, update an archived store, archive and bring one back", async () => {
      const fresh = await storeOf(p.aAdmin, a, ground.arch, "MARKETPLACE_BLIBLI", `E2E SArc Toko Baru ${SUFFIX}`);
      expect(sorted((await storesOf(p.aOwner, a, ground.arch)).ids), "listed live on the archived supplier's Toko tab").toEqual(
        sorted([ground.archStore, fresh]),
      );

      await ok(p.aOwner, `${STORES}/SupplierChannelUpdate`, { teamId: a, channelId: ground.keepStoreArch, name: ground.keepStoreArchName, uri: "https://toko.example/arsip" });
      const updated = (await channelsOf(p.aOwner, a, [ground.keepStoreArch]))[ground.keepStoreArch];
      expect(updated?.uri).toBe("https://toko.example/arsip");
      expect(archivedOf(updated), "an archived store's update keeps it archived").toBe(true);

      // The admin team's way in, on a store of an archived supplier.
      expect(archivedOf((await ok(p.mOwner, `${STORES}/SupplierChannelArchive`, { teamId: a, channelId: fresh })).channel)).toBe(true);
      expect((await storesOf(p.aOwner, a, ground.arch, STORE_ARCHIVED)).ids).toEqual([fresh]);
      expect(archivedOf((await ok(p.mOwner, `${STORES}/SupplierChannelUnarchive`, { teamId: a, channelId: fresh })).channel)).toBe(false);

      await ok(p.aOwner, `${STORES}/SupplierChannelDelete`, { teamId: a, channelId: fresh });
      expect((await storesOf(p.aOwner, a, ground.arch)).ids).toEqual([ground.archStore]);
    });

    await test.step("SupplierChannelDelete on an archived store → soft: out of the fold, kept and marked deleted", async () => {
      const gone = await storeOf(p.aOwner, a, ground.keep, "MARKETPLACE_TIKTOK", `E2E SArc Toko Hapus ${SUFFIX}`);
      await ok(p.aOwner, `${STORES}/SupplierChannelArchive`, { teamId: a, channelId: gone });
      await ok(p.aAdmin, `${STORES}/SupplierChannelDelete`, { teamId: a, channelId: gone });

      expect((await storesOf(p.aOwner, a, ground.keep, STORE_ARCHIVED)).ids).toEqual([ground.keepStoreArch]);
      expect((await channelsOf(p.aOwner, a, [gone]))[gone]?.deleted).toBe(true);
      await refused(p.aOwner, `${STORES}/SupplierChannelUnarchive`, { teamId: a, channelId: gone }, "not_found");
      await refused(p.aOwner, `${STORES}/SupplierChannelArchive`, { teamId: a, channelId: gone }, "not_found");
    });

    await test.step("SupplierDelete on an archived supplier → soft: out of the archive and its page, kept and marked deleted", async () => {
      const gone = await supplierOf(p.aOwner, a, `E2E SArc Sumber Hapus ${SUFFIX}`);
      await ok(p.aOwner, `${SUPPLIERS}/SupplierArchive`, { teamId: a, supplierId: gone });
      await ok(p.aAdmin, `${SUPPLIERS}/SupplierDelete`, { teamId: a, supplierId: gone });

      expect((await listOf(p.aOwner, a, { scope: "SUPPLIER_LIST_SCOPE_OWN", status: ARCHIVED })).ids).toEqual([ground.arch]);
      await refused(p.aOwner, `${SUPPLIERS}/SupplierDetail`, { teamId: a, supplierId: gone }, "not_found");
      const kept = await byIds(p.aOwner, a, gone);
      expect(kept?.deleted).toBe(true);
      await refused(p.aOwner, `${SUPPLIERS}/SupplierUnarchive`, { teamId: a, supplierId: gone }, "not_found");
      await refused(p.aOwner, `${SUPPLIERS}/SupplierArchive`, { teamId: a, supplierId: gone }, "not_found");
    });
  });

  test("A NEW restock naming an archived supplier or store is refused for every selling role; a restock already naming it goes on", async () => {
    const p = ground.people;
    const a = ground.sellerA;
    const pa = ground.productA;

    // `flight` is named on restocks BEFORE it is archived — the work in flight. Its Shopee store is named too and
    // archived with it; its Tokopedia store stays live, never named.
    const flight = await supplierOf(p.aOwner, a, `E2E SArc Sumber Jalan ${SUFFIX}`);
    const flightStore = await storeOf(p.aOwner, a, flight, "MARKETPLACE_SHOPEE", `E2E SArc Toko Jalan ${SUFFIX}`);
    const flightStore2 = await storeOf(p.aOwner, a, flight, "MARKETPLACE_TOKOPEDIA", `E2E SArc Toko Jalan 2 ${SUFFIX}`);

    const line = (count: number, supplierId: string, supplierChannelId?: string) => ({
      productId: pa.id,
      productCode: pa.code,
      name: pa.name,
      count,
      total: count * 10_000,
      supplierId,
      ...(supplierChannelId ? { supplierChannelId } : {}),
    });
    const base = (receipt: string) => ({ teamId: a, warehouseId: ground.warehouse, financeAccountId: ground.accountA, receipt });
    const create = (who: Person, receipt: string, item: Json) => send(who.token, `${RESTOCKS}/RestockRequestCreate`, { ...base(receipt), items: [item] });
    const restocksOfA = async () =>
      id(
        (await ok(p.aOwner, `${RESTOCKS}/RestockRequestList`, { teamId: a, filter: { productId: pa.id }, page: { page: 1, limit: 1 } })).pageInfo
          ?.totalItems,
      );

    const r1 = (await ok(p.aOwner, `${RESTOCKS}/RestockRequestCreate`, { ...base(`E2E-SARC-1-${SUFFIX}`), items: [line(2, flight, flightStore)] }))
      .request as Json;
    const r2 = (await ok(p.aOwner, `${RESTOCKS}/RestockRequestCreate`, { ...base(`E2E-SARC-2-${SUFFIX}`), items: [line(1, flight)] })).request as Json;
    // B raises from A's supplier — any selling team's may be named (a-team-restocks-from-another-teams-supplier).
    const r4 = (
      await ok(p.bOwner, `${RESTOCKS}/RestockRequestCreate`, {
        teamId: ground.sellerB,
        warehouseId: ground.warehouse,
        financeAccountId: ground.accountB,
        items: [{ productId: ground.productB.id, productCode: ground.productB.code, name: ground.productB.name, count: 1, total: 10_000, supplierId: flight }],
      })
    ).request as Json;

    await ok(p.aOwner, `${STORES}/SupplierChannelArchive`, { teamId: a, channelId: flightStore });
    await ok(p.aOwner, `${SUPPLIERS}/SupplierArchive`, { teamId: a, supplierId: flight });

    await test.step("RestockRequestCreate naming the archived supplier → restock_supplier_archived, nothing written — Owner, Admin, CS", async () => {
      const before = await restocksOfA();
      for (const [n, who] of [p.aOwner, p.aAdmin, p.aCs].entries()) {
        await refusedAs(
          who,
          `${RESTOCKS}/RestockRequestCreate`,
          { ...base(`E2E-SARC-N${n}-${SUFFIX}`), items: [line(1, flight)] },
          "restockSupplierArchived",
        );
      }
      expect(await restocksOfA(), "no restock was written").toBe(before);
    });

    await test.step("another team (B) naming A's archived supplier → restock_supplier_archived (it is there — not not_found)", async () => {
      await refusedAs(
        p.bOwner,
        `${RESTOCKS}/RestockRequestCreate`,
        {
          teamId: ground.sellerB,
          warehouseId: ground.warehouse,
          financeAccountId: ground.accountB,
          items: [{ productId: ground.productB.id, productCode: ground.productB.code, name: ground.productB.name, count: 1, total: 10_000, supplierId: flight }],
        },
        "restockSupplierArchived",
      );
    });

    await test.step("a live supplier's ARCHIVED store → restock_store_archived; its live store → the restock is raised", async () => {
      const before = await restocksOfA();
      for (const [n, who] of [p.aOwner, p.aAdmin, p.aCs].entries()) {
        await refusedAs(
          who,
          `${RESTOCKS}/RestockRequestCreate`,
          { ...base(`E2E-SARC-S${n}-${SUFFIX}`), items: [line(1, ground.keep, ground.keepStoreArch)] },
          "restockStoreArchived",
        );
      }
      expect(await restocksOfA(), "no restock was written").toBe(before);

      const raised = await create(p.aCs, `E2E-SARC-3-${SUFFIX}`, line(1, ground.keep, ground.keepStore));
      expect(raised.status, JSON.stringify(raised.json)).toBe(200);
    });

    const r3 = await (async () => {
      const res = await create(p.aAdmin, `E2E-SARC-3B-${SUFFIX}`, line(4, ground.keep));
      expect(res.status, JSON.stringify(res.json)).toBe(200);

      return res.json.request as Json;
    })();
    const update = (who: Person, request: Json, receipt: string, item: Json) =>
      send(who.token, `${RESTOCKS}/RestockRequestUpdate`, { ...base(receipt), requestId: request.id, items: [item] });

    await test.step("RestockRequestUpdate: a line switched to the archived supplier, or newly naming an archived store → refused", async () => {
      await refusedAs(
        p.aCs,
        `${RESTOCKS}/RestockRequestUpdate`,
        { ...base(`E2E-SARC-3B-${SUFFIX}`), requestId: r3.id, items: [line(4, flight)] },
        "restockSupplierArchived",
      );
      await refusedAs(
        p.aOwner,
        `${RESTOCKS}/RestockRequestUpdate`,
        { ...base(`E2E-SARC-3B-${SUFFIX}`), requestId: r3.id, items: [line(4, ground.keep, ground.keepStoreArch)] },
        "restockStoreArchived",
      );
      const read = (await ok(p.aOwner, `${RESTOCKS}/RestockRequestDetail`, { teamId: a, requestId: r3.id })).request as Json;
      expect(id(read.items?.[0]?.supplierId), "r3's line still names keep").toBe(ground.keep);
      expect(id(read.items?.[0]?.supplierChannelId), "…and no store").toBe("0");
    });

    await test.step("RestockRequestUpdate re-sending a line that already names the archived supplier and store, only its count changed → saved", async () => {
      const res = await update(p.aAdmin, r1, `E2E-SARC-1-${SUFFIX}`, line(3, flight, flightStore));
      expect(res.status, JSON.stringify(res.json)).toBe(200);
      const item = (res.json.request.items as Json[])[0]!;
      expect(id(item.count)).toBe("3");
      expect(id(item.supplierId)).toBe(flight);
      expect(id(item.supplierChannelId)).toBe(flightStore);
    });

    await test.step("a kept archived supplier with a newly named store (its live one) → restock_supplier_archived", async () => {
      await refusedAs(
        p.aOwner,
        `${RESTOCKS}/RestockRequestUpdate`,
        { ...base(`E2E-SARC-1-${SUFFIX}`), requestId: r1.id, items: [line(3, flight, flightStore2)] },
        "restockSupplierArchived",
      );
    });

    await test.step("work in flight goes on: Tiba and Terima of A's restock, Tiba of B's, A's cancel", async () => {
      const arrived = (await ok(p.wStaff, `${RESTOCKS}/RestockRequestArrive`, { teamId: ground.warehouse, requestId: r1.id })).request as Json;
      await ok(p.wOwner, `${RESTOCKS}/RestockRequestAccept`, {
        teamId: ground.warehouse,
        requestId: r1.id,
        lines: (arrived.items as Json[]).map((i) => ({ itemId: i.id, receivedCount: i.count, placements: [{ placementId: ground.rack, quantity: i.count }] })),
      });
      const accepted = (await ok(p.aOwner, `${RESTOCKS}/RestockRequestDetail`, { teamId: a, requestId: r1.id })).request as Json;
      expect(accepted.status).toBe("RESTOCK_REQUEST_STATUS_ACCEPTED");
      expect(id(accepted.items?.[0]?.supplierId), "the accepted line keeps its archived supplier").toBe(flight);

      await ok(p.wAdmin, `${RESTOCKS}/RestockRequestArrive`, { teamId: ground.warehouse, requestId: r4.id });
      const cancelled = (await ok(p.aCs, `${RESTOCKS}/RestockRequestCancel`, { teamId: a, requestId: r2.id })).request as Json;
      expect(cancelled.status).toBe("RESTOCK_REQUEST_STATUS_CANCELLED");
    });
  });
});
