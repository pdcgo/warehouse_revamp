import { expect, test } from "@playwright/test";
import type { Frame, Page, Request } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { API_URL } from "../env";
import { signIn } from "../session";
import { SUFFIX, api } from "../shared/restock_helpers";

// ONE TRACE FROM THE CLICK — what every call carries and what a person sees (a-trace-runs-from-the-click-to-the-listener,
// its point 5 and the ⚠ CORS row; the trace itself per the-browser-records-and-exports-its-own-spans, point 1 —
// docs/technical/architecture/context_decision.md):
//
//   - every call carries a W3C `traceparent` (00-<32 hex trace id>-<16 hex parent id>-01, sampled — every visit is kept)
//     and the server's CORS pre-check lets `traceparent` and `tracestate` through — left off its list, every call would
//     die in the browser before it reached the server;
//   - ONE TRACE PER PAGE VISIT (#357, owner B): every call of one visit carries the VISIT's trace id, each with its own
//     parent id (the call's span) — until #357 each call was a trace of its own;
//   - an UNEXPECTED error — the server failed (Internal, Unknown, DataLoss) or could not be reached (Unavailable,
//     DeadlineExceeded, no answer at all) — shows "Kode: <first 8 of the trace id>" (en "Code: …") under its message,
//     with a copy button that gives the WHOLE id: the trace of the VISIT the failed call belongs to, so two failed saves
//     on one visit show one code;
//   - a refusal the server explains in words shows its words and no code.
//
// What the browser records and sends to /v1/traces is trace_wants_to_record_each_page_visit.spec.ts. No acceptance rows
// exist for tracing: these are the decisions' points, as the hand-off notes (#340, #357) name them.
//
// The failing call is My Profile's save (`UpdateProfile`, a toast whose description is `rpcError(err)`), by a person of
// no team made for this file: the failures are routed (the save never reaches the server), and the refusal is the real
// server's — a name of spaces is refused by the contract (`pattern: "\S"`), so nothing is ever written. Only the
// browser and its toast are under test here; what the server does with the trace (Jaeger, Cloud Trace) is not — the
// first real cloud trace is the owner's to see at his own deploy.

const USERNAME = `e2etrace${SUFFIX}`;
const PASSWORD = "e2epassword1";
const NAME = "Trace Person";

const SAVE = "**/warehouse.user.v1.UserService/UpdateProfile";
const TRACEPARENT = /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/;

test.describe.configure({ timeout: 90_000 });

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  // team 0: an account of no team, Root's to make — its own profile is all these tests touch.
  await api(page, "user.v1.UserService/CreateUser", { teamId: 0, username: USERNAME, password: PASSWORD, name: NAME });
  await page.close();
});

// A call the app's own transport made (the spec's `api()` helper posts with a plain fetch and carries no trace).
const isAppCall = (r: Request) => r.method() === "POST" && r.url().startsWith(`${API_URL}/warehouse.`);

// The app's calls from the moment the page shows `path` (the main frame's commit). A call the page being LEFT still
// made belongs to that page's visit: under load a late one lands after the next `goto` has started.
function callsOn(page: Page, path: string): { calls: Request[]; stop: () => void } {
  const calls: Request[] = [];
  let on = false;
  const onNavigated = (f: Frame) => {
    if (f === page.mainFrame() && new URL(f.url()).pathname === path) on = true;
  };
  const onRequest = (r: Request) => {
    if (on && isAppCall(r)) calls.push(r);
  };
  page.on("framenavigated", onNavigated);
  page.on("request", onRequest);
  return {
    calls,
    stop: () => {
      page.off("framenavigated", onNavigated);
      page.off("request", onRequest);
    },
  };
}

// The trace id a traceparent carries.
function traceIdOf(traceparent: string): string {
  expect(traceparent).toMatch(TRACEPARENT);
  return traceparent.split("-")[1];
}

// The person, signed in, on My Profile with the form seeded from the server. Answers the trace id of the /profile VISIT:
// the one every call of the page's load carried.
async function onProfile(page: Page, lang?: "id"): Promise<string> {
  await signIn(page, USERNAME, PASSWORD);
  if (lang !== undefined) {
    // AFTER the sign-in (an Indonesian login page would hide the Username field the sign-in types into).
    await page.evaluate((l) => window.localStorage.setItem("warehouse.lang", l), lang);
  }
  // The home page's own calls are done before /profile is opened, so every call counted below is the new visit's.
  await page.waitForLoadState("networkidle");

  const { calls: loads, stop } = callsOn(page, "/profile");
  await page.goto("/profile");
  await expect(page.getByTestId("profile-name")).toHaveValue(NAME);
  stop();

  expect(loads.length, "the page load asks the server something").toBeGreaterThanOrEqual(1);
  const visits = new Set<string>();
  for (const call of loads) visits.add(traceIdOf((await call.headerValue("traceparent")) ?? ""));
  expect([...visits], "every call of the page's load is in the one visit").toHaveLength(1);

  return [...visits][0];
}

