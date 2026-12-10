import { expect, test } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, login, root } from "../shared/metric_ground";

// A TEAM'S NOTIFICATION IS PUSHED TO ITS MEMBERS' DEVICES (#334 — notification_service's push, the backend only: no
// screen registers a device until #335). docs/business/notification/context_decision.md:
//   · the-notifications-are-pushed-through-fcm — every notification written for a team is pushed to every registered
//     device of every member of that team whose push switch is ON, naming the team; a person's devices and switch are
//     their own (any signed-in person, on THEMSELVES, no team scope); a token belongs to ONE person — registering a
//     token another person holds MOVES it; Unregister never removes another person's token; a dead token is removed, a
//     failed push never loses the notification (its ⚠ my-spec table);
//   · the-bell-is-a-teams-notification-feed — who a notification is for: never the acting team, never a person who is
//     not a member (the admin team's monitor, Root).
//
// dev and e2e run the FAKE push transport (no Firebase keys): it records what it would send, read per token at
// GET {API_URL}/dev/notification-pushes?token=<token> → {"pushes":[{token,user_id,platform,push,sent_at}]}, oldest first,
// `push` being NotificationPush as protojson. A token starting `fake-dead-` is answered dead, `fake-fail-` fails. The
// record lives in the server's memory, so every token here carries this run's SUFFIX. A push goes out after the event
// is processed (Pub/Sub push → notification_service → Notify → push): the record is polled.
//
// API calls per role, against the real server. Its own teams and people (codes NP?<SUFFIX>, usernames e2enpsh…), root's
// own team never touched (the Administrator is a new member of it, as expense_root_team_wants_to_record makes one).

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-npush-pass-1";
const SVC = "notification.v1.NotificationService";
const WEB = "NOTIFICATION_DEVICE_PLATFORM_WEB";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

