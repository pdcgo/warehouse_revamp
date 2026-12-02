import { expect, test } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, call, login } from "../shared/metric_ground";

// A resi's tracking through Biteship — shipment_service, docs/business/shipment/context_decision.md
// #an-orders-tracking-is-read-through-biteship (backlog #228: the read only; its screens are #229).
//
// API level, against the real server and Postgres: ShipmentTrackingGet as a signed-in person of an ordinary selling
// team (any signed-in user may read — a lookup costs money, so unlike the channel reads it needs a login). The e2e
// backend holds NO Biteship key, so a trackable courier answers NOT_CONFIGURED and nothing calls Biteship; a courier
// Biteship cannot track (its code '') answers NOT_TRACKABLE before the key is asked. The seeded couriers are only READ
// here (other specs read them in parallel); the one channel this file writes is its own, SUFFIXed.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-bktrk-pass-1";
const SELLER = `e2ebktrk${SUFFIX}`;
const RESI = `E2ETRK${SUFFIX}01`;

const CHANNELS = "shipment.v1.ShipmentChannelService";
const TRACK = "shipment.v1.ShipmentTrackingService/ShipmentTrackingGet";

type Channel = { id: string; code: string; isDeleted?: boolean; biteshipCourierCode?: string };
type Tracking = { state?: string; status?: string; history?: unknown[]; link?: string; readAt?: string };

const ground = { token: "", channels: new Map<string, Channel>() };

/** The read as `token` (null = no Authorization header at all). */
const track = (token: string | null, shipmentChannelId: string, resi: string) =>
  call<Tracking>(token, TRACK, { shipmentChannelId, resi });

/** A Connect refusal: the HTTP status and the error code in the body (metric_ground's `call` throws both). */
const refused = (p: Promise<unknown>, status: number, code: string) =>
  expect(p).rejects.toThrow(new RegExp(`: ${status} .*"code":"${code}"`));

/** A state with nothing read: every field but the state is empty (the proto's ShipmentTrackingGetResponse). */
function onlyState(got: Tracking, state: string) {
  expect(got.state).toBe(`SHIPMENT_TRACKING_STATE_${state}`);
  expect(got.status ?? "", "no status").toBe("");
  expect(got.history ?? [], "no history").toHaveLength(0);
  expect(got.link ?? "", "no link").toBe("");
  expect(got.readAt, "no read time").toBeUndefined();
}

const seeded = (code: string) => {
  const c = ground.channels.get(code);
  expect(c, `the seeded ${code} courier`).toBeTruthy();

  return c!;
};

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const team = String(
    (
      await asRoot("team.v1.TeamService/TeamCreate", {
        name: `E2E Tracking Seller ${SUFFIX}`,
        teamCode: `BKT${SUFFIX}`,
        type: "TEAM_TYPE_SELLING",
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: team,
    username: SELLER,
    password: PASSWORD,
    name: `Tracking Seller ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });
  ground.token = await login(SELLER, PASSWORD);

  // The catalogue as anyone reads it (public), the seeded couriers by their code.
  const list = await call(null, `${CHANNELS}/ShipmentChannelList`, {
    dataRequest: ["SHIPMENT_CHANNEL_LIST_DATA_TYPE_CHANNEL"],
    page: { page: 1, limit: 200 },
  });
  const map = (list.items as { channel?: { mapData: Record<string, Channel> } }[]).find((i) => i.channel)?.channel?.mapData;
  for (const [id, c] of Object.entries(map ?? {})) ground.channels.set(c.code, { ...c, id });
});

// The decision's *which courier* row, as shipment 00004 seeds it: the eight under their own code, GoSend as gojek,
// GrabExpress as grab; spx and lex are not on Biteship's list and stay ''.
test("each seeded courier carries the code Biteship knows it by", async () => {
  const want: Record<string, string> = {
    jne: "jne", jnt: "jnt", sicepat: "sicepat", anteraja: "anteraja", idexpress: "idexpress", pos: "pos",
    jntcargo: "jntcargo", gosend: "gojek", grabexpress: "grab", spx: "", lex: "",
  };
  for (const [code, biteship] of Object.entries(want)) {
    expect.soft(seeded(code).biteshipCourierCode ?? "", `${code} → '${biteship}'`).toBe(biteship);
  }
});

test("a trackable courier answers not configured — the e2e server holds no Biteship key", async () => {
  onlyState(await track(ground.token, seeded("jne").id, RESI), "NOT_CONFIGURED");
});

test("a courier Biteship cannot track answers not trackable", async () => {
  onlyState(await track(ground.token, seeded("spx").id, RESI), "NOT_TRACKABLE");
});

test("a channel that never existed is not found", async () => {
  await refused(track(ground.token, "999999999", RESI), 404, "not_found");
});

test("no login, no read: the same request with no token is unauthenticated", async () => {
  await refused(track(null, seeded("jne").id, RESI), 401, "unauthenticated");
  await refused(track(null, seeded("spx").id, RESI), 401, "unauthenticated");
});

// The proto: the resi is trimmed by the handler, 1 to 100 characters after trimming, else INVALID_ARGUMENT.
test("the resi is 1 to 100 characters after trimming", async () => {
  const jne = seeded("jne").id;

  await refused(track(ground.token, jne, "   "), 400, "invalid_argument");
  await refused(track(ground.token, jne, RESI.padEnd(101, "9")), 400, "invalid_argument");
  onlyState(await track(ground.token, jne, RESI.padEnd(100, "9")), "NOT_CONFIGURED");
  onlyState(await track(ground.token, jne, `  ${RESI}  `), "NOT_CONFIGURED");
});

// "Any channel, a deleted one included (its old orders still read their tracking)": root's own courier, given its
// Biteship code at CREATE, then deleted — the read still finds it and still asks for the key.
test("a deleted courier still reads its tracking", async () => {
  const made = await asRoot<{ channel: Channel }>(`${CHANNELS}/ShipmentChannelCreate`, {
    code: `e2e_bkd_${SUFFIX}`,
    name: `E2E Tracked Gone ${SUFFIX}`,
    biteshipCourierCode: "jne",
  });
  expect(made.channel.biteshipCourierCode, "kept at create").toBe("jne");
  await asRoot(`${CHANNELS}/ShipmentChannelDelete`, { channelId: made.channel.id });

  const byIds = await call(null, `${CHANNELS}/ShipmentChannelByIds`, { filter: { ids: [made.channel.id] } });
  const gone = (byIds.items[made.channel.id].items as { channel?: { mapData: Record<string, Channel> } }[])
    .find((i) => i.channel)?.channel?.mapData[made.channel.id];
  expect(gone?.isDeleted, "deleted").toBe(true);
  expect(gone?.biteshipCourierCode, "a deleted channel keeps its code").toBe("jne");

  onlyState(await track(ground.token, made.channel.id, RESI), "NOT_CONFIGURED");
});
