import { expect, test } from "@playwright/test";
import type { Page, Request } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { login } from "./restock_helpers";

// A LIST'S SEARCH SETTLES IN ITS BOX (#500 the warehouse lists, #501 the selling and every-team lists —
// the-list-searches-settle-in-their-box-warehouse-first, docs/development_lifecycle_decision.md). The box holds what is
// typed; the page gets the word once typing pauses (250 ms) — then the address, Hapus Filter and the list's read follow
// it, once, with the WHOLE word. What the specs of both slices share: open a list as root standing in a team, watch what
// the page does while a word is typed, type it, and judge that nothing reached the page half-way.

/** Letters no id, code or enum starts with — so a prefix (q, qz, qzv) found in a request is the search. */
export const WORD = "qzvk";

/** Signed in on a desktop (the sign-in reads the sidebar's user, which a phone keeps in its menu sheet), standing in `team`. */
export async function openList(page: Page, team: string, path: string, search: string, phone = false) {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), team);
  if (phone) await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(path);
  await expect(page.getByTestId(search)).toBeVisible();
}

// Every string a request to the API carries (its search, an id's text, …).
function stringsOf(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) for (const x of v) stringsOf(x, out);
  else if (v && typeof v === "object") for (const x of Object.values(v)) stringsOf(x, out);
  return out;
}

/** The search a request to the API asked: the longest string it carries that starts the word (`qzvk`, never its `q`). */
export function searchOf(req: Request, word: string): string | undefined {
  if (req.method() !== "POST" || !req.url().includes("/warehouse.")) return undefined;
  let body: unknown;
  try {
    body = JSON.parse(req.postData() ?? "{}");
  } catch {
    return undefined;
  }
  return stringsOf(body)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s !== "" && word.startsWith(s))
    .sort((a, b) => b.length - a.length)[0];
}

export type Seen = Awaited<ReturnType<typeof watch>>;

/**
 * What the page did while a word was typed: each address it wrote (the address parameter `param` — `q`, or a tab's own
 * such as `product.q` — read from the history calls the router makes), each read's search (the API requests carrying
 * the word or a piece of it), and the longest pause between two keys.
 */
export async function watch(page: Page, word: string, param = "q") {
  await page.evaluate((p) => {
    const w = window as unknown as { __addresses: (string | null)[]; __keys: number[] };
    w.__addresses = [];
    w.__keys = [];
    document.addEventListener("keydown", () => w.__keys.push(performance.now()), true);
    for (const name of ["pushState", "replaceState"] as const) {
      const original = history[name].bind(history);
      history[name] = (...args: Parameters<History["pushState"]>) => {
        original(...args);
        w.__addresses.push(new URLSearchParams(location.search).get(p));
      };
    }
  }, param);
  const reads: string[] = [];
  page.on("request", (req) => {
    const s = searchOf(req, word);
    if (s !== undefined) reads.push(s);
  });
  return {
    reads,
    addresses: () => page.evaluate(() => (window as unknown as { __addresses: (string | null)[] }).__addresses),
    longestPause: () =>
      page.evaluate(() => {
        const keys = (window as unknown as { __keys: number[] }).__keys;
        let longest = 0;
        for (let i = 1; i < keys.length; i++) longest = Math.max(longest, keys[i]! - keys[i - 1]!);
        return longest;
      }),
  };
}

/** `?<param>=<word>` in the address — the parameter's dots matched as dots. */
export function addressHolds(param: string, word: string): RegExp {
  return new RegExp(`[?&]${param.replace(/[.]/g, "\\.")}=${word}(&|$)`);
}

/**
 * The word typed key by key in one burst; answers once the page has it — a read asked with it, the address holding it
 * (`param`; `null` for a list whose word is page state, not the address — Bundles).
 */
export async function typeTheWord(page: Page, search: string, word: string, param: string | null = "q") {
  const asked = page.waitForRequest((req) => searchOf(req, word) === word);
  await page.getByTestId(search).click();
  await page.getByTestId(search).pressSequentially(word);
  await asked;
  if (param !== null) await expect(page).toHaveURL(addressHolds(param, word));
  await expect(page.getByTestId(search)).toHaveValue(word);
}

/** The keys came faster than the pause, so nothing may have reached the page before the whole word. */
export async function nothingHalfWay(seen: Seen, word: string) {
  const pause = await seen.longestPause();
  // A pause of 250 ms between two keys IS a pause — the word typed so far settles by the rule. Only a gap well under it
  // makes a piece of the word reaching the page a fault (a starved browser can hold a key back).
  if (pause >= 200) {
    test.info().annotations.push({ type: "slow keys", description: `${Math.round(pause)} ms between two keys — not judged` });
    return;
  }
  const pieces = (q: string | null) => q !== null && q !== "" && q !== word && word.startsWith(q.toLowerCase());
  expect((await seen.addresses()).filter(pieces), "an address written with part of the word").toEqual([]);
  expect(seen.reads.filter((s) => s !== word), "a read asked with part of the word").toEqual([]);
}