interface Person {
  id: string;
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
  | "dual"
  | "bOwner"
  | "monitor"
  | "administrator"
  | "root";

const ground = {
  seller: "",
  sellerName: `E2E NPush Seller ${SUFFIX}`,
  whA: "",
  whAName: `E2E NPush Gudang A ${SUFFIX}`,
  whB: "",
  whBName: `E2E NPush Gudang B ${SUFFIX}`,
  rackA: "",
  product: "",
  productCode: "",
  account: "",
  restock: "",
  restockItem: "",
  transfer: "",
  people: {} as Record<Key, Person>,
};

/** A device token of this run — unique, so the fake's in-memory record holds only this spec's pushes on it. */
const tok = (name: string) => `e2e-npsh-${name}-${SUFFIX}`;
const DEAD = `fake-dead-e2e-npsh-aown-${SUFFIX}`;
const FAIL = `fake-fail-e2e-npsh-astf-${SUFFIX}`;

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

/** An RPC that must be refused with `code` (Connect's JSON error). */
async function refusedAs(token: string | null, method: string, body: unknown, status: number, code: string) {
  const res = await send(token, method, body);
  expect(res.status, `${method} ${JSON.stringify(body)} → ${JSON.stringify(res.json)}`).toBe(status);
  expect(res.json.code, `${method}: the error's code`).toBe(code);
}

// proto3 JSON leaves a zero / false out, and a uint64 arrives as a string.
const id = (v: unknown) => String(v ?? "0");

async function team(type: string, name: string, teamCode: string, owner: string): Promise<string> {
  // A team code is at most 10 characters (NP + 1 + 6 digits).
  return id((await asRoot("team.v1.TeamService/TeamCreate", { type, name, teamCode, ownerUserId: owner })).team.id);
}

async function person(teamId: string, key: string, role: string): Promise<Person> {
  const username = `e2enpsh${key}${SUFFIX}`; // lowercase letters and digits only
  const created = await asRoot("user.v1.UserService/CreateUser", {
    teamId,
    username,
    password: PASSWORD,
    name: `NPush ${key} ${SUFFIX}`,
    role,
  });

  return { id: id(created.user.id), username, token: await login(username, PASSWORD) };
}

// ── a person's devices and switch ─────────────────────────────────────────────────────────────────────────────────

const register = (who: Person, token: string) =>
  ok(who.token, `${SVC}/NotificationDeviceRegister`, { token, platform: WEB });
const unregister = (who: Person, token: string) => ok(who.token, `${SVC}/NotificationDeviceUnregister`, { token });
const pushOn = async (who: Person) => Boolean((await ok(who.token, `${SVC}/NotificationPushSettingGet`, {})).pushOn);
const setPush = (who: Person, on: boolean) => ok(who.token, `${SVC}/NotificationPushSettingSet`, { pushOn: on });

// ── what the fake pushed ──────────────────────────────────────────────────────────────────────────────────────────

interface Pushed {
  userId: string;
  platform: string;
  teamId: string;
  teamName: string;
  kind: string;
  recordId: string;
  read: boolean;
  actorTeamName: string;
}

/** Every push the fake recorded on `token`, oldest first. */
async function pushes(token: string): Promise<Pushed[]> {
  const res = await fetch(`${API_URL}/dev/notification-pushes?token=${encodeURIComponent(token)}`);
  expect(res.status, `GET /dev/notification-pushes?token=${token}`).toBe(200);
  const body = (await res.json()) as { pushes: Json[] };

  return body.pushes.map((p) => {
    const push = p.push as Json;
    const n = (push.notification ?? {}) as Json;

    return {
      userId: id(p.user_id),
      platform: String(p.platform),
      teamId: id(push.teamId),
      teamName: String(push.teamName ?? ""),
      kind: String(n.kind),
      recordId: id(n.recordId),
      read: Boolean(n.read),
      actorTeamName: String(n.actorTeamName ?? ""),
    };
  });
}

/** Waits until the fake has pushed `n` times on `token`. */
async function pushedTimes(token: string, n: number) {
  await expect
    .poll(async () => (await pushes(token)).length, { timeout: 30_000, message: `pushes on ${token}` })
    .toBe(n);
}

test.describe("notification_service: a team's notification is pushed to its members' devices (#334)", () => {
  test.describe.configure({ mode: "serial", timeout: 120_000 });

  test("Setup: a selling team S, warehouses A and B, their people, a person in both A and B, the admin team's monitor, an Administrator", async () => {
    // TeamCreate names an EXISTING person as the Owner, so the three owners are made first in a scratch team of root's.
    const scratch = await team("TEAM_TYPE_SELLING", `E2E NPush Scratch ${SUFFIX}`, `NPX${SUFFIX}`, ROOT_USER_ID);
    const sOwner = await person(scratch, "sown", "ROLE_SELLING_ADMIN");
    const aOwner = await person(scratch, "aown", "ROLE_SELLING_ADMIN");
    const bOwner = await person(scratch, "bown", "ROLE_SELLING_ADMIN");

    ground.seller = await team("TEAM_TYPE_SELLING", ground.sellerName, `NPS${SUFFIX}`, sOwner.id);
    ground.whA = await team("TEAM_TYPE_WAREHOUSE", ground.whAName, `NPA${SUFFIX}`, aOwner.id);
    ground.whB = await team("TEAM_TYPE_WAREHOUSE", ground.whBName, `NPB${SUFFIX}`, bOwner.id);
    const adminTeam = await team("TEAM_TYPE_ADMIN", `E2E NPush Admin Team ${SUFFIX}`, `NPM${SUFFIX}`, ROOT_USER_ID);

    // One person in BOTH warehouses: staff of A, then added to B.
    const dual = await person(ground.whA, "dual", "ROLE_WAREHOUSE_STAFF");
    await asRoot("user.v1.UserService/TeamUserUpdate", {
      teamId: ground.whB,
      add: { userId: dual.id, role: "ROLE_WAREHOUSE_STAFF" },
    });

    ground.people = {
      sOwner,
      sAdmin: await person(ground.seller, "sadm", "ROLE_SELLING_ADMIN"),
      sCs: await person(ground.seller, "scs", "ROLE_SELLING_CS"),
      aOwner,
      aAdmin: await person(ground.whA, "aadm", "ROLE_WAREHOUSE_ADMIN"),
      aStaff: await person(ground.whA, "astf", "ROLE_WAREHOUSE_STAFF"),
      dual,
      bOwner,
      monitor: await person(adminTeam, "mon", "ROLE_ADMIN_OWNER"),
      administrator: await person("1", "adms", "ROLE_ADMINISTRATOR"),
      root: { id: ROOT_USER_ID, username: "root", token: await root() },
    };

    ground.rackA = id((await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.whA, code: `np-a-${SUFFIX}` })).rack.id);
    const category = (await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E NPush ${SUFFIX}` })).category.id;
    const product = (
      await asRoot("product.v1.ProductService/ProductCreate", {
        teamId: ground.seller,
        productCodePart: `NP${SUFFIX}`,
        name: "Kaos Push",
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
          name: `E2E npush restock ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `E2E-NPS-${SUFFIX}`,
          openingBalance: 0,
          openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
        })
      ).account.id,
    );
  });

  test("Every role registers its own device and turns its own push off and on: Get answers ON until Set(false), then OFF, then ON again; Unregister answers", async () => {
    const p = ground.people;
    const roles: [string, Person][] = [
      ["selling owner", p.sOwner],
      ["selling admin", p.sAdmin],
      ["selling cs", p.sCs],
      ["warehouse owner", p.aOwner],
      ["warehouse admin", p.aAdmin],
      ["warehouse staff", p.aStaff],
      ["admin team owner", p.monitor],
      ["Administrator", p.administrator],
      ["Root", p.root],
    ];

    for (const [role, who] of roles) {
      await test.step(`${role}: register, the switch off and on, unregister`, async () => {
        const token = tok(`role-${who.username}`);
        await register(who, token);
        // Registering again is idempotent.
        await register(who, token);

        expect(await pushOn(who), `${role}: push is ON until turned off`).toBe(true);
        await setPush(who, false);
        expect(await pushOn(who), `${role}: OFF after Set(false)`).toBe(false);
        await setPush(who, true);
        expect(await pushOn(who), `${role}: ON again after Set(true)`).toBe(true);

        await unregister(who, token);
        // Idempotent: the token is gone, unregistering it again is not refused.
        await unregister(who, token);
      });
    }
  });

  test("No bearer: all four are refused as unauthenticated; an empty token or an unspecified platform is an invalid argument", async () => {
    await refusedAs(null, `${SVC}/NotificationDeviceRegister`, { token: tok("nobearer"), platform: WEB }, 401, "unauthenticated");
    await refusedAs(null, `${SVC}/NotificationDeviceUnregister`, { token: tok("nobearer") }, 401, "unauthenticated");
    await refusedAs(null, `${SVC}/NotificationPushSettingGet`, {}, 401, "unauthenticated");
    await refusedAs(null, `${SVC}/NotificationPushSettingSet`, { pushOn: false }, 401, "unauthenticated");

    const who = ground.people.sCs.token;
    await refusedAs(who, `${SVC}/NotificationDeviceRegister`, { token: "", platform: WEB }, 400, "invalid_argument");
    await refusedAs(who, `${SVC}/NotificationDeviceRegister`, { token: tok("unspecified"), platform: "NOTIFICATION_DEVICE_PLATFORM_UNSPECIFIED" }, 400, "invalid_argument");
    await refusedAs(who, `${SVC}/NotificationDeviceRegister`, { token: tok("noplatform") }, 400, "invalid_argument");
    await refusedAs(who, `${SVC}/NotificationDeviceUnregister`, { token: "" }, 400, "invalid_argument");
  });

  test("S raises a restock to A: every device of every A member with push ON gets ONE push naming A — never the push-off admin, S's own people, B, the monitor, the Administrator or Root", async () => {
    const p = ground.people;

    // The devices, as they stand when the restock is raised.
    await register(p.aOwner, tok("aown"));
    await register(p.aOwner, DEAD); // FCM would answer it dead
    await register(p.aAdmin, tok("aadm"));
    await setPush(p.aAdmin, false); // A's admin turned push off
    await register(p.aStaff, tok("astf"));
    await register(p.aStaff, FAIL); // FCM would fail this one push
    await register(p.dual, tok("dual"));
    await register(p.bOwner, tok("bown"));
    await register(p.sOwner, tok("sown"));
    await register(p.sAdmin, tok("sadm"));
    await register(p.monitor, tok("mon"));
    await register(p.administrator, tok("adms"));
    await register(p.root, tok("root"));
    // A token S's cs registered, then A's staff registered on the same device: it MOVED to A's staff.
    await register(p.sCs, tok("moved"));
    await register(p.aStaff, tok("moved"));
    // S's owner names A's staff's token in Unregister: answered, but the token stays A's staff's.
    await unregister(p.sOwner, tok("astf"));

    const created = await ok(p.sOwner.token, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: ground.seller,
      warehouseId: ground.whA,
      financeAccountId: ground.account,
      items: [{ productId: ground.product, productCode: ground.productCode, name: "Kaos Push", count: 5, total: 50000 }],
    });
    ground.restock = id(created.request.id);
    ground.restockItem = id(created.request.items[0].id);

    const restockCreated = (teamId: string, teamName: string, userId: string): Pushed => ({
      userId,
      platform: WEB,
      teamId,
      teamName,
      kind: "NOTIFICATION_KIND_RESTOCK_CREATED",
      recordId: ground.restock,
      read: false,
      actorTeamName: ground.sellerName,
    });

    for (const [token, who] of [
      [tok("aown"), p.aOwner],
      [tok("astf"), p.aStaff],
      [tok("moved"), p.aStaff],
      [tok("dual"), p.dual],
    ] as const) {
      await pushedTimes(token, 1);
      expect(await pushes(token), `the push on ${token}`).toEqual([restockCreated(ground.whA, ground.whAName, who.id)]);
    }

    // Every push of one notification goes out in one send, so the ones that should be missing are missing by now.
    for (const token of [tok("aadm"), tok("bown"), tok("sown"), tok("sadm"), tok("mon"), tok("adms"), tok("root"), DEAD, FAIL]) {
      expect(await pushes(token), `no push on ${token}`).toEqual([]);
    }

    // The failed push lost nothing: the notification is in A's staff's feed (and A's owner's), unread.
    for (const who of [p.aStaff, p.aOwner]) {
      const feed = await ok(who.token, `${SVC}/NotificationList`, { teamId: ground.whA, page: { page: 1, limit: 20 } });
      const item = ((feed.items ?? []) as Json[]).find((i) => id(i.recordId) === ground.restock);
      expect(item?.kind, `${who.username}'s feed holds the restock`).toBe("NOTIFICATION_KIND_RESTOCK_CREATED");
      expect(Boolean(item?.read), `${who.username}: unread`).toBe(false);
    }

    // A dead token never held up the others' pushes above. (That the server REMOVES its device row is the server's own
    // Go test's: no RPC lists a person's devices.)
  });

  test("A's staff accepts it: S's members get RESTOCK_ACCEPTED naming S — A's devices get nothing new", async () => {
    const p = ground.people;
    await ok(p.aStaff.token, "inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: ground.whA,
      requestId: ground.restock,
      lines: [{ itemId: ground.restockItem, receivedCount: 5, placements: [{ placementId: ground.rackA, quantity: 5 }] }],
    });

    for (const [token, who] of [
      [tok("sown"), p.sOwner],
      [tok("sadm"), p.sAdmin],
    ] as const) {
      await pushedTimes(token, 1);
      expect(await pushes(token), `the push on ${token}`).toEqual([
        {
          userId: who.id,
          platform: WEB,
          teamId: ground.seller,
          teamName: ground.sellerName,
          kind: "NOTIFICATION_KIND_RESTOCK_ACCEPTED",
          recordId: ground.restock,
          read: false,
          actorTeamName: ground.whAName,
        },
      ]);
    }

    // The acting warehouse hears nothing of its own act.
    for (const token of [tok("aown"), tok("astf"), tok("dual")]) {
      expect((await pushes(token)).length, `still one push on ${token}`).toBe(1);
    }
  });

  test("S's transfer from A to B: the person in both warehouses gets one push naming A and one naming B; B's owner one naming B; the push-off admin turned back on gets it", async () => {
    const p = ground.people;
    await setPush(p.aAdmin, true); // the switch is read at send time: back on, A's admin gets the next one

    const created = await ok(p.sOwner.token, "inventory.v1.WarehouseTransferService/WarehouseTransferCreate", {
      teamId: ground.seller,
      fromWarehouseId: ground.whA,
      toWarehouseId: ground.whB,
      lines: [{ productId: ground.product, count: "2" }],
    });
    ground.transfer = id(created.transfer.id);

    await pushedTimes(tok("dual"), 3);
    const dualTransfers = (await pushes(tok("dual")))
      .filter((push) => push.kind === "NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED")
      .map((push) => ({ teamId: push.teamId, teamName: push.teamName, recordId: push.recordId, userId: push.userId }))
      .sort((x, y) => Number(x.teamId) - Number(y.teamId));
    expect(dualTransfers, "the person in A and B: one push per team, each naming its team").toEqual(
      [
        { teamId: ground.whA, teamName: ground.whAName, recordId: ground.transfer, userId: p.dual.id },
        { teamId: ground.whB, teamName: ground.whBName, recordId: ground.transfer, userId: p.dual.id },
      ].sort((x, y) => Number(x.teamId) - Number(y.teamId)),
    );

    await pushedTimes(tok("bown"), 1);
    expect((await pushes(tok("bown")))[0], "B's owner's push").toMatchObject({
      teamId: ground.whB,
      teamName: ground.whBName,
      kind: "NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED",
      recordId: ground.transfer,
    });

    await pushedTimes(tok("aadm"), 1);
    expect((await pushes(tok("aadm")))[0], "A's admin, push on again").toMatchObject({
      userId: p.aAdmin.id,
      teamId: ground.whA,
      kind: "NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED",
    });

    // S, the acting team, got nothing for its transfer.
    expect((await pushes(tok("sown"))).map((push) => push.kind), "S's owner").toEqual(["NOTIFICATION_KIND_RESTOCK_ACCEPTED"]);
  });

  test("Unregister ends a device's pushes: A's owner unregisters, the next notification reaches A's staff but not that device", async () => {
    const p = ground.people;
    await unregister(p.aOwner, tok("aown"));
    const before = (await pushes(tok("aown"))).length; // the restock and the transfer

    await ok(p.sOwner.token, "inventory.v1.WarehouseTransferService/WarehouseTransferCreate", {
      teamId: ground.seller,
      fromWarehouseId: ground.whA,
      toWarehouseId: ground.whB,
      lines: [{ productId: ground.product, count: "1" }],
    });

    // A's staff's device had the restock and the first transfer; the second transfer is its third.
    await pushedTimes(tok("astf"), 3);
    expect((await pushes(tok("aown"))).length, "the unregistered device got nothing new").toBe(before);
  });
});
