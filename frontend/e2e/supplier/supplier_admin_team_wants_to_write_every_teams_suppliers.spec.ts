import { expect, test } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, login, root } from "../shared/metric_ground";

// THE ADMIN TEAM MANAGES EVERY SELLING TEAM'S SUPPLIERS — the server (#569; the page is #570).
// docs/business/supplier/context_decision.md:
//   · the-admin-team-manages-every-teams-suppliers — the admin team's two roles (Admin Team Owner, Admin Team Admin)
//     write ANY selling team's supplier and its stores: SupplierCreate · SupplierUpdate · SupplierDelete ·
//     SupplierChannelCreate · SupplierChannelUpdate · SupplierChannelDelete, each sent scoped to the team that KEEPS the
//     supplier — its ONE write outside itself; never in a warehouse, the root team or an admin team; every other write
//     stays refused (the-admin-team-monitors-read-only). The supplier stays the selling team's
//     (only-a-selling-team-has-suppliers), which sees the changed record; both deletes stay SOFT
//     (a-deleted-supplier-is-kept-for-its-figures, a-store-delete-is-soft-too).
//   · its page's reads: the list of every selling team's from its OWN team (SupplierList EVERY_TEAM, its Tim filter,
//     SupplierGoods' Terjual / Siap); one supplier's reads scoped to the keeping team, as a monitor's.
//   · the build's ⚠ my-spec rows: the three tab exports stay refused to it (a file, not a read).
//   · Root and the root team's Administrator are unchanged — the bypass.
//   · nobody else gains anything: a selling Owner of ANOTHER team, the keeping team's CS, warehouse roles.
//
// API calls per role (no screen yet), each with its own Login token against the real server — the hand-off's thens.
// Its own teams and people (codes SA?<SUFFIX>, usernames e2esadm…); root's own team is never written.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-sadm-pass-1";
const ROOT_TEAM = "1";
const SUPPLIERS = "supplier.v1.SupplierService";
const STORES = "supplier.v1.SupplierChannelService";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

interface Person {
  name: string;
  token: string;
}

type Key =
  | "aOwner"
  | "aCs"
  | "bOwner"
  | "wOwner"
  | "wAdmin"
  | "wStaff"
  | "mOwner"
  | "mAdmin"
  | "administrator"
  | "root";

