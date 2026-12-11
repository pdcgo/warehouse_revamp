import { expect, test } from "@playwright/test";
import type { Page, Request } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { API_URL } from "../env";
import { signIn } from "../session";
import { SUFFIX, api } from "../shared/restock_helpers";

// THE BROWSER RECORDS ITS OWN SPANS AND SENDS THEM TO /v1/traces (#357, the-browser-records-and-exports-its-own-spans,
// docs/technical/architecture/context_decision.md — every 🔄 point; #356 built the server's door):
//
//   - ONE TRACE PER PAGE VISIT: the visit is the root span, named by the route pattern (`page.route`, one
//     `page.param.<name>` per id in the path); every call the page makes is its child, and the call's `traceparent`
//     names the call's span as the server's parent. A query-only change stays in the visit; a new PATH ends it and
//     opens the next; the tab hidden or closed ends it and sends it then;
//   - a TIMER's call (the bell's 60-second refresh) is the root of its own short trace, tagged with the page;
//   - a click is a moment (`click`) on the visit, named by the nearest `data-testid` — none = not recorded; a window
//     error or an unhandled rejection is an `exception` moment with its message and stack;
//   - what is sent: OTLP JSON to POST /v1/traces with `Authorization: Bearer <the person's token>`; the browser, the
//     device kind and the build on the resource; never the query, a body or screen text, never who the person is (the
//     server stamps that from the token);
//   - SIGNED OUT (/login): nothing is sent — spans are held until the first token, then sent with it; still held when
//     the tab closes signed out = dropped.
//
// The 15-minute cap, a timer call's every other cause and the extension's pages are proven at the cheaper level (the
// slice's unit tests on fake timers — src/telemetry/*.test.ts, api/timerCall.test.ts). The e2e server has no trace
// store configured: /v1/traces answers and drops, so what is checked is what the BROWSER sends. No acceptance rows exist
// for tracing — these are the decision's points as the hand-off note (#357) names them.

const USERNAME = `e2evisit${SUFFIX}`;
const PASSWORD = "e2epassword1";
const NAME = "Visit Person";

const TRACEPARENT = /^00-([0-9a-f]{32})-([0-9a-f]{16})-01$/;
const STATUS_ERROR = 2; // OTLP's STATUS_CODE_ERROR

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  // team 0: an account of no team (so no bell polls its pages), Root's to make — signing in and its own profile are all
  // these tests touch.
  await api(page, "user.v1.UserService/CreateUser", { teamId: 0, username: USERNAME, password: PASSWORD, name: NAME });
  await page.close();
});

// ── What the browser sends ───────────────────────────────────────────────────────────────────────────────────────────

interface OtlpValue {
  stringValue?: string;
  boolValue?: boolean;
  intValue?: string | number;
  arrayValue?: { values?: OtlpValue[] };
}
interface OtlpKeyValue {
  key: string;
  value: OtlpValue;
}
interface OtlpEvent {
  name: string;
  attributes?: OtlpKeyValue[];
}
interface OtlpSpan {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  attributes?: OtlpKeyValue[];
  events?: OtlpEvent[];
  status?: { code?: number; message?: string };
}
interface OtlpBody {
  resourceSpans?: { resource?: { attributes?: OtlpKeyValue[] }; scopeSpans?: { spans?: OtlpSpan[] }[] }[];
}

// One POST /v1/traces as it left the page.
interface Sent {
  request: Request;
  authorization: string;
  contentType: string;
  text: string;
  body: OtlpBody;
}

function parse(text: string): OtlpBody {
  try {
    return JSON.parse(text) as OtlpBody;
  } catch {
    return {};
  }
}

// Every POST /v1/traces the page sends, from now on.
function watchExports(page: Page): Sent[] {
  const sent: Sent[] = [];
  page.on("request", (r) => {
    if (r.method() !== "POST" || !r.url().endsWith("/v1/traces")) return;
    const headers = r.headers();
    const text = r.postDataBuffer()?.toString("utf8") ?? "";
    sent.push({ request: r, authorization: headers["authorization"] ?? "", contentType: headers["content-type"] ?? "", text, body: parse(text) });
  });
  return sent;
}

