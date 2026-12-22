import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";
import { asRoot, call } from "../shared/metric_ground";

// The courier catalogue — shipment_service, docs/business/shipment/context_decision.md.
//
// Root curates it at /shipping. One serial journey through the decisions, against the real server and
// Postgres: create, edit (code locked), delete (soft), re-create refused, restore — and the old code-based
// picker reading the same catalogue (the-old-catalogue-bridges-by-code).

const SUFFIX = Date.now().toString().slice(-6);
const CODE = `e2e_${SUFFIX}`;
const NAME = `E2E Courier ${SUFFIX}`;

async function login(page: Page) {
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
}

async function gotoChannels(page: Page) {
  await page.goto("/shipping");
  await expect(page.getByTestId("shipment-channels-table")).toBeVisible();
}

const row = (page: Page, code: string) => page.getByTestId(`shipment-channel-row-${code}`);
const menu = (page: Page, code: string) => page.getByTestId(`shipment-channel-row-menu-${code}`);

// A courier's acts sit in its row's ⋯ (#208, docs/technical/frontend/context_decision.md
// #a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click): no ✎ 🗑 icons in the row any more — the ⋯
// first, then the item (Edit / Delete on a live courier, Restore on a deleted one; the item ids kept).
async function rowAction(page: Page, code: string, item: "edit" | "delete" | "restore") {
  await page.getByTestId(`shipment-channel-actions-${code}`).click();
  await expect(menu(page, code)).toBeVisible();
  await page.getByTestId(`${item}-${code}`).click();
}

test.describe.configure({ mode: "serial" });

// the-channel-list-needs-no-login + by-ids-is-public-too + only-root-manages-channels, at the real
// interceptor: reads answer with NO token, a write without one is refused.
test("reads need no login, writes do", async ({ request }) => {
  const API = `${API_URL}/warehouse.shipment.v1.ShipmentChannelService`;
  const json = { "Content-Type": "application/json" };

  const list = await request.post(`${API}/ShipmentChannelList`, {
    headers: json,
    data: { page: { page: 1, limit: 50 } },
  });
  expect(list.status()).toBe(200);
  expect(((await list.json()) as { ids: string[] }).ids.length).toBeGreaterThanOrEqual(3);

  const byIds = await request.post(`${API}/ShipmentChannelByIds`, {
    headers: json,
    data: { filter: { ids: ["1"] } },
  });
  expect(byIds.status()).toBe(200);

  const create = await request.post(`${API}/ShipmentChannelCreate`, {
    headers: json,
    data: { code: `anon_${SUFFIX}`, name: "nobody" },
  });
  expect(create.status()).toBe(401);
});

// the-three-channels-are-seeded (00001) and the-channels-are-what-orders-ship-by (00002).
test("the seed is there: the eleven couriers", async ({ page }) => {
  await login(page);
  await gotoChannels(page);

  for (const code of [
    "jne", "jnt", "sicepat",
    "spx", "grabexpress", "jntcargo", "idexpress", "lex", "anteraja", "gosend", "pos",
  ]) {
    await expect(row(page, code)).toBeVisible();
  }
});

test("create, then edit — the code cannot change", async ({ page }) => {
  await login(page);
  await gotoChannels(page);

  await page.getByTestId("open-create-shipment-channel").click();
  await page.getByTestId("shipment-channel-code").fill(CODE);
  await page.getByTestId("shipment-channel-name").fill(NAME);
  await page.getByTestId("shipment-channel-save").click();

  await expect(row(page, CODE)).toContainText(NAME);

  // The row keeps no button; a right-click opens nothing of ours; the ⋯ holds Edit, then — after a rule — Delete, last.
  await expect(row(page, CODE).getByRole("button")).toHaveCount(1);
  await row(page, CODE).click({ button: "right" });
  await expect(menu(page, CODE)).toHaveCount(0);
  await page.getByTestId(`shipment-channel-actions-${CODE}`).click();
  await expect(menu(page, CODE).getByRole("menuitem")).toHaveText(["Edit", "Delete"]);
  await expect(page.getByTestId(`shipment-channel-row-menu-${CODE}-rule`)).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(menu(page, CODE)).toHaveCount(0);

  await rowAction(page, CODE, "edit");
  await expect(page.getByTestId("shipment-channel-code")).toHaveAttribute("readonly");
  await page.getByTestId("shipment-channel-name").fill(`${NAME} Express`);
  await page.getByTestId("shipment-channel-save").click();

  await expect(row(page, CODE)).toContainText(`${NAME} Express`);
});