// A routed answer to a cross-origin call is still read under CORS: without the origin echoed back the browser drops
// it, and the save would fail as "no answer" instead of as the code the route sends.
const corsFor = (req: Request) => ({ "access-control-allow-origin": req.headers()["origin"] ?? "*", vary: "Origin" });

const toastWith = (page: Page, text: string) =>
  page.locator('[data-scope="toast"][data-part="root"]').filter({ hasText: text });

// The code sits UNDER the toast's message, never beside or above it. Both boxes are read in ONE frame: the toast
// slides and scales in, and two reads a frame apart compare a message and a line drawn at different sizes.
async function codeIsUnderTheMessage(toast: ReturnType<typeof toastWith>) {
  const box = await toast.evaluate((el) => {
    const message = el.querySelector('[data-part="description"]')?.getBoundingClientRect();
    const line = el.querySelector('[data-testid="toast-trace-code-line"]')?.getBoundingClientRect();
    return message && line ? { messageBottom: message.bottom, lineTop: line.top } : null;
  });
  expect(box, "the toast's message and the code's line are both drawn").not.toBeNull();
  expect(box!.lineTop, "the code's line starts below the message").toBeGreaterThanOrEqual(box!.messageBottom - 1);
}

test.describe("trace: every call of a page visit carries the visit's trace", () => {
  test("every call of one page visit carries the VISIT's trace id, each with its own parent id, and the API's CORS pre-check lets it through", async ({
    page,
  }) => {
    await signIn(page, USERNAME, PASSWORD);
    await page.waitForLoadState("networkidle");

    const { calls } = callsOn(page, "/profile");

    await page.goto("/profile");
    await expect(page.getByTestId("profile-name")).toHaveValue(NAME);
    await page.waitForLoadState("networkidle");

    expect(calls.length, "the calls a page load makes").toBeGreaterThanOrEqual(2);

    const traceIds = new Set<string>();
    const parentIds = new Set<string>();
    for (const call of calls) {
      const traceparent = (await call.headerValue("traceparent")) ?? "";
      expect(traceparent, `${call.url()} sends a W3C traceparent, sampled`).toMatch(TRACEPARENT);

      const [, traceId, parentId] = traceparent.split("-");
      expect(traceId, "a trace id is never all zeros").not.toBe("0".repeat(32));
      expect(parentId, "a parent id is never all zeros").not.toBe("0".repeat(16));
      traceIds.add(traceId);
      parentIds.add(parentId);

      // The browser sent it ACROSS ORIGINS (the UI and the API are two ports) and the server answered: the pre-check
      // allowed the header. Refused, the call would fail in the browser with no answer.
      expect(call.failure(), `${call.url()} reached the server`).toBeNull();
      expect(await call.response(), `${call.url()} was answered`).not.toBeNull();
    }
    expect(traceIds.size, "one trace per page visit — every call of the /profile load carries the same trace id").toBe(1);
    expect(parentIds.size, "each call is its own span under the visit — a parent id of its own").toBe(calls.length);

    // The pre-check itself, as the browser would ask it: both trace headers are on the server's list — the browser
    // sends only traceparent today, so this is the one place tracestate is proven.
    const origin = new URL(page.url()).origin;
    const preCheck = await page.request.fetch(`${API_URL}/warehouse.user.v1.UserService/UpdateProfile`, {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization,content-type,traceparent,tracestate",
      },
    });
    expect(preCheck.status(), "the pre-check is answered").toBeLessThan(300);
    const allowed = (preCheck.headers()["access-control-allow-headers"] ?? "").toLowerCase();
    expect(allowed, "traceparent is allowed").toContain("traceparent");
    expect(allowed, "tracestate is allowed").toContain("tracestate");
    expect(preCheck.headers()["access-control-allow-origin"], "for the app's own origin").toBe(origin);
  });
});