// Every call the app's own transport makes (the spec's `api()` helper posts with a plain fetch, untraced) — from the
// moment the page shows `from` (the main frame's commit; none = now). A call the page being LEFT still made belongs to
// that page's visit: under load a late one lands after the next `goto` has started (seen: the home page's bell read).
function watchCalls(page: Page, from?: string): Request[] {
  const calls: Request[] = [];
  let on = from === undefined;
  page.on("framenavigated", (f) => {
    if (f === page.mainFrame() && new URL(f.url()).pathname === from) on = true;
  });
  page.on("request", (r) => {
    if (on && r.method() === "POST" && r.url().startsWith(`${API_URL}/warehouse.`)) calls.push(r);
  });
  return calls;
}

// A call's trace id and its own span id (the traceparent's parent id — the server's spans hang under it).
function traceOf(call: Request): { traceId: string; spanId: string } {
  const traceparent = call.headers()["traceparent"] ?? "";
  const m = TRACEPARENT.exec(traceparent);
  expect(m, `${call.url()} carries a sampled W3C traceparent`).not.toBeNull();
  return { traceId: m![1], spanId: m![2] };
}

// The span name a call's span carries: `<service>/<method>`, as its URL names them.
const rpcName = (call: Request) => call.url().slice(`${API_URL}/`.length);

const spansOf = (sent: Sent[]): OtlpSpan[] =>
  sent.flatMap((s) => (s.body.resourceSpans ?? []).flatMap((r) => (r.scopeSpans ?? []).flatMap((x) => x.spans ?? [])));

const resourcesOf = (sent: Sent[]): OtlpKeyValue[][] =>
  sent.flatMap((s) => (s.body.resourceSpans ?? []).map((r) => r.resource?.attributes ?? []));

const valueOf = (kvs: OtlpKeyValue[] | undefined, key: string) => kvs?.find((kv) => kv.key === key)?.value;
const textOf = (kvs: OtlpKeyValue[] | undefined, key: string) => valueOf(kvs, key)?.stringValue;

const isRoot = (s: OtlpSpan) => (s.parentSpanId ?? "") === "";

// The VISIT of a trace: its root span (a visit or a timer's call is a root — a visit carries no rpc.method).
const visitOf = (sent: Sent[], traceId: string) =>
  spansOf(sent).find((s) => s.traceId === traceId && isRoot(s) && textOf(s.attributes, "rpc.method") === undefined);

const spanById = (sent: Sent[], spanId: string) => spansOf(sent).find((s) => s.spanId === spanId);

const clicksOf = (visit: OtlpSpan) =>
  (visit.events ?? []).filter((e) => e.name === "click").map((e) => textOf(e.attributes, "click.test_id"));

// Every key a span or a resource carries — none names who the person is (the server stamps that from the token).
const noIdentity = (sent: Sent[]) => {
  const keys = [
    ...resourcesOf(sent).flat(),
    ...spansOf(sent).flatMap((s) => [...(s.attributes ?? []), ...(s.events ?? []).flatMap((e) => e.attributes ?? [])]),
  ].map((kv) => kv.key);
  expect(keys.filter((k) => k.startsWith("identity.") || k.startsWith("enduser.")), "who the person is: never sent by the browser").toEqual([]);
};

// Every send goes with a token OF THIS PERSON, as JSON. Not one fixed token: every page load renews the person's token
// (CheckAccess), and a span goes with the token the app held when it ended. The token's payload names who it is — its
// `d` claim is the protobuf Identity, whose field 5 is the username.
function usernameOf(token: string): string | undefined {
  const payload = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")) as { d?: string };
  const b = Buffer.from(payload.d ?? "", "base64");
  let i = 0;
  const varint = () => {
    let v = 0;
    for (let shift = 0; i < b.length; shift += 7) {
      const byte = b[i++];
      v += (byte & 0x7f) * 2 ** shift;
      if (byte < 0x80) break;
    }
    return v;
  };
  while (i < b.length) {
    const tag = varint();
    const wire = tag & 7;
    if (wire === 0) varint();
    else if (wire === 1) i += 8;
    else if (wire === 5) i += 4;
    else if (wire === 2) {
      const len = varint();
      if (tag >>> 3 === 5) return b.subarray(i, i + len).toString("utf8");
      i += len;
    } else return undefined;
  }
  return undefined;
}