test("delete is soft, re-create is refused, restore brings it back", async ({ page }) => {
  await login(page);
  await gotoChannels(page);

  await rowAction(page, CODE, "delete");
  await page.getByTestId("confirm-action").click();
  await expect(row(page, CODE)).toHaveCount(0);

  // Re-creating the deleted code points at restore. Since #531 (each-service-declares-its-refusals-as-one-error-oneof)
  // the refusal is TYPED: on the wire the code and the server's English are as before, plus ONE ShipmentServiceError
  // detail whose case is `codeOfDeletedChannel` naming the code; the form says the case's own sentence
  // (serviceError.shipment.codeOfDeletedChannel), never the server's "… restore it instead".
  await page.getByTestId("open-create-shipment-channel").click();
  await page.getByTestId("shipment-channel-code").fill(CODE);
  await page.getByTestId("shipment-channel-name").fill("again");
  const [refused] = await Promise.all([
    page.waitForResponse((res) => res.url().endsWith("/warehouse.shipment.v1.ShipmentChannelService/ShipmentChannelCreate")),
    page.getByTestId("shipment-channel-save").click(),
  ]);
  const body = (await refused.json()) as { code?: string; message?: string; details?: { type?: string; debug?: unknown }[] };
  expect(refused.status(), JSON.stringify(body)).toBe(409);
  expect(body.code).toBe("already_exists");
  expect(body.message).toBe(`code "${CODE}" belongs to a deleted channel — restore it instead`);
  const details = (body.details ?? []).filter((d) => d.type === "warehouse.shipment.v1.ShipmentServiceError");
  expect(details, `one ShipmentServiceError detail — ${JSON.stringify(body)}`).toHaveLength(1);
  expect(details[0]!.debug, "its case is codeOfDeletedChannel, naming the code").toEqual({ codeOfDeletedChannel: { code: CODE } });
  const error = page.getByTestId("shipment-channel-form-error");
  await expect(error).toHaveText(`Code ${CODE} belongs to a deleted channel — restore that channel instead.`);
  await expect(error).not.toContainText("restore it instead");
  await page.keyboard.press("Escape");

  await page.getByTestId("shipment-channel-show-deleted").click();
  await expect(page.getByTestId(`shipment-channel-status-${CODE}`)).toHaveText("Deleted");

  await rowAction(page, CODE, "restore");
  await expect(page.getByTestId(`shipment-channel-status-${CODE}`)).toHaveText("Live");
});

