import { expect, test } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, login } from "../shared/metric_ground";

// THE TEAM'S NOTIFICATION FEED, END TO END THROUGH THE EVENTS (#331 — notification_service, the backend only: no screen
// draws it until #333). docs/business/notification/context_decision.md:
//   · the-bell-is-a-teams-notification-feed — an act of ANOTHER team that concerns this team writes one notification
//     for that team, never for the acting team; every member sees it, read/unread is per PERSON; a member's items from
//     before they joined read as read; the ⚠ topic → team table (restock-created → the warehouse it goes to,
//     restock-accepted → the selling team, warehouse-transfer-created → warehouse A AND warehouse B, each naming the
//     other);
//   · the admin team MONITORS read-only (CLAUDE.md, the roling system): the two reads answer — every item read, count 0
//     — and both marks are refused; a person who is not in the team is refused all four.
//
// API calls per role (no screen yet), against the real server: each act is a real RPC by the acting team's own person,
// the domain event travels through the e2e's Pub/Sub emulator to notification_service's push subscription, and each
// receiving person reads the feed with their own Login token. The push is asynchronous, so a feed is polled until the
// item lands — one event writes every receiving team's item in ONE Notify, so once one team's item is there, any item
// (wrongly) written for another team is there too.
//
// ⚠ STALE EVENTS. The e2e's Pub/Sub project outlives each database: a worker's project keeps its topics across batches
// and runs while every batch starts on a fresh database, so an event published against an EARLIER database can still
// be delivered — the first run that made the notification subscriptions on the e2e PC received 99+ of them at once
// (transfers of teams 2/3/4 from three hours before, written with no team names). Team ids restart with each database,
// so such an item can land in this spec's teams. A feed is therefore read as the items THIS spec's acts wrote (they
// happened after its Setup began — `ground.since`); the unread counts need no filter, as a stale item happened before
// any of these people joined and reads as read for every one of them (*a new member*).
// Since #338 the san runner drops each batch's events backlog before and after Playwright (tools/san
// pubsub_backlog.go — it deletes the project's subscriptions AND its topics: on the emulator a subscription made on a
// topic with retention is handed the topic's whole retained history, so deleting only the subscriptions replayed it;
// global-setup's `pubsub ensure` makes both again, empty), so no such item should reach a batch any more: the last
// test reads the feeds UNFILTERED and pins that. The filter stays, so a plain `npx playwright test` (no san runner, no
// drop) still checks the feed rules themselves.
//
// Its own teams and people (codes NF?<SUFFIX>, usernames e2enotf…), root's own team never touched.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-notif-pass-1";
const SVC = "notification.v1.NotificationService";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

interface Person {
  username: string;
  token: string;
}

type Key =
  | "sOwner"
  | "sAdmin"
  | "sCs"
  | "aOwner"
  | "aAdmin"
  | "aStaff"
  | "bOwner"
  | "monitor";