const ground = {
  sellerA: "",
  sellerB: "",
  warehouse: "",
  adminTeam: "",
  otherAdminTeam: "",
  product: "",
  // A's own supplier and store, made by A's Owner — what everybody but the admin team must fail to change.
  keep: "",
  keepName: `E2E SAdm Sumber A ${SUFFIX}`,
  keepStore: "",
  keepStoreName: `E2E SAdm Toko A ${SUFFIX}`,
  // B's own supplier, made by B's Owner.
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
 * A SERVER STREAM as `who` (the three exports): every message, and the error its end-stream frame carries — Connect's
 * enveloped JSON, as restock_selling_wants_to_count_and_export_the_list.spec.ts reads it from a page.
 */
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
const PAGE = { page: 1, limit: 200 };

async function team(type: string, name: string, teamCode: string, owner: string): Promise<string> {
  // A team code is at most 10 characters (SA + 1 + 6 digits).
  return id((await asRoot("team.v1.TeamService/TeamCreate", { type, name, teamCode, ownerUserId: owner })).team.id);
}

async function person(teamId: string, key: string, role: string): Promise<Person & { id: string }> {
  const username = `e2esadm${key}${SUFFIX}`; // lowercase letters and digits only
  const created = await asRoot("user.v1.UserService/CreateUser", {
    teamId,
    username,
    password: PASSWORD,
    name: `SAdm ${key} ${SUFFIX}`,
    role,
  });

  return { id: id(created.user.id), name: key, token: await login(username, PASSWORD) };
}

/** A supplier as its keeping team reads it — Detail answers only while it is live. */
async function detailOf(teamId: string, supplierId: string, owner: Person) {
  return (await ok(owner, `${SUPPLIERS}/SupplierDetail`, { teamId, supplierId })).supplier as Json;
}

/** The ids SupplierByIds resolves — deleted ones included, marked. */
async function byIds(who: Person, teamId: string, supplierId: string): Promise<Json | undefined> {
  const res = await ok(who, `${SUPPLIERS}/SupplierByIds`, { teamId, filter: { ids: [supplierId] } });
  const rows = ((res.items ?? {})[supplierId]?.items ?? []) as Json[];

  return rows.map((row) => row.supplier?.mapData?.[supplierId]).find(Boolean) as Json | undefined;
}

/**
 * The six writes on `on`'s supplier and store, each scoped to `teamId`, as `who` — every one must answer `code`. A
 * write the access check refuses never reaches the handler, so the ids need not be the caller's.
 */
async function sixRefused(who: Person, teamId: string, on: { supplier: string; store: string }, code = "permission_denied") {
  await refused(who, `${SUPPLIERS}/SupplierCreate`, { teamId, name: `E2E SAdm refused ${SUFFIX}` }, code);
  await refused(who, `${SUPPLIERS}/SupplierUpdate`, { teamId, supplierId: on.supplier, name: `E2E SAdm refused ${SUFFIX}` }, code);
  await refused(who, `${SUPPLIERS}/SupplierDelete`, { teamId, supplierId: on.supplier }, code);
  await refused(
    who,
    `${STORES}/SupplierChannelCreate`,
    { teamId, supplierId: on.supplier, channelType: "MARKETPLACE_SHOPEE", name: `E2E SAdm refused ${SUFFIX}` },
    code,
  );
  await refused(who, `${STORES}/SupplierChannelUpdate`, { teamId, channelId: on.store, name: `E2E SAdm refused ${SUFFIX}` }, code);
  await refused(who, `${STORES}/SupplierChannelDelete`, { teamId, channelId: on.store }, code);
}

/** A's own supplier and store are exactly as A's Owner made them — nothing refused above landed. */
async function keepIsUntouched() {
  const p = ground.people;
  const supplier = await detailOf(ground.sellerA, ground.keep, p.aOwner);
  expect(supplier.name).toBe(ground.keepName);
  expect(id(supplier.teamId)).toBe(ground.sellerA);

  const stores = await ok(p.aOwner, `${STORES}/SupplierChannelList`, {
    teamId: ground.sellerA,
    filter: { supplierId: ground.keep },
    page: PAGE,
  });
  expect(ids(stores)).toEqual([ground.keepStore]);
  const channels = await ok(p.aOwner, `${STORES}/SupplierChannelByIds`, { teamId: ground.sellerA, ids: [ground.keepStore] });
  expect(channels.channels[ground.keepStore].name).toBe(ground.keepStoreName);

  const own = await ok(p.aOwner, `${SUPPLIERS}/SupplierList`, {
    teamId: ground.sellerA,
    filter: { scope: "SUPPLIER_LIST_SCOPE_OWN" },
    page: PAGE,
  });
  expect(ids(own), "no supplier was added to A by a refused create").toEqual([ground.keep]);
}

test.describe("supplier_service: the admin team writes every selling team's suppliers (#569)", () => {
  test.describe.configure({ mode: "serial", timeout: 180_000 });

  test("Setup: selling teams A and B, a warehouse, two admin teams, their people, A's and B's own supplier", async () => {
    // TeamCreate names an EXISTING person as the Owner, so the three owners are made first in a scratch team of root's.
    const scratch = await team("TEAM_TYPE_SELLING", `E2E SAdm Scratch ${SUFFIX}`, `SAX${SUFFIX}`, ROOT_USER_ID);
    const aOwner = await person(scratch, "aown", "ROLE_SELLING_ADMIN");
    const bOwner = await person(scratch, "bown", "ROLE_SELLING_ADMIN");
    const wOwner = await person(scratch, "wown", "ROLE_SELLING_ADMIN");

    ground.sellerA = await team("TEAM_TYPE_SELLING", `E2E SAdm Seller A ${SUFFIX}`, `SAA${SUFFIX}`, aOwner.id);
    ground.sellerB = await team("TEAM_TYPE_SELLING", `E2E SAdm Seller B ${SUFFIX}`, `SAB${SUFFIX}`, bOwner.id);
    ground.warehouse = await team("TEAM_TYPE_WAREHOUSE", `E2E SAdm Gudang ${SUFFIX}`, `SAW${SUFFIX}`, wOwner.id);
    ground.adminTeam = await team("TEAM_TYPE_ADMIN", `E2E SAdm Admin Team ${SUFFIX}`, `SAM${SUFFIX}`, ROOT_USER_ID);
    ground.otherAdminTeam = await team("TEAM_TYPE_ADMIN", `E2E SAdm Admin Team 2 ${SUFFIX}`, `SAN${SUFFIX}`, ROOT_USER_ID);

    ground.people = {
      aOwner: { ...aOwner, name: "A's Owner" },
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
    const category = (await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E SAdm ${SUFFIX}` })).category.id;
    ground.product = id(
      (
        await asRoot("product.v1.ProductService/ProductCreate", {
          teamId: ground.sellerA,
          productCodePart: `SA${SUFFIX}`,
          name: "Kaos SAdm",
          categoryId: category,
        })
      ).product.id,
    );

    ground.keep = id((await ok(p.aOwner, `${SUPPLIERS}/SupplierCreate`, { teamId: ground.sellerA, name: ground.keepName })).supplier.id);
    ground.keepStore = id(
      (
        await ok(p.aOwner, `${STORES}/SupplierChannelCreate`, {
          teamId: ground.sellerA,
          supplierId: ground.keep,
          channelType: "MARKETPLACE_SHOPEE",
          name: ground.keepStoreName,
        })
      ).channel.id,
    );
    ground.keepB = id((await ok(p.bOwner, `${SUPPLIERS}/SupplierCreate`, { teamId: ground.sellerB, name: `E2E SAdm Sumber B ${SUFFIX}` })).supplier.id);

    await keepIsUntouched();
  });

  for (const [key, inTeam] of [
    ["mOwner", "sellerA"],
    ["mAdmin", "sellerB"],
  ] as const) {
    test(`${key === "mOwner" ? "The Admin Team Owner" : "The Admin Team Admin"} adds, edits and deletes a supplier and its stores in a selling team, scoped to the team that keeps it`, async () => {
      const p = ground.people;
      const who = p[key];
      const teamId = ground[inTeam];
      const owner = inTeam === "sellerA" ? p.aOwner : p.bOwner;
      const name = `E2E SAdm ${key} ${SUFFIX}`;

      let supplier = "";
      await test.step("SupplierCreate in the selling team → the supplier is kept by THAT team, not the admin team", async () => {
        const created = (await ok(who, `${SUPPLIERS}/SupplierCreate`, { teamId, name, contact: "0811" })).supplier;
        supplier = id(created.id);
        expect(id(created.teamId)).toBe(teamId);

        // The selling team reads it as its own.
        const own = await ok(owner, `${SUPPLIERS}/SupplierList`, { teamId, filter: { scope: "SUPPLIER_LIST_SCOPE_OWN" }, page: PAGE });
        expect(ids(own)).toContain(supplier);
      });

      await test.step("SupplierUpdate → the selling team sees the changed record", async () => {
        await ok(who, `${SUPPLIERS}/SupplierUpdate`, { teamId, supplierId: supplier, name: `${name} Baru`, address: "Jl. Pasar 1" });
        const read = await detailOf(teamId, supplier, owner);
        expect(read.name).toBe(`${name} Baru`);
        expect(read.address).toBe("Jl. Pasar 1");
        expect(read.contact).toBe("0811");
      });

      let store = "";
      await test.step("SupplierChannelCreate and SupplierChannelUpdate → the selling team reads the store as changed", async () => {
        store = id(
          (
            await ok(who, `${STORES}/SupplierChannelCreate`, {
              teamId,
              supplierId: supplier,
              channelType: "MARKETPLACE_TOKOPEDIA",
              name: `${name} Toko`,
            })
          ).channel.id,
        );
        await ok(who, `${STORES}/SupplierChannelUpdate`, { teamId, channelId: store, name: `${name} Toko Baru`, uri: "https://toko.example/sadm" });

        const stores = await ok(owner, `${STORES}/SupplierChannelList`, { teamId, filter: { supplierId: supplier }, page: PAGE });
        expect(ids(stores)).toEqual([store]);
        const channel = (await ok(owner, `${STORES}/SupplierChannelByIds`, { teamId, ids: [store] })).channels[store];
        expect(channel.name).toBe(`${name} Toko Baru`);
        expect(channel.uri).toBe("https://toko.example/sadm");
        expect(channel.channelType).toBe("MARKETPLACE_TOKOPEDIA");
      });

      await test.step("SupplierChannelDelete → the store leaves the list and is kept, marked (soft)", async () => {
        await ok(who, `${STORES}/SupplierChannelDelete`, { teamId, channelId: store });
        const stores = await ok(owner, `${STORES}/SupplierChannelList`, { teamId, filter: { supplierId: supplier }, page: PAGE });
        expect(ids(stores)).toEqual([]);
        expect((await ok(owner, `${STORES}/SupplierChannelByIds`, { teamId, ids: [store] })).channels[store].deleted).toBe(true);
      });

      await test.step("SupplierDelete → the supplier leaves the team's list and detail and is kept, marked (soft)", async () => {
        await ok(who, `${SUPPLIERS}/SupplierDelete`, { teamId, supplierId: supplier });
        await refused(owner, `${SUPPLIERS}/SupplierDetail`, { teamId, supplierId: supplier }, "not_found");
        const own = await ok(owner, `${SUPPLIERS}/SupplierList`, { teamId, filter: { scope: "SUPPLIER_LIST_SCOPE_OWN" }, page: PAGE });
        expect(ids(own)).not.toContain(supplier);
        const kept = await byIds(owner, teamId, supplier);
        expect(kept?.name).toBe(`${name} Baru`);
        expect(kept?.deleted).toBe(true);
      });

      await test.step("its write scoped to one selling team never reaches another team's supplier → not_found", async () => {
        const other = inTeam === "sellerA" ? ground.keepB : ground.keep;
        await refused(who, `${SUPPLIERS}/SupplierUpdate`, { teamId, supplierId: other, name: "salah tim" }, "not_found");
        await refused(who, `${SUPPLIERS}/SupplierDelete`, { teamId, supplierId: other }, "not_found");
      });
    });
  }

  test("The admin team's page reads answer: the list of every selling team's from its own team, one supplier's reads scoped to the keeping team", async () => {
    const p = ground.people;
    for (const who of [p.mOwner, p.mAdmin]) {
      await test.step(`${who.name}: SupplierList EVERY_TEAM from its own team, narrowed by the Tim filter`, async () => {
        const a = await ok(who, `${SUPPLIERS}/SupplierList`, {
          teamId: ground.adminTeam,
          filter: { scope: "SUPPLIER_LIST_SCOPE_EVERY_TEAM", ownerTeamId: ground.sellerA },
          page: PAGE,
        });
        expect(ids(a)).toContain(ground.keep);
        expect(ids(a)).not.toContain(ground.keepB);

        const b = await ok(who, `${SUPPLIERS}/SupplierList`, {
          teamId: ground.adminTeam,
          filter: { scope: "SUPPLIER_LIST_SCOPE_EVERY_TEAM", ownerTeamId: ground.sellerB },
          page: PAGE,
        });
        expect(ids(b)).toContain(ground.keepB);
        expect(ids(b)).not.toContain(ground.keep);

        const all = await ok(who, `${SUPPLIERS}/SupplierList`, {
          teamId: ground.adminTeam,
          filter: { scope: "SUPPLIER_LIST_SCOPE_EVERY_TEAM", q: `SAdm Sumber` },
          page: PAGE,
        });
        expect(ids(all)).toEqual(expect.arrayContaining([ground.keep, ground.keepB]));
      });

      await test.step(`${who.name}: SupplierGoods (Terjual / Siap) from its own team`, async () => {
        await ok(who, "inventory.v1.InventoryService/SupplierGoods", {
          teamId: ground.adminTeam,
          supplierIds: [ground.keep, ground.keepB],
          group: "SUPPLIER_GOODS_GROUP_SUPPLIER",
        });
      });

      await test.step(`${who.name}: one supplier's reads, scoped to the team that keeps it`, async () => {
        const teamId = ground.sellerA;
        expect((await ok(who, `${SUPPLIERS}/SupplierDetail`, { teamId, supplierId: ground.keep })).supplier.name).toBe(ground.keepName);
        expect(ids(await ok(who, `${STORES}/SupplierChannelList`, { teamId, filter: { supplierId: ground.keep }, page: PAGE }))).toEqual([
          ground.keepStore,
        ]);
        await ok(who, `${STORES}/SupplierProductList`, { teamId, filter: { supplierId: ground.keep }, page: PAGE });
        expect((await byIds(who, teamId, ground.keep))?.name).toBe(ground.keepName);
        expect((await ok(who, `${STORES}/SupplierChannelByIds`, { teamId, ids: [ground.keepStore] })).channels[ground.keepStore].name).toBe(
          ground.keepStoreName,
        );
      });

      await test.step(`${who.name}: one supplier's read sent with the admin team's OWN id → permission_denied`, async () => {
        await refused(who, `${SUPPLIERS}/SupplierDetail`, { teamId: ground.adminTeam, supplierId: ground.keep });
      });
    }
  });

  test("The admin team writes nowhere else: not from its own team, another admin team, a warehouse or the root team — and no other write, no export", async () => {
    const p = ground.people;
    const on = { supplier: ground.keep, store: ground.keepStore };
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

    for (const who of [p.mOwner, p.mAdmin]) {
      await test.step(`${who.name}: the six writes scoped to its own admin team → permission_denied`, async () => {
        await sixRefused(who, ground.adminTeam, on);
      });
      await test.step(`${who.name}: the six writes scoped to another admin team → permission_denied`, async () => {
        await sixRefused(who, ground.otherAdminTeam, on);
      });
      await test.step(`${who.name}: the six writes scoped to a warehouse → permission_denied`, async () => {
        await sixRefused(who, ground.warehouse, on);
      });
      await test.step(`${who.name}: the six writes scoped to the root team → permission_denied`, async () => {
        await sixRefused(who, ROOT_TEAM, on);
      });

      await test.step(`${who.name}: a product write in the same selling team (ProductUpdate) → permission_denied`, async () => {
        await refused(who, "product.v1.ProductService/ProductUpdate", { teamId: ground.sellerA, productId: ground.product, name: "Kaos diubah" });
      });

      await test.step(`${who.name}: the three tab exports in the keeping team → permission_denied (a file, not a read)`, async () => {
        for (const [method, body] of [
          [`${STORES}/SupplierChannelExport`, { teamId: ground.sellerA, filter: { supplierId: ground.keep } }],
          [`${STORES}/SupplierProductExport`, { teamId: ground.sellerA, filter: { supplierId: ground.keep } }],
          [
            "supplier.v1.SupplierAnalyticService/SupplierFigureExport",
            {
              teamId: ground.sellerA,
              groupBy: "GROUP_TYPE_DAILY",
              filters: [{ dateRangeFilter: { dateMin: today, dateMax: today } }, { supplierFilter: { supplierId: ground.keep } }],
            },
          ],
        ] as const) {
          const res = await stream(who, method, body);
          expect(res.error?.code, `${who.name} · ${method} → ${JSON.stringify(res)}`).toBe("permission_denied");
          expect(res.messages).toEqual([]);
        }
      });
    }

    await test.step("control: A's Owner exports the Toko tab — the stream the refusals above go through answers a file", async () => {
      const res = await stream(p.aOwner, `${STORES}/SupplierChannelExport`, { teamId: ground.sellerA, filter: { supplierId: ground.keep } });
      expect(res.error, JSON.stringify(res)).toBeNull();
      expect(res.messages.some((m) => String(m.downloadUrl ?? "") !== "")).toBe(true);
    });

    await test.step("A's own supplier and store are untouched", keepIsUntouched);
  });

  test("Nobody else gains a write: a selling Owner of ANOTHER team, the keeping team's CS, the warehouse's roles", async () => {
    const p = ground.people;
    const on = { supplier: ground.keep, store: ground.keepStore };

    await test.step("B's Owner: the six on A's supplier scoped to A → permission_denied", async () => {
      await sixRefused(p.bOwner, ground.sellerA, on);
    });

    await test.step("B's Owner: the five on A's supplier scoped to its own team B → not_found", async () => {
      await refused(p.bOwner, `${SUPPLIERS}/SupplierUpdate`, { teamId: ground.sellerB, supplierId: ground.keep, name: "dari B" }, "not_found");
      await refused(p.bOwner, `${SUPPLIERS}/SupplierDelete`, { teamId: ground.sellerB, supplierId: ground.keep }, "not_found");
      await refused(
        p.bOwner,
        `${STORES}/SupplierChannelCreate`,
        { teamId: ground.sellerB, supplierId: ground.keep, channelType: "MARKETPLACE_SHOPEE", name: "dari B" },
        "not_found",
      );
      await refused(p.bOwner, `${STORES}/SupplierChannelUpdate`, { teamId: ground.sellerB, channelId: ground.keepStore, name: "dari B" }, "not_found");
      await refused(p.bOwner, `${STORES}/SupplierChannelDelete`, { teamId: ground.sellerB, channelId: ground.keepStore }, "not_found");
    });

    await test.step("A's CS: the six in its own team → permission_denied", async () => {
      await sixRefused(p.aCs, ground.sellerA, on);
    });

    for (const who of [p.wOwner, p.wAdmin, p.wStaff]) {
      await test.step(`${who.name}: the six scoped to A, and scoped to its own warehouse → permission_denied`, async () => {
        await sixRefused(who, ground.sellerA, on);
        await sixRefused(who, ground.warehouse, on);
      });
    }

    await test.step("A's own supplier and store are untouched", keepIsUntouched);
  });

  test("Root and the Administrator are unchanged: the six writes inside a selling team pass; a supplier in a warehouse is still refused", async () => {
    const p = ground.people;
    for (const who of [p.root, p.administrator]) {
      await test.step(`${who.name}: the six inside A`, async () => {
        const teamId = ground.sellerA;
        const name = `E2E SAdm ${who.name} ${SUFFIX}`;
        const supplier = id((await ok(who, `${SUPPLIERS}/SupplierCreate`, { teamId, name })).supplier.id);
        await ok(who, `${SUPPLIERS}/SupplierUpdate`, { teamId, supplierId: supplier, name: `${name} Baru` });
        expect((await detailOf(teamId, supplier, p.aOwner)).name).toBe(`${name} Baru`);
        const store = id(
          (await ok(who, `${STORES}/SupplierChannelCreate`, { teamId, supplierId: supplier, channelType: "MARKETPLACE_SHOPEE", name: `${name} Toko` }))
            .channel.id,
        );
        await ok(who, `${STORES}/SupplierChannelUpdate`, { teamId, channelId: store, name: `${name} Toko Baru` });
        await ok(who, `${STORES}/SupplierChannelDelete`, { teamId, channelId: store });
        await ok(who, `${SUPPLIERS}/SupplierDelete`, { teamId, supplierId: supplier });
        expect((await byIds(p.aOwner, teamId, supplier))?.deleted).toBe(true);
      });

      await test.step(`${who.name}: SupplierCreate in a warehouse → failed_precondition (only a selling team keeps suppliers)`, async () => {
        await refused(who, `${SUPPLIERS}/SupplierCreate`, { teamId: ground.warehouse, name: `E2E SAdm gudang ${SUFFIX}` }, "failed_precondition");
      });
    }

    await test.step("A's own supplier and store are untouched", keepIsUntouched);
  });
});