// an-orders-tracking-is-read-through-biteship (#228 — API only: the field's screen comes with #229, frontend/src draws no
// Biteship field yet). Root keeps a courier's Biteship code on update: absent leaves it, "" clears it, a bad shape is
// refused (lower-case letters, digits and _, up to 50); List and ByIds show it, and the tracking read follows it. Its
// OWN channel — the seeded couriers are read by other specs in parallel.
test("root keeps the Biteship code: set, left as it is, refused, cleared", async () => {
  const SVC = "shipment.v1.ShipmentChannelService";
  const BCODE = `e2e_bsc_${SUFFIX}`;
  const BNAME = `E2E Biteship Courier ${SUFFIX}`;
  const RESI = `E2EBSC${SUFFIX}01`;
  type Channel = { id: string; code: string; biteshipCourierCode?: string };
  type Slice = { channel?: { mapData: Record<string, Channel> } };

  const made = await asRoot<{ channel: Channel }>(`${SVC}/ShipmentChannelCreate`, { code: BCODE, name: BNAME });
  const id = made.channel.id;
  expect(made.channel.biteshipCourierCode ?? "", "created without one: Biteship cannot track it").toBe("");

  const update = (extra: Record<string, unknown>) =>
    asRoot<{ channel: Channel }>(`${SVC}/ShipmentChannelUpdate`, { channelId: id, name: BNAME, ...extra });

  // What the two reads show for this channel — [List, ByIds] — read with no token, as anyone reads them.
  const shown = async () => {
    const list = await call(null, `${SVC}/ShipmentChannelList`, {
      filter: { q: BCODE },
      dataRequest: ["SHIPMENT_CHANNEL_LIST_DATA_TYPE_CHANNEL"],
      page: { page: 1, limit: 10 },
    });
    const listed = (list.items as Slice[]).find((i) => i.channel)?.channel?.mapData[id];
    const byIds = await call(null, `${SVC}/ShipmentChannelByIds`, { filter: { ids: [id] } });
    const resolved = (byIds.items[id].items as Slice[]).find((i) => i.channel)?.channel?.mapData[id];
    expect(listed?.code, "List finds it").toBe(BCODE);
    expect(resolved?.code, "ByIds finds it").toBe(BCODE);

    return [listed?.biteshipCourierCode ?? "", resolved?.biteshipCourierCode ?? ""];
  };
  const tracking = async () =>
    (await asRoot<{ state: string }>("shipment.v1.ShipmentTrackingService/ShipmentTrackingGet", {
      shipmentChannelId: id,
      resi: RESI,
    })).state;

  expect(await shown(), "nothing yet").toEqual(["", ""]);
  expect(await tracking(), "no code: not trackable").toBe("SHIPMENT_TRACKING_STATE_NOT_TRACKABLE");

  // Set.
  expect((await update({ biteshipCourierCode: "jne" })).channel.biteshipCourierCode).toBe("jne");
  expect(await shown(), "set").toEqual(["jne", "jne"]);
  expect(await tracking(), "a code, no key in the e2e: not configured").toBe("SHIPMENT_TRACKING_STATE_NOT_CONFIGURED");

  // Absent leaves it — a write that does not send the field (a screen that does not draw it) cannot clear it.
  expect((await update({ name: `${BNAME} Express`, desc: "renamed" })).channel.biteshipCourierCode).toBe("jne");
  expect(await shown(), "left as it is").toEqual(["jne", "jne"]);

  // A bad shape is refused and changes nothing. The handler's own check is TYPED since #531 — ONE ShipmentServiceError
  // detail whose case is `biteshipCodeMalformed`; 51 characters never reach it (the field's protovalidate max_len).
  for (const bad of ["JNE X!", "jne-reg"]) {
    await expect(update({ biteshipCourierCode: bad }), `'${bad}'`).rejects.toThrow(
      /: 400 .*"code":"invalid_argument".*"type":"warehouse\.shipment\.v1\.ShipmentServiceError".*"debug":\s*\{\s*"biteshipCodeMalformed":\s*\{\s*\}\s*\}/,
    );
  }
  await expect(update({ biteshipCourierCode: "a".repeat(51) }), "51 characters").rejects.toThrow(/: 400 .*"code":"invalid_argument"/);
  expect(await shown(), "untouched by the refusals").toEqual(["jne", "jne"]);

  // "" clears it.
  expect((await update({ biteshipCourierCode: "" })).channel.biteshipCourierCode ?? "").toBe("");
  expect(await shown(), "cleared").toEqual(["", ""]);
  expect(await tracking(), "cleared: not trackable again").toBe("SHIPMENT_TRACKING_STATE_NOT_TRACKABLE");
});
