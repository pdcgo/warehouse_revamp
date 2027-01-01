import { expect, test } from "@playwright/test";
import type { Page, Request } from "@playwright/test";
import { existsSync } from "node:fs";
import { API_URL, UI_URL, signInStatePath } from "./env";

// SIGN IN ONCE PER ROLE (backlog #51). The setup signs each role in once, through the real Login RPC, and saves it as a
// Playwright storageState (global-setup.ts, saveSignIns — root today: the person nearly every spec signs in as). A
// test's sign-in then REUSES it — the token goes into the fresh page's storage and the app opens signed in — instead of
// typing the form, which cost two page loads and a bcrypt check in nearly every test of the suite.
//
// Only on a FRESH page (about:blank — a test's first sign-in): a page already signed in as someone else may still be
// renewing that person's token (CheckAccess on every load), and a late answer would write it back over the reused one.
// Such a page, and every role nobody saved, signs in through the form exactly as before. auth_wants_to_sign_in.spec.ts, profile_wants_to_edit.spec.ts
// and user_root_team_wants_to_manage_users.spec.ts keep their own form sign-in: signing in, and what a password change does to it, is what they test.
export async function signIn(page: Page, username: string, password: string): Promise<void> {
  const state = signInStatePath(username);
  const fresh = page.url() === "about:blank";
  const signedIn = () => expect(page.getByTestId("current-user")).toHaveText(username);

  if (fresh && existsSync(state)) {
    await page.context().setStorageState(state);
    await openApp(page, "/", signedIn);

    return;
  }

  await page.goto("/");

  // ⚠ A page already signed in (a second sign-in inside one test) renews that person's token on load (CheckAccess) and
  // writes the answer back: cleared before it lands, the old session is restored and /login redirects straight back
  // into the app — the Username field never shows. Let it settle first, as user_root_team_wants_to_manage_users.spec.ts does. Seen under the CPU load
  // of five parallel workers (2026-11-14); a fresh page has no token, so nothing to wait for.
  if (!fresh) {
    await page.waitForLoadState("networkidle");
  }

  await page.evaluate(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
  await openApp(page, "/login", () => expect(page.getByLabel("Username")).toBeVisible());
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await signedIn();
}

// OPEN A PAGE OF THE APP until `ready` holds (backlog #583). On the e2e PC, four of the app's modules once failed in
// the browser with net::ERR_NETWORK_CHANGED (the PC's networks changing mid-run — 12-31, restock_wants_to_tag :449,
// `current-user` never drawn in 10 s): a module that failed to load never runs, so the app never mounts, and no wait
// on the screen brings it back. So a load the BROWSER reports failed — a request to this run's app or API ending in a
// net:: error other than an abort — is loaded again, at most twice more, and said in the test's report. Nothing else is
// retried: `ready` stays the proof, so a wrong person, or an app that never shows it, is as red as before.
async function openApp(page: Page, path: string, ready: () => Promise<void>): Promise<void> {
  const failed: string[] = [];
  const onFailed = (request: Request) => {
    const why = request.failure()?.errorText ?? "";
    const ours = request.url().startsWith(UI_URL) || request.url().startsWith(API_URL);

    if (ours && why.startsWith("net::") && why !== "net::ERR_ABORTED") failed.push(`${why} ${request.url()}`);
  };

  page.on("requestfailed", onFailed);
  try {
    for (let load = 1; ; load++) {
      failed.length = 0;
      await page.goto(path);

      if (failed.length === 0) {
        try {
          await ready();

          return;
        } catch (err) {
          if (failed.length === 0 || load === 3) throw err;
        }
      } else if (load === 3) {
        throw new Error(`${path} failed to load 3 times: ${failed.join(" · ")}`);
      }

      noteReload(path, load, failed);
    }
  } finally {
    page.off("requestfailed", onFailed);
  }
}

// A reload is said in the test's report, so a run that needed one is never silently green.
function noteReload(path: string, load: number, failed: string[]): void {
  const description = `${path} loaded again after load ${load}: ${failed.join(" · ")}`;

  try {
    test.info().annotations.push({ type: "reloaded", description });
  } catch {
    // outside a test (global setup): the console says it
  }
  console.warn(`session: ${description}`);
}