const ground = {
  // When the Setup began, unix seconds (a margin of 2) — every item this spec's acts write happened after it.
  since: 0,
  seller: "",
  sellerName: `E2E Notif Seller ${SUFFIX}`,
  whA: "",
  whAName: `E2E Notif Gudang A ${SUFFIX}`,
  whB: "",
  whBName: `E2E Notif Gudang B ${SUFFIX}`,
  rackA: "",
  product: "",
  productCode: "",
  account: "",
  restock: "",
  restockItem: "",
  transfer: "",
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

/** An RPC that must be answered: its JSON body. */
async function ok(token: string, method: string, body: unknown): Promise<Json> {
  const res = await send(token, method, body);
  expect(res.status, `${method} ${JSON.stringify(body)} → ${JSON.stringify(res.json)}`).toBe(200);

  return res.json;
}

/** An RPC that must be refused as permission_denied. */
async function refused(token: string, method: string, body: unknown) {
  const res = await send(token, method, body);
  expect(res.status, `${method} ${JSON.stringify(body)} → ${JSON.stringify(res.json)}`).toBe(403);
  expect(res.json.code).toBe("permission_denied");
}

// proto3 JSON leaves a zero / false out, and a uint64 arrives as a string.
const num = (v: unknown) => Number(v ?? 0);
const id = (v: unknown) => String(v ?? "0");

async function team(type: string, name: string, teamCode: string, owner: string): Promise<string> {
  // A team code is at most 10 characters (NF + 1 + 6 digits).
  return id((await asRoot("team.v1.TeamService/TeamCreate", { type, name, teamCode, ownerUserId: owner })).team.id);
}

async function person(teamId: string, key: string, role: string): Promise<Person & { id: string }> {
  const username = `e2enotf${key}${SUFFIX}`; // lowercase letters and digits only
  const created = await asRoot("user.v1.UserService/CreateUser", {
    teamId,
    username,
    password: PASSWORD,
    name: `Notif ${key} ${SUFFIX}`,
    role,
  });

  return { id: id(created.user.id), username, token: await login(username, PASSWORD) };
}

// ── the feed, as one person reads it ────────────────────────────────────────────────────────────────────────────────

const unread = async (who: Person, teamId: string) =>
  num((await ok(who.token, `${SVC}/NotificationUnreadCount`, { teamId })).count);

/** `who`'s feed of `teamId`, newest first — the items THIS spec's acts wrote (see ⚠ STALE EVENTS above). */
async function feed(who: Person, teamId: string): Promise<Json[]> {
  const res = await ok(who.token, `${SVC}/NotificationList`, { teamId, page: { page: 1, limit: 20 } });

  return ((res.items ?? []) as Json[]).filter((item) => num(item.occurredAtUnix) >= ground.since);
}

/** Waits for the event's push to land: `who`'s feed of `teamId` holds `n` items. */
async function landed(who: Person, teamId: string, n: number) {
  await expect
    .poll(async () => (await feed(who, teamId)).length, { timeout: 30_000, message: `${who.username}'s feed of ${teamId}` })
    .toBe(n);
}

/** One item as the bell would build its sentence from it — what the act was, on what, by whom, naming whom. */
const shape = (item: Json) => ({
  kind: String(item.kind),
  recordId: id(item.recordId),
  actorTeamId: id(item.actorTeamId),
  actorTeamName: String(item.actorTeamName ?? ""),
  otherTeamId: id(item.otherTeamId),
  otherTeamName: String(item.otherTeamName ?? ""),
});

const reads = (items: Json[]) => items.map((item) => Boolean(item.read));

test.describe("notification_service: a team's feed, written from another team's act (#331)", () => {
  test.describe.configure({ mode: "serial", timeout: 120_000 });

  test("Setup: a selling team S, warehouses A and B, their people, the admin team's monitor", async () => {
    ground.since = Math.floor(Date.now() / 1000) - 2;

    // TeamCreate names an EXISTING person as the Owner, so the three owners are made first in a scratch team of root's.
    const scratch = await team("TEAM_TYPE_SELLING", `E2E Notif Scratch ${SUFFIX}`, `NFX${SUFFIX}`, ROOT_USER_ID);
    const sOwner = await person(scratch, "sown", "ROLE_SELLING_ADMIN");
    const aOwner = await person(scratch, "aown", "ROLE_SELLING_ADMIN");
    const bOwner = await person(scratch, "bown", "ROLE_SELLING_ADMIN");

    ground.seller = await team("TEAM_TYPE_SELLING", ground.sellerName, `NFS${SUFFIX}`, sOwner.id);
    ground.whA = await team("TEAM_TYPE_WAREHOUSE", ground.whAName, `NFA${SUFFIX}`, aOwner.id);
    ground.whB = await team("TEAM_TYPE_WAREHOUSE", ground.whBName, `NFB${SUFFIX}`, bOwner.id);
    const adminTeam = await team("TEAM_TYPE_ADMIN", `E2E Notif Admin Team ${SUFFIX}`, `NFM${SUFFIX}`, ROOT_USER_ID);

    ground.people = {
      sOwner,
      sAdmin: await person(ground.seller, "sadm", "ROLE_SELLING_ADMIN"),
      sCs: await person(ground.seller, "scs", "ROLE_SELLING_CS"),
      aOwner,
      aAdmin: await person(ground.whA, "aadm", "ROLE_WAREHOUSE_ADMIN"),
      aStaff: await person(ground.whA, "astf", "ROLE_WAREHOUSE_STAFF"),
      bOwner,
      monitor: await person(adminTeam, "mon", "ROLE_ADMIN_OWNER"),
    };

    ground.rackA = id((await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.whA, code: `nf-a-${SUFFIX}` })).rack.id);
    const category = (await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E Notif ${SUFFIX}` })).category.id;
    const product = (
      await asRoot("product.v1.ProductService/ProductCreate", {
        teamId: ground.seller,
        productCodePart: `NF${SUFFIX}`,
        name: "Kaos Notif",
        categoryId: category,
      })
    ).product;
    ground.product = id(product.id);
    ground.productCode = String(product.productCode);
    ground.account = id(
      (
        await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId: ground.seller,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E notif restock ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `E2E-NTF-${SUFFIX}`,
          openingBalance: 0,
          openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
        })
      ).account.id,
    );

    // Nothing has happened yet: every member's feed of their own team is empty.
    const p = ground.people;
    for (const [who, teamId] of [
      [p.sOwner, ground.seller],
      [p.sAdmin, ground.seller],
      [p.sCs, ground.seller],
      [p.aOwner, ground.whA],
      [p.aAdmin, ground.whA],
      [p.aStaff, ground.whA],
      [p.bOwner, ground.whB],
    ] as const) {
      expect(await feed(who, teamId), `${who.username}'s feed`).toEqual([]);
      expect(await unread(who, teamId), `${who.username}'s count`).toBe(0);
    }
  });

  test("S's owner raises a restock to A: A's owner, admin and staff each read 1 unread RESTOCK_CREATED naming S — S's own feed stays empty", async () => {
    const p = ground.people;
    const created = await ok(p.sOwner.token, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: ground.seller,
      warehouseId: ground.whA,
      financeAccountId: ground.account,
      items: [{ productId: ground.product, productCode: ground.productCode, name: "Kaos Notif", count: 5, total: 50000 }],
    });
    ground.restock = id(created.request.id);
    ground.restockItem = id(created.request.items[0].id);

    await landed(p.aOwner, ground.whA, 1);

    for (const who of [p.aOwner, p.aAdmin, p.aStaff]) {
      const items = await feed(who, ground.whA);
      expect(items.map(shape), `${who.username}'s feed of A`).toEqual([
        {
          kind: "NOTIFICATION_KIND_RESTOCK_CREATED",
          recordId: ground.restock,
          actorTeamId: ground.seller,
          actorTeamName: ground.sellerName,
          otherTeamId: "0",
          otherTeamName: "",
        },
      ]);
      expect(reads(items), `${who.username}: unread`).toEqual([false]);
      expect(await unread(who, ground.whA), `${who.username}'s count`).toBe(1);
    }

    // Never the acting team: S hears nothing of its own act.
    for (const who of [p.sOwner, p.sAdmin, p.sCs]) {
      expect(await feed(who, ground.seller), `${who.username}'s feed of S`).toEqual([]);
      expect(await unread(who, ground.seller), `${who.username}'s count`).toBe(0);
    }
  });

  test("A's staff accepts it: S's owner, admin and cs each read RESTOCK_ACCEPTED naming A — A gets nothing new", async () => {
    const p = ground.people;
    await ok(p.aStaff.token, "inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: ground.whA,
      requestId: ground.restock,
      lines: [{ itemId: ground.restockItem, receivedCount: 5, placements: [{ placementId: ground.rackA, quantity: 5 }] }],
    });

    await landed(p.sOwner, ground.seller, 1);

    for (const who of [p.sOwner, p.sAdmin, p.sCs]) {
      const items = await feed(who, ground.seller);
      expect(items.map(shape), `${who.username}'s feed of S`).toEqual([
        {
          kind: "NOTIFICATION_KIND_RESTOCK_ACCEPTED",
          recordId: ground.restock,
          actorTeamId: ground.whA,
          actorTeamName: ground.whAName,
          otherTeamId: "0",
          otherTeamName: "",
        },
      ]);
      expect(reads(items), `${who.username}: unread`).toEqual([false]);
      expect(await unread(who, ground.seller), `${who.username}'s count`).toBe(1);
    }

    // A accepted it itself: its feed still holds only the restock it was sent.
    for (const who of [p.aOwner, p.aAdmin, p.aStaff]) {
      expect((await feed(who, ground.whA)).map((item) => item.kind), `${who.username}'s feed of A`).toEqual([
        "NOTIFICATION_KIND_RESTOCK_CREATED",
      ]);
      expect(await unread(who, ground.whA), `${who.username}'s count`).toBe(1);
    }
  });

  test("S's transfer from A to B: A and B each read WAREHOUSE_TRANSFER_CREATED naming the other warehouse — newest first; S gets nothing new", async () => {
    const p = ground.people;
    const created = await ok(p.sOwner.token, "inventory.v1.WarehouseTransferService/WarehouseTransferCreate", {
      teamId: ground.seller,
      fromWarehouseId: ground.whA,
      toWarehouseId: ground.whB,
      lines: [{ productId: ground.product, count: "2" }],
    });
    ground.transfer = id(created.transfer.id);

    await landed(p.aOwner, ground.whA, 2);
    await landed(p.bOwner, ground.whB, 1);

    // A sends it: its new item names B, and sits ABOVE the restock — newest first.
    for (const who of [p.aOwner, p.aAdmin, p.aStaff]) {
      const items = await feed(who, ground.whA);
      expect(items.map(shape), `${who.username}'s feed of A`).toEqual([
        {
          kind: "NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED",
          recordId: ground.transfer,
          actorTeamId: ground.seller,
          actorTeamName: ground.sellerName,
          otherTeamId: ground.whB,
          otherTeamName: ground.whBName,
        },
        {
          kind: "NOTIFICATION_KIND_RESTOCK_CREATED",
          recordId: ground.restock,
          actorTeamId: ground.seller,
          actorTeamName: ground.sellerName,
          otherTeamId: "0",
          otherTeamName: "",
        },
      ]);
      expect(await unread(who, ground.whA), `${who.username}'s count`).toBe(2);
    }

    // B receives it: its item names A.
    const b = await feed(p.bOwner, ground.whB);
    expect(b.map(shape), "B's owner's feed of B").toEqual([
      {
        kind: "NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED",
        recordId: ground.transfer,
        actorTeamId: ground.seller,
        actorTeamName: ground.sellerName,
        otherTeamId: ground.whA,
        otherTeamName: ground.whAName,
      },
    ]);
    expect(await unread(p.bOwner, ground.whB), "B's owner's count").toBe(1);

    // The acting team again hears nothing of its own act.
    expect((await feed(p.sOwner, ground.seller)).map((item) => item.kind), "S's feed").toEqual([
      "NOTIFICATION_KIND_RESTOCK_ACCEPTED",
    ]);
  });

  test("NotificationMarkRead is per person: A's admin reads the restock item — their count drops, the owner's and the staff's do not", async () => {
    const p = ground.people;
    const items = await feed(p.aAdmin, ground.whA);
    const restockItem = items.find((item) => item.kind === "NOTIFICATION_KIND_RESTOCK_CREATED");
    expect(restockItem, "the restock item").toBeTruthy();

    await ok(p.aAdmin.token, `${SVC}/NotificationMarkRead`, { teamId: ground.whA, notificationIds: [id(restockItem!.id)] });

    expect(await unread(p.aAdmin, ground.whA), "A's admin's count").toBe(1);
    expect(reads(await feed(p.aAdmin, ground.whA)), "A's admin: the transfer unread, the restock read").toEqual([false, true]);
    expect(await unread(p.aOwner, ground.whA), "A's owner's count").toBe(2);
    expect(reads(await feed(p.aOwner, ground.whA)), "A's owner: both unread").toEqual([false, false]);
    expect(await unread(p.aStaff, ground.whA), "A's staff's count").toBe(2);

    // Idempotent: marking it again changes nothing.
    await ok(p.aAdmin.token, `${SVC}/NotificationMarkRead`, { teamId: ground.whA, notificationIds: [id(restockItem!.id)] });
    expect(await unread(p.aAdmin, ground.whA), "A's admin's count after a second mark").toBe(1);

    // An id that is not one of A's items (B's transfer item) is skipped, never written — the call is not refused.
    const bItem = (await feed(p.bOwner, ground.whB))[0];
    await ok(p.aAdmin.token, `${SVC}/NotificationMarkRead`, { teamId: ground.whA, notificationIds: [id(bItem.id)] });
    expect(await unread(p.aAdmin, ground.whA), "A's admin's count").toBe(1);
    expect(await unread(p.bOwner, ground.whB), "B's owner's count — untouched").toBe(1);
  });

  test("NotificationMarkAllRead is per person: A's staff reads all — their count 0, nobody else's", async () => {
    const p = ground.people;
    await ok(p.aStaff.token, `${SVC}/NotificationMarkAllRead`, { teamId: ground.whA });

    expect(await unread(p.aStaff, ground.whA), "A's staff's count").toBe(0);
    expect(reads(await feed(p.aStaff, ground.whA)), "A's staff: both read").toEqual([true, true]);
    expect(await unread(p.aOwner, ground.whA), "A's owner's count").toBe(2);
    expect(await unread(p.aAdmin, ground.whA), "A's admin's count").toBe(1);
    expect(await unread(p.bOwner, ground.whB), "B's owner's count").toBe(1);
    expect(await unread(p.sOwner, ground.seller), "S's owner's count").toBe(1);

    // Idempotent.
    await ok(p.aStaff.token, `${SVC}/NotificationMarkAllRead`, { teamId: ground.whA });
    expect(await unread(p.aStaff, ground.whA), "A's staff's count after a second mark-all").toBe(0);
  });

  test("A person added to A after the items reads them all as read — count 0", async () => {
    const late = await person(ground.whA, "alat", "ROLE_WAREHOUSE_STAFF");

    expect(await unread(late, ground.whA), "the new staff's count").toBe(0);
    const items = await feed(late, ground.whA);
    expect(items.map((item) => item.kind), "the new staff sees A's whole feed").toEqual([
      "NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED",
      "NOTIFICATION_KIND_RESTOCK_CREATED",
    ]);
    expect(reads(items), "both read").toEqual([true, true]);
  });

  test("The admin team's monitor in A: List and UnreadCount answer — every item read, count 0 — and both marks are refused", async () => {
    const monitor = ground.people.monitor;
    const items = await feed(monitor, ground.whA);
    expect(items.map((item) => item.kind), "the monitor reads A's feed").toEqual([
      "NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED",
      "NOTIFICATION_KIND_RESTOCK_CREATED",
    ]);
    expect(reads(items), "every item read").toEqual([true, true]);
    expect(await unread(monitor, ground.whA), "the monitor's count").toBe(0);

    await refused(monitor.token, `${SVC}/NotificationMarkRead`, { teamId: ground.whA, notificationIds: [id(items[0].id)] });
    await refused(monitor.token, `${SVC}/NotificationMarkAllRead`, { teamId: ground.whA });

    // The refusals wrote nothing for anyone.
    expect(await unread(ground.people.aOwner, ground.whA), "A's owner's count").toBe(2);
  });

  test("A person not in A (S's cs) is refused all four RPCs on A", async () => {
    const outsider = ground.people.sCs;
    const someItem = (await feed(ground.people.aOwner, ground.whA))[0];

    await refused(outsider.token, `${SVC}/NotificationList`, { teamId: ground.whA, page: { page: 1, limit: 20 } });
    await refused(outsider.token, `${SVC}/NotificationUnreadCount`, { teamId: ground.whA });
    await refused(outsider.token, `${SVC}/NotificationMarkRead`, { teamId: ground.whA, notificationIds: [id(someItem.id)] });
    await refused(outsider.token, `${SVC}/NotificationMarkAllRead`, { teamId: ground.whA });

    expect(await unread(ground.people.aOwner, ground.whA), "A's owner's count — untouched").toBe(2);
  });

  test("regression (#338): no item from an earlier database reaches this batch — S's, A's and B's whole feeds hold only this spec's acts", async () => {
    // Unfiltered: an item that happened before the Setup began can only be an event of an EARLIER database (these
    // teams did not exist before it), delivered because the worker's Pub/Sub project kept it. The san runner drops the
    // backlog before every batch (#338); a red here means it did not — or the run did not go through `san test`
    // (`go run ./tools/san pubsub --project <the run's E2E_PUBSUB_PROJECT> --emulator drop-backlog` clears it by hand).
    const p = ground.people;
    for (const [who, teamId, own] of [
      [p.sOwner, ground.seller, 1],
      [p.aOwner, ground.whA, 2],
      [p.bOwner, ground.whB, 1],
    ] as const) {
      const res = await ok(who.token, `${SVC}/NotificationList`, { teamId, page: { page: 1, limit: 20 } });
      const items = (res.items ?? []) as Json[];
      const stale = items.filter((item) => num(item.occurredAtUnix) < ground.since).map(shape);
      expect(stale, `${who.username}'s feed of ${teamId}: items older than the Setup (an earlier database's events)`).toEqual([]);
      expect(items.length, `${who.username}'s feed of ${teamId}: only this spec's items`).toBe(own);
    }
  });
});