test.describe("trace: an unexpected error shows its code", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("a save the server failed on (Internal) shows 'Code: <first 8 of the visit's trace id>' under its message, and the copy is the whole id", async ({
    page,
  }) => {
    const visit = await onProfile(page);

    let sent = "";
    await page.route(SAVE, async (route) => {
      sent = (await route.request().headerValue("traceparent")) ?? "";
      await route.fulfill({
        status: 500,
        headers: corsFor(route.request()),
        contentType: "application/json",
        body: JSON.stringify({ code: "internal", message: "boom: a wrapped Go error nobody should read" }),
      });
    });

    await page.getByTestId("profile-name").fill(`${NAME} ${SUFFIX}`);
    await page.getByTestId("save-profile").click();

    const toast = toastWith(page, "Update failed");
    await expect(toast).toBeVisible();
    await expect(toast).toContainText("Something went wrong on the server. Try again.");
    await expect(toast, "the fault's own text is never shown").not.toContainText("boom");

    const traceId = traceIdOf(sent);
    expect(traceId, "the failed save belongs to the /profile visit — its trace is the visit's").toBe(visit);
    const code = toast.getByTestId("toast-trace-code");
    await expect(code).toHaveText(`Code: ${traceId.slice(0, 8)}`);
    await expect(code, "the copy button names the WHOLE id").toHaveAccessibleName(`Copy: ${traceId}`);
    await codeIsUnderTheMessage(toast);

    // The copy gives the full trace id — what a developer pastes into Jaeger's Lookup by Trace ID to open the visit.
    await code.click();
    await expect(code).toHaveAccessibleName(`Copied: ${traceId}`);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(traceId);
  });

  test("a save that got no answer shows 'Kode: <first 8>' in Indonesian, and a second failure on the same visit shows the same code — the visit's", async ({
    page,
  }) => {
    const visit = await onProfile(page, "id");

    const sent: string[] = [];
    await page.route(SAVE, async (route) => {
      sent.push((await route.request().headerValue("traceparent")) ?? "");
      await route.abort("failed");
    });

    // FIRST: no answer at all (a dropped connection) — Connect's Unknown.
    await page.getByTestId("profile-name").fill(`${NAME} ${SUFFIX}`);
    await page.getByTestId("save-profile").click();

    const first = toastWith(page, "Pembaruan gagal");
    await expect(first).toBeVisible();
    await expect(first).toContainText("Terjadi kesalahan. Coba lagi.");
    expect(sent).toHaveLength(1);
    const firstId = traceIdOf(sent[0]);
    expect(firstId, "the failed save's trace is the /profile visit's").toBe(visit);
    await expect(first.getByTestId("toast-trace-code")).toHaveText(`Kode: ${firstId.slice(0, 8)}`);
    await expect(first.getByTestId("toast-trace-code")).toHaveAccessibleName(`Salin: ${firstId}`);
    await codeIsUnderTheMessage(first);

    // SECOND: the server cannot be reached (Unavailable) — a new call on the SAME visit: its own span (parent id), the
    // visit's trace, so its toast shows the same code (the visit opens in Jaeger with both failed calls in it).
    await page.unroute(SAVE);
    await page.route(SAVE, async (route) => {
      sent.push((await route.request().headerValue("traceparent")) ?? "");
      await route.fulfill({
        status: 503,
        headers: corsFor(route.request()),
        contentType: "application/json",
        body: JSON.stringify({ code: "unavailable", message: "upstream connect error" }),
      });
    });
    await page.getByTestId("save-profile").click();

    const second = toastWith(page, "Server tidak dapat dihubungi saat ini.");
    await expect(second).toBeVisible();
    expect(sent).toHaveLength(2);
    const secondId = traceIdOf(sent[1]);
    expect(secondId, "both failed saves belong to the one visit — one trace").toBe(firstId);
    expect(sent[1].split("-")[2], "each call is its own span — a parent id of its own").not.toBe(sent[0].split("-")[2]);
    await expect(second.getByTestId("toast-trace-code")).toHaveText(`Kode: ${secondId.slice(0, 8)}`);
    await expect(second.getByTestId("toast-trace-code")).toHaveAccessibleName(`Salin: ${secondId}`);
  });

  test("a refusal the server explains in words shows its words and no code", async ({ page }) => {
    const visit = await onProfile(page);

    // The REAL server: a name of spaces only is refused by the contract (InvalidArgument) — nothing is written.
    const answered = page.waitForResponse((r) => r.url().includes("UserService/UpdateProfile"));
    await page.getByTestId("profile-name").fill("   ");
    await page.getByTestId("save-profile").click();

    const res = await answered;
    expect(res.status(), "the server refused it").toBe(400);
    expect((await res.json()).code).toBe("invalid_argument");
    const traceparent = (await res.request().headerValue("traceparent")) ?? "";
    expect(traceIdOf(traceparent), "the refused call was traced too, in the visit").toBe(visit);

    const toast = toastWith(page, "Update failed");
    await expect(toast).toBeVisible();
    await expect(toast.locator('[data-part="description"]'), "the refusal's own words").toContainText("name");
    await expect(toast.getByTestId("toast-trace-code"), "a refusal in words carries no code").toHaveCount(0);
    await expect(page.getByTestId("toast-trace-code-line")).toHaveCount(0);

    // Nothing was written: the profile still holds its name.
    await page.reload();
    await expect(page.getByTestId("profile-name")).toHaveValue(NAME);
  });
});
