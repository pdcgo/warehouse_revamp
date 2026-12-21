import { expect, test } from "@playwright/test";
import type { Page, Request } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, api, login } from "../shared/restock_helpers";

// A WAREHOUSE LIST'S SEARCH SETTLES IN ITS BOX (#500 — the-list-searches-settle-in-their-box-warehouse-first,
// docs/development_lifecycle_decision.md). The box holds what is typed; the page gets the word once typing pauses
// (250 ms) — then the address (?q=), Hapus Filter and the list's read follow it, once, with the WHOLE word. No
// acceptance then: the decision is a speed fix whose one visible change is that the address follows the word after the
// last key instead of at the first. The stories pin the renders a key costs (*A typed word is one read*); this spec
// pins the same rule in the real app — the real router writing the address, the real server answering — on each of the
// 8 warehouse lists the slice moved, a phone, and Hapus Filter right after a settled word (#487's guard).

const WORD = "qzvk"; // letters no id, code or enum starts with — so a prefix (q, qz, qzv) found in a request is the search

const LISTS = [
  { name: "Warehouse Orders (the pick queue)", path: "/warehouse-orders", search: "warehouse-orders-search" },
  { name: "Restock (inbound)", path: "/inventories/restock", search: "restock-inbound-search" },
  { name: "Transfers", path: "/inventories/transfer", search: "transfer-search" },
  { name: "Returns", path: "/inventories/returns", search: "return-list-search" },
  { name: "Batches", path: "/inventories/batches", search: "batches-search" },
  { name: "Products (the stock)", path: "/products", search: "inventory-search" },
  { name: "Parcels to Ship", path: "/inventories/custom-shipments", search: "custom-shipment-search" },
  { name: "Racks", path: "/inventories/racks", search: "rack-search" },
] as const;

let warehouse = "";

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  // A warehouse of the spec's own, root its owner — the lists need nothing in them: the search is what is read.
  const created = await api(page, "team.v1.TeamService/TeamCreate", {
    name: `E2E Settled Search ${SUFFIX}`,
    teamCode: `SQ${SUFFIX}`,
    type: "TEAM_TYPE_WAREHOUSE",
    ownerUserId: ROOT_USER_ID,
  });
  warehouse = String(created.team.id);
  await page.close();
});

async function openList(page: Page, path: string, search: string, phone = false) {
  // Signed in on a desktop: the sign-in reads the sidebar's user, which a phone keeps in its menu sheet.
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), warehouse);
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

function searchOf(req: Request, word: string): string | undefined {
  if (req.method() !== "POST" || !req.url().includes("/warehouse.")) return undefined;
  let body: unknown;
  try {
    body = JSON.parse(req.postData() ?? "{}");
  } catch {
    return undefined;
  }
  // The longest string that starts the word: `qzvk` reads as qzvk, never as its q.
  return stringsOf(body)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s !== "" && word.startsWith(s))
    .sort((a, b) => b.length - a.length)[0];
}

/**
 * What the page did while a word was typed: each address it wrote (`?q=`, read from the history calls the router makes),
 * each read's search (the API requests carrying the word or a piece of it), and the longest pause between two keys.
 */
async function watch(page: Page, word: string) {
  await page.evaluate(() => {
    const w = window as unknown as { __addresses: (string | null)[]; __keys: number[] };
    w.__addresses = [];
    w.__keys = [];
    document.addEventListener("keydown", () => w.__keys.push(performance.now()), true);
    for (const name of ["pushState", "replaceState"] as const) {
      const original = history[name].bind(history);
      history[name] = (...args: Parameters<History["pushState"]>) => {
        original(...args);
        w.__addresses.push(new URLSearchParams(location.search).get("q"));
      };
    }
  });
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

/** The word typed key by key in one burst; answers once the page has it — a read asked with it, the address holding it. */
async function typeTheWord(page: Page, search: string, word: string) {
  const asked = page.waitForRequest((req) => searchOf(req, word) === word);
  await page.getByTestId(search).click();
  await page.getByTestId(search).pressSequentially(word);
  await asked;
  await expect(page).toHaveURL(new RegExp(`[?&]q=${word}(&|$)`));
  await expect(page.getByTestId(search)).toHaveValue(word);
}

/** The keys came faster than the pause, so nothing may have reached the page before the whole word. */
async function nothingHalfWay(page: Page, seen: Awaited<ReturnType<typeof watch>>, word: string) {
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

for (const list of LISTS) {
  test(`${list.name}: a word typed in the search reaches the address and the read whole, once typing pauses`, async ({ page }) => {
    await openList(page, list.path, list.search);
    const seen = await watch(page, WORD);

    await typeTheWord(page, list.search, WORD);

    await test.step("no address and no read carried a piece of the word", async () => {
      await nothingHalfWay(page, seen, WORD);
    });
  });
}

test("on a phone, the pick queue's search stays in the strip's row and reaches the address and the read whole", async ({ page }) => {
  await openList(page, "/warehouse-orders", "warehouse-orders-search", true);
  // The phone strip: the search in the row, the other filters behind its Filter button.
  await expect(page.getByTestId("warehouse-orders-filters-open")).toBeVisible();
  const seen = await watch(page, WORD);

  await typeTheWord(page, "warehouse-orders-search", WORD);

  await test.step("no address and no read carried a piece of the word", async () => {
    await nothingHalfWay(page, seen, WORD);
  });
});

test("Racks: Hapus Filter right after a settled word empties the box and the address, and the word does not come back", async ({
  page,
}) => {
  await openList(page, "/inventories/racks", "rack-search");
  const seen = await watch(page, WORD);
  await typeTheWord(page, "rack-search", WORD);

  // Hapus Filter: the page sets the word (empty) — the box shows it at once and hands nothing back (#487's guard).
  await page.getByTestId("racks-filter-clear").click();
  await expect(page.getByTestId("rack-search")).toHaveValue("");
  await expect(page).not.toHaveURL(/[?&]q=/);

  // A second word, typed after: once it has settled, at least one pause has run out since Hapus Filter — the window
  // where an old word handed back would have reached the address.
  const next = "qzw";
  const asked = page.waitForRequest((req) => searchOf(req, next) === next);
  await page.getByTestId("rack-search").pressSequentially(next);
  await asked;
  await expect(page).toHaveURL(new RegExp(`[?&]q=${next}(&|$)`));

  const addresses = (await seen.addresses()).map((q) => q ?? "");
  const cleared = addresses.indexOf("", addresses.indexOf(WORD));
  expect(cleared, `the address emptied after ${WORD}: ${JSON.stringify(addresses)}`).toBeGreaterThan(0);
  expect(addresses.slice(cleared).filter((q) => q === WORD), `the old word back in the address: ${JSON.stringify(addresses)}`).toEqual([]);
});