function sentWith(sent: Sent[], username: string) {
  expect(sent.length, "something was sent").toBeGreaterThan(0);
  for (const s of sent) {
    expect(s.authorization.startsWith("Bearer "), "sent with a token").toBe(true);
    expect(usernameOf(s.authorization.slice("Bearer ".length)), "the token is the person's own").toBe(username);
    expect(s.contentType, "OTLP/HTTP JSON").toContain("application/json");
  }
}

// …and the server's door (#356) took each one: across origins (the CORS pre-check let it through) and with the token
// it checks. Only for sends made while the page lives — a send made as the page unloads gets no answer read back.
async function tookAll(sent: Sent[]) {
  for (const s of sent) {
    expect((await s.request.response())?.status(), "POST /v1/traces was answered 200").toBe(200);
  }
}

// Waits until the calls `list` holds stop growing and every one is answered — a page's reads are done (an SPA path
// change never fires another load state, so `networkidle` cannot say it).
async function settled(list: () => Request[]) {
  let last = -1;
  await expect
    .poll(
      async () => {
        const now = list();
        await Promise.all(now.map((c) => c.response()));
        const stable = now.length === last;
        last = now.length;
        return stable;
      },
      { intervals: [700, 1_000, 1_500], timeout: 30_000, message: "the page's calls settled" },
    )
    .toBe(true);
}

// The OpenTelemetry SDK is imported after the page's load, at an idle moment (src/telemetry/start.ts): wait for its
// module (dev: /src/telemetry/sdk.ts; a build: assets/sdk-<hash>.js) AND an OpenTelemetry package it imports (dev:
// .vite deps @opentelemetry_*.js; a build: assets/telemetry-<hash>.js) — only sdk.ts and exporter.ts import them.
function sdkLoaded(page: Page) {
  return Promise.all([
    page.waitForResponse((r) => /\/telemetry\/sdk\.ts|\/assets\/sdk-[^/]*\.js/.test(r.url()), { timeout: 30_000 }),
    page.waitForResponse((r) => /opentelemetry|\/assets\/telemetry-[^/]*\.js/.test(r.url()), { timeout: 30_000 }),
  ]);
}

// The tab hidden or shown again. Headless Chromium never hides a page, so the document says it is hidden and fires
// the event a real tab switch fires (the recorder listens to `visibilitychange`).
async function setHidden(page: Page, hidden: boolean) {
  await page.evaluate((h) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

// A point of the page with no test id anywhere above it, and nothing clickable — a click there names nothing.
async function blankPoint(page: Page): Promise<{ x: number; y: number }> {
  const point = await page.evaluate(() => {
    for (let y = window.innerHeight - 8; y > 8; y -= 16) {
      for (let x = window.innerWidth - 8; x > 8; x -= 16) {
        const el = document.elementFromPoint(x, y);
        if (el !== null && el.closest("[data-testid]") === null && el.closest("a,button,input,textarea,select,label") === null) {
          return { x, y };
        }
      }
    }
    return null;
  });
  expect(point, "somewhere on the page with no test id under it").not.toBeNull();
  return point!;
}

// ── The tests ────────────────────────────────────────────────────────────────────────────────────────────────────────

test.describe("trace: the browser records each page visit and sends it to /v1/traces", () => {
  test("a visit is ONE trace: its calls are its children, a query change stays in it, a new path ends it and opens the next (with the path's id), all sent with the person's token", async ({
    page,
  }) => {
    await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
    await page.waitForLoadState("networkidle");

    // The bell's refresh is a timer's call — its own trace (the last test): left out of the visit's calls here.
    const appCalls = watchCalls(page, "/teams");
    const calls = () => appCalls.filter((c) => !c.url().includes("/warehouse.notification.v1.NotificationService/"));

    await page.goto("/teams");
    // Watched from the /teams page on (the home page's own leave is sent as the page unloads, its answer never read).
    const sent = watchExports(page);
    await expect(page.getByTestId("teams-table")).toBeVisible();

    // A query-only change — the Selling tab writes ?type=selling and lists again: the same visit.
    const sellingList = page.waitForRequest((r) => r.url().endsWith("/warehouse.team.v1.TeamService/TeamList"));
    await page.getByTestId("teams-tab-selling").click();
    await expect(page).toHaveURL(/[?&]type=selling/);
    await sellingList;
    await page.getByTestId("teams-tab-all").click();
    const open = page.locator('[data-testid^="open-team-"]').first();
    await expect(open).toBeVisible();
    await settled(calls);
    const openTestId = (await open.getAttribute("data-testid"))!;
    const onTeams = calls();

    expect(onTeams.length, "the /teams visit asked the server several times").toBeGreaterThanOrEqual(3);
    const teams = traceOf(onTeams[0]).traceId;
    for (const call of onTeams) {
      expect(traceOf(call).traceId, `${rpcName(call)} — before and after the query change — is in the /teams visit`).toBe(teams);
    }

    // A new PATH: the team's own page — the /teams visit ends (and goes out with the next send), the next one opens.
    await open.click();
    await expect(page).toHaveURL(/\/teams\/\d+$/);
    const teamId = new URL(page.url()).pathname.split("/").pop()!;
    await expect(page.getByTestId("team-detail-back")).toBeVisible();
    await expect.poll(() => calls().length, { message: "the team's page asks the server" }).toBeGreaterThan(onTeams.length);
    await settled(calls);
    const onDetail = calls().slice(onTeams.length);
    expect(onDetail.length, "the team's page asked the server").toBeGreaterThanOrEqual(1);
    const detail = traceOf(onDetail[0]).traceId;
    expect(detail, "a new path is a new visit — a new trace").not.toBe(teams);
    for (const call of onDetail) expect(traceOf(call).traceId, `${rpcName(call)} is in the team page's visit`).toBe(detail);

    // The /teams visit is sent once the path changed — while the team page's visit is still open (not sent).
    await expect.poll(() => visitOf(sent, teams) !== undefined, { timeout: 20_000, message: "the /teams visit was sent" }).toBe(true);
    expect(visitOf(sent, detail), "the open visit is not sent yet").toBeUndefined();

    // Hidden: the team page's visit ends and is sent then.
    await setHidden(page, true);
    await expect.poll(() => visitOf(sent, detail) !== undefined, { timeout: 10_000, message: "the hidden tab's visit was sent" }).toBe(true);
    await expect
      .poll(() => [...onTeams, ...onDetail].filter((c) => spanById(sent, traceOf(c).spanId) === undefined).map(rpcName), {
        timeout: 15_000,
        message: "every call's own span was sent",
      })
      .toEqual([]);

    const teamsVisit = visitOf(sent, teams)!;
    expect(teamsVisit.name, "the visit is named by its route pattern").toBe("/teams");
    expect(textOf(teamsVisit.attributes, "page.route")).toBe("/teams");
    expect((teamsVisit.attributes ?? []).filter((kv) => kv.key.startsWith("page.param.")), "no id in /teams").toEqual([]);
    const teamsClicks = clicksOf(teamsVisit);
    for (const id of ["teams-tab-selling", "teams-tab-all", openTestId]) {
      expect(teamsClicks, `the click on ${id} is a moment on the visit, named by its test id`).toContain(id);
    }
    for (const event of teamsVisit.events ?? []) {
      if (event.name !== "click") continue;
      expect((event.attributes ?? []).map((kv) => kv.key), "a click carries its test id only — never its text").toEqual(["click.test_id"]);
    }

    const detailVisit = visitOf(sent, detail)!;
    expect(detailVisit.name).toBe("/teams/:teamId");
    expect(textOf(detailVisit.attributes, "page.route")).toBe("/teams/:teamId");
    expect(textOf(detailVisit.attributes, "page.param.teamId"), "the path's id as its own tag").toBe(teamId);

    for (const [list, visit, route] of [
      [onTeams, teamsVisit, "/teams"],
      [onDetail, detailVisit, "/teams/:teamId"],
    ] as const) {
      for (const call of list) {
        const span = spanById(sent, traceOf(call).spanId)!;
        expect(span.traceId, `${rpcName(call)}'s span is in its visit's trace`).toBe(visit.traceId);
        expect(span.parentSpanId, `${rpcName(call)}'s span is the visit's child`).toBe(visit.spanId);
        expect(span.name, "a call's span is named <service>/<method>").toBe(rpcName(call));
        expect(textOf(span.attributes, "page.route"), "tagged with its page").toBe(route);
        expect(textOf(span.attributes, "rpc.method")).toBe(rpcName(call).split("/").pop());
      }
    }

    // What was sent: the person's token, the browser and the build — never the query, never who the person is.
    sentWith(sent, ROOT_USERNAME);
    await tookAll(sent);
    const resource = resourcesOf(sent)[0];
    expect(textOf(resource, "service.name")).toBe("app_web");
    expect(textOf(resource, "service.version"), "the build version").toBeTruthy();
    expect(valueOf(resource, "browser.mobile")?.boolValue, "the device kind — a desktop here").toBe(false);
    expect(textOf(resource, "user_agent.original"), "the browser").toBeTruthy();
    for (const s of sent) expect(s.text, "never the query (?type=selling)").not.toContain("type=selling");
    for (const span of spansOf(sent)) expect(span.name, "no span name carries a query").not.toContain("?");
    noIdentity(sent);
  });

  test("a hidden tab ends the visit and sends it at once; the next call on the page opens a new visit with the same tag; clicks by test id, errors with their stack; leaving the page sends the open visit", async ({
    page,
  }) => {
    await signIn(page, USERNAME, PASSWORD);
    await page.waitForLoadState("networkidle");
    const calls = watchCalls(page, "/profile");
    const sent = watchExports(page);

    const sdk = sdkLoaded(page);
    await page.goto("/profile");
    await expect(page.getByTestId("profile-name")).toHaveValue(NAME);
    await sdk;
    await page.waitForLoadState("networkidle");
    const first = traceOf(calls[0]).traceId;

    // A click on a field — a moment named by its test id; a click where no test id is — nothing.
    await page.getByTestId("profile-name").click();
    const blank = await blankPoint(page);
    await page.mouse.click(blank.x, blank.y);

    // A thrown error and a rejected promise nobody handled — moments on the visit with their message and stack.
    await page.evaluate(() => {
      setTimeout(() => {
        throw new Error("e2e visit: a thrown error");
      }, 0);
      void Promise.reject(new Error("e2e visit: a rejected promise"));
    });
    await page.evaluate(() => new Promise((done) => setTimeout(done, 100)));

    // Hidden: the visit ends and is sent THEN — the SDK is loaded, so no 5-second batch to wait for.
    await setHidden(page, true);
    await expect.poll(() => visitOf(sent, first) !== undefined, { timeout: 4_000, message: "the visit was sent at once" }).toBe(true);
    const visit = visitOf(sent, first)!;
    expect(visit.name).toBe("/profile");
    expect(clicksOf(visit), "one click with a test id; the blank click is not recorded").toEqual(["profile-name"]);
    // Only this test's own two: the browser may raise a harmless one of its own meanwhile (a ResizeObserver loop).
    const errors = (visit.events ?? []).filter(
      (e) => e.name === "exception" && (textOf(e.attributes, "exception.message") ?? "").startsWith("e2e visit:"),
    );
    expect(errors.map((e) => textOf(e.attributes, "exception.message")).sort()).toEqual([
      "e2e visit: a rejected promise",
      "e2e visit: a thrown error",
    ]);
    for (const e of errors) {
      expect(textOf(e.attributes, "exception.type")).toBe("Error");
      expect(textOf(e.attributes, "exception.stacktrace"), "the error's stack").toContain(textOf(e.attributes, "exception.message"));
    }

    // Shown again: the next call — a save the server refuses (a name of spaces; nothing is written) — opens a NEW visit
    // with the same page tag.
    await setHidden(page, false);
    const answered = page.waitForResponse((r) => r.url().endsWith("/warehouse.user.v1.UserService/UpdateProfile"));
    await page.getByTestId("profile-name").fill("   ");
    await page.getByTestId("save-profile").click();
    const res = await answered;
    expect(res.status(), "the server refused it").toBe(400);
    const save = traceOf(res.request());
    expect(save.traceId, "after a hidden tab the next call opens a new visit").not.toBe(first);

    // Leaving the page (the tab closed, or another address): the open visit ends and is sent then.
    await page.goto("about:blank");
    await expect.poll(() => visitOf(sent, save.traceId) !== undefined, { timeout: 10_000, message: "the visit left was sent" }).toBe(true);
    await expect.poll(() => spanById(sent, save.spanId) !== undefined, { timeout: 10_000 }).toBe(true);
    const next = visitOf(sent, save.traceId)!;
    expect(next.name, "the same page tag").toBe("/profile");
    expect(textOf(next.attributes, "page.route")).toBe("/profile");
    expect(clicksOf(next), "the Save click opened it").toEqual(["save-profile"]);

    const saveSpan = spanById(sent, save.spanId)!;
    expect(saveSpan.parentSpanId, "the save is the new visit's child").toBe(next.spanId);
    expect(saveSpan.name).toBe("warehouse.user.v1.UserService/UpdateProfile");
    expect(textOf(saveSpan.attributes, "rpc.connect_rpc.error_code"), "the call's status").toBe("invalid_argument");
    expect(saveSpan.status?.code, "a failed call is an error span").toBe(STATUS_ERROR);
    expect(saveSpan.status?.message ?? "", "with the error text").not.toBe("");

    sentWith(sent, USERNAME);
    noIdentity(sent);
  });

  test("signed out (/login) nothing is sent: a failed sign-in's span is held, then sent with the first token — the /login visit, both Login calls and the clicks in one trace", async ({
    page,
  }) => {
    const calls = watchCalls(page);
    const sent = watchExports(page);

    const sdk = sdkLoaded(page);
    await page.goto("/login");
    await expect(page.getByTestId("login-form-username")).toBeVisible();
    await sdk;
    await page.waitForLoadState("networkidle");

    // A failed sign-in: its Login call ends while signed out.
    await page.getByTestId("login-form-username").click();
    await page.getByTestId("login-form-username").fill(USERNAME);
    await page.getByTestId("login-form-password").fill("not-the-password");
    await page.getByTestId("login-form-submit").click();
    await expect(page.getByTestId("login-error")).toBeVisible();

    // A clock wait: the SDK sends what has finished every 5 seconds — a span that was not held would be out by now.
    await page.waitForTimeout(7_000);
    expect(sent, "nothing is sent while signed out").toHaveLength(0);

    await page.getByTestId("login-form-password").fill(PASSWORD);
    await page.getByTestId("login-form-submit").click();
    await expect(page.getByTestId("current-user")).toHaveText(USERNAME);

    const logins = calls.filter((c) => c.url().endsWith("/warehouse.user.v1.AuthService/Login"));
    expect(logins, "the failed and the good sign-in").toHaveLength(2);
    const login = traceOf(logins[0]).traceId;
    expect(traceOf(logins[1]).traceId, "both Login calls are in the /login visit").toBe(login);

    await expect
      .poll(() => [visitOf(sent, login), ...logins.map((c) => spanById(sent, traceOf(c).spanId))].every((s) => s !== undefined), {
        timeout: 20_000,
        message: "the held /login visit and its two Login calls were sent after the sign-in",
      })
      .toBe(true);

    const visit = visitOf(sent, login)!;
    expect(visit.name).toBe("/login");
    expect(clicksOf(visit), "the clicks by test id — never what was typed").toEqual([
      "login-form-username",
      "login-form-submit",
      "login-form-submit",
    ]);
    const [failed, good] = logins.map((c) => spanById(sent, traceOf(c).spanId)!);
    for (const span of [failed, good]) {
      expect(span.parentSpanId, "a Login call is the /login visit's child").toBe(visit.spanId);
      expect(span.name).toBe("warehouse.user.v1.AuthService/Login");
    }
    expect(failed.status?.code, "the refused sign-in is an error span").toBe(STATUS_ERROR);
    expect(textOf(failed.attributes, "rpc.connect_rpc.error_code"), "with its code").toBeTruthy();
    expect(good.status?.code ?? 0, "the good one is not").not.toBe(STATUS_ERROR);

    // All of it went with the NEW token — nothing ever without one — and nothing typed rides along.
    sentWith(sent, USERNAME);
    await tookAll(sent);
    for (const s of sent) {
      expect(s.text, "never the username typed").not.toContain(USERNAME);
      expect(s.text, "never a password typed").not.toContain(PASSWORD);
      expect(s.text, "never a password typed").not.toContain("not-the-password");
    }
    noIdentity(sent);
  });

  test("a tab closed while still signed out sends nothing — its held spans are dropped", async ({ page }) => {
    const sent = watchExports(page);

    const sdk = sdkLoaded(page);
    await page.goto("/login");
    await expect(page.getByTestId("login-form-username")).toBeVisible();
    await sdk;
    await page.waitForLoadState("networkidle");

    await page.getByTestId("login-form-username").fill(USERNAME);
    await page.getByTestId("login-form-password").fill("not-the-password");
    await page.getByTestId("login-form-submit").click();
    await expect(page.getByTestId("login-error")).toBeVisible();

    // Leaving: the /login visit ends and is flushed at once — signed out, so it is held and dies with the page (the
    // hidden-tab test above shows a signed-in page's leave IS sent at once).
    await page.goto("about:blank");
    // A clock wait: one whole batch period after the leave — nothing may have gone out.
    await page.waitForTimeout(6_000);
    expect(sent, "nothing is sent for a tab that closed signed out").toHaveLength(0);
  });

  test("a timer's call — the bell's 60-second refresh — is the root of its own trace, tagged with the page; its first read stays in the visit", async ({
    page,
  }) => {
    test.setTimeout(180_000);

    await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
    await page.waitForLoadState("networkidle");
    const calls = watchCalls(page, "/profile");
    const sent = watchExports(page);
    const bells = () => calls.filter((c) => c.url().endsWith("/warehouse.notification.v1.NotificationService/NotificationUnreadCount"));

    await page.goto("/profile");
    await expect(page.getByTestId("profile-page")).toBeVisible();
    await expect.poll(() => bells().length, { message: "the bell's first read" }).toBeGreaterThanOrEqual(1);
    const visit = traceOf(calls.find((c) => !bells().includes(c)) ?? bells()[0]).traceId;
    expect(traceOf(bells()[0]).traceId, "the bell's first read is the page's own ask — in the visit").toBe(visit);

    // The bell asks again every 60 seconds (NOTIFICATION_REFRESH_MS).
    await expect.poll(() => bells().length, { timeout: 100_000, message: "the bell's refresh" }).toBeGreaterThanOrEqual(2);
    const refresh = traceOf(bells()[1]);
    expect(refresh.traceId, "the refresh is not in the visit — a trace of its own").not.toBe(visit);

    await expect.poll(() => spanById(sent, refresh.spanId) !== undefined, { timeout: 20_000, message: "the refresh's span was sent" }).toBe(true);
    const span = spanById(sent, refresh.spanId)!;
    expect(span.traceId).toBe(refresh.traceId);
    expect(isRoot(span), "the root of its own short trace").toBe(true);
    expect(span.name).toBe("warehouse.notification.v1.NotificationService/NotificationUnreadCount");
    expect(textOf(span.attributes, "page.route"), "tagged with the page").toBe("/profile");
    expect(spansOf(sent).filter((s) => s.traceId === refresh.traceId && s.spanId !== refresh.spanId), "nothing else in its trace").toEqual([]);
  });
});
