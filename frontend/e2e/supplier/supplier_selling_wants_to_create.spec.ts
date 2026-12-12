import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, signInAs } from "../shared/metric_ground";

// selling:owner wants to buy from a new supplier — docs/acceptances/supplier/manage.md, *create supplier*, test 1 (`e2e`).
// An acceptance has no test file of its own (docs/acceptances/guide.md): one test.describe per given, its case in
// parentheses VERBATIM, one `test.step("then: …")` per then — and an `e2e` test runs as the ONE role its given names
// (guide.md e2e-tests-one-role). The rest of create is checked lower, revamp_dev's: test 2 (`unittest`, both roles —
// SupplierList finds it for other teams; the Discover step below stays as a check of the same wire), tests 3–4
// (`frontend` — the name-only row and the "no store, bought offline" default: pages/suppliers/stories/Actions.stories.tsx,
// components/pickers/SupplierChannelPicker.stories.tsx), so their e2e tests and selling:admin's left this file (12-02).
// Customer service's refusal is supplier_selling_wants_to_manage.spec.ts's #159 regression, which keeps the older CRUD
// pass as a regression too.
// The seed's names (`Supplier 1`, `Selling 1`, `Selling 2`) are the case; the data keeps its own names, each in a team
// of its own: Supplier 1 = "PT Sumber Makmur O<SUFFIX>", Selling 1 = the KEEPER team, Selling 2 = the OTHER team.
//
// The rules behind the thens (docs/business/supplier/context_decision.md, docs/business/inventory/restock_decision.md):
//   manage-and-discover-are-two-pages                     My Supplier lists the team's own; Discover every team's
//   a-line-connects-to-any-teams-supplier-from-a-popup    a restock's picker searches EVERY team's suppliers, each row
//                                                         naming the team that keeps it
//   the-supplier-popup-has-my-supplier-and-other-         ...in two tabs (#191): My Supplier (the team's own) and
//     supplier-tabs                                       Other Supplier (every other team's) — no "Your team" badge
//                                                         any more, the tab says it; each tab counts the current
//                                                         search, the term and the pick stay across tabs, and it
//                                                         opens on the tab of the line's supplier, else My Supplier
//   a-line-may-name-a-supplier-without-a-channel          "No store — bought offline" is a real choice, pre-chosen
//                                                         when the supplier has no store at all
//
// Ground (root, from the test runner, once): a KEEPER selling team holding the owner, and an OTHER selling team with
// an owner of its own — the "other teams" of the thens. The owner creates the supplier on My Supplier through
// the New Supplier dialog, as a person does; the id comes from the SupplierCreate answer. The OTHER team keeps ONE
// supplier of its own, so its popup opens on My Supplier too and the keeper's supplier is one click away, under Other
// Supplier.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-nv-supplier-pass-1";

// The given's case, verbatim from manage.md — the marking script finds the test by it.
const C1 = "name Supplier 1 · contact · address";

type Role = { given: string; role: string; key: string; letter: string };
// The ONE role test 1's given names (e2e-tests-one-role).
const ROLES: readonly Role[] = [{ given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "own", letter: "O" }];

const KEEPER_NAME = `E2E NewSup Keeper ${SUFFIX}`;
const OTHER_NAME = `E2E NewSup Other ${SUFFIX}`;
const OTHER_USER = `e2envoth${SUFFIX}`;
const user = (r: Role) => `e2env${r.key}${SUFFIX}`;

type Ground = { keeper: string; other: string };
let ground: Ground;

const SUPPLIER_CREATE = "/warehouse.supplier.v1.SupplierService/SupplierCreate";

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  // Team codes: "NV" + K(eeper) / X (other) + the 6-digit SUFFIX — no other spec's codes start "NV".
  const team = async (name: string, teamCode: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode, type: "TEAM_TYPE_SELLING", ownerUserId: ROOT_USER_ID })).team.id);
  const keeper = await team(KEEPER_NAME, `NVK${SUFFIX}`);
  const other = await team(OTHER_NAME, `NVX${SUFFIX}`);

  for (const r of ROLES) {
    await asRoot("user.v1.UserService/CreateUser", { teamId: keeper, username: user(r), password: PASSWORD, name: user(r), role: r.role });
  }
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: other,
    username: OTHER_USER,
    password: PASSWORD,
    name: OTHER_USER,
    role: "ROLE_SELLING_OWNER",
  });

  // The other team's one supplier of its own — its popup then opens on My Supplier (the-supplier-popup-has-my-supplier-
  // and-other-supplier-tabs), and My Supplier counts 1 with nothing typed.
  await asRoot("supplier.v1.SupplierService/SupplierCreate", { teamId: other, name: `E2E NewSup Their Own ${SUFFIX}` });

  ground = { keeper, other };
});

/** New Supplier on My Supplier, as the signed-in role; the new supplier's id from the SupplierCreate answer. */
async function createOnMySupplier(page: Page, f: { name: string; contact?: string; address?: string }) {
  await page.goto("/inventories/suppliers");
  await expect(page.getByTestId("suppliers-page")).toBeVisible();
  await page.getByTestId("open-create-supplier").click();
  await page.getByTestId("supplier-name").fill(f.name);
  if (f.contact) await page.getByTestId("supplier-contact").fill(f.contact);
  if (f.address) await page.getByTestId("supplier-address").fill(f.address);

  const answered = page.waitForResponse((res) => res.url().endsWith(SUPPLIER_CREATE));
  await page.getByTestId("submit-supplier").click();
  const res = await answered;
  expect(res.status()).toBe(200);
  const body = await res.json();

  return { id: String(body.supplier.id), request: res.request().postDataJSON() as Record<string, unknown>, supplier: body.supplier };
}

/**
 * The restock form's "for every product" supplier popup, on `tab`, searched for `name`; the row of supplier `id` in it.
 * It opens on My Supplier — every team here keeps a supplier of its own — and Other Supplier is a click on its tab.
 */
async function openRestockPicker(page: Page, name: string, id: string, tab: "mine" | "others" = "mine") {
  await page.goto("/inventories/restock/new");
  const p = "restock-all-supplier-picker";
  await page.getByTestId(`${p}-trigger`).click();
  await expect(page.getByTestId(`${p}-dialog`)).toBeVisible();
  await expect(page.getByTestId(`${p}-tabs`)).toBeVisible();
  await expect(page.getByTestId(`${p}-tab-mine`)).toHaveAttribute("aria-selected", "true");
  if (tab === "others") {
    await page.getByTestId(`${p}-tab-others`).click();
    await expect(page.getByTestId(`${p}-tab-others`)).toHaveAttribute("aria-selected", "true");
  }
  await page.getByTestId(`${p}-search`).fill(name);
  const row = page.getByTestId(`${p}-supplier-${id}`);
  await expect(row).toBeVisible();

  return { p, row };
}

/** A second person, on a page of their own. */
async function asOther(browser: Browser) {
  const page = await browser.newPage();
  await signInAs(page, OTHER_USER, PASSWORD, ground.other);
  return page;
}

// ── test 1 ────────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling:owner wants to buy from a new supplier (${C1})`, () => {
  for (const r of ROLES) {
    test(`${r.given} create supplier (${C1})`, async ({ page, browser }) => {
      const name = `PT Sumber Makmur ${r.letter}${SUFFIX}`;
      const contact = `0812-${SUFFIX}-${r.letter === "O" ? "1" : "2"}`;
      const address = `Jl. Pasar Baru ${r.letter === "O" ? 12 : 14}, Blitar`;
      await signInAs(page, user(r), PASSWORD, ground.keeper);
      let id = "";

      await test.step("then: shown in My Supplier", async () => {
        id = (await createOnMySupplier(page, { name, contact, address })).id;
        const row = page.getByTestId(`supplier-row-${id}`);
        await expect(row).toBeVisible();
        await expect(row).toContainText(name);
        await expect(row).toContainText(address);
        await expect(page.getByTestId(`supplier-contact-${id}`)).toHaveText(contact);
        // A read again, not only the list the save refreshed.
        await page.reload();
        await expect(page.getByTestId(`supplier-row-${id}`)).toContainText(name);
      });

      const other = await asOther(browser);
      await test.step("then: other teams find it in Discover Supplier", async () => {
        await other.goto(`/inventories/suppliers/discover?q=${encodeURIComponent(name)}`);
        await expect(other.getByTestId("discover-suppliers-page")).toBeVisible();
        const card = other.getByTestId(`discover-supplier-row-${id}`);
        await expect(card).toBeVisible();
        await expect(card).toContainText(name);
        // Named with the team that keeps it, and in full (another-team-sees-everything-of-a-supplier).
        await expect(card).toContainText(KEEPER_NAME);
        await expect(other.getByTestId(`discover-card-address-${id}`)).toHaveText(address);
        await expect(other.getByTestId(`discover-card-contact-${id}`)).toHaveText(contact);
      });

      await test.step("then: can be chosen for a restock by this team and by other teams, named with the team that keeps it", async () => {
        // This team: on My Supplier, the tab the popup opens on — its row names the keeper, its own team. No "Your team"
        // badge any more: the tab says whose it is (the-supplier-popup-has-my-supplier-and-other-supplier-tabs).
        const own = await openRestockPicker(page, name, id);
        await expect(own.row).toContainText(name);
        await expect(own.row).toContainText(KEEPER_NAME);
        await expect(own.row).not.toContainText("Your team");
        await own.row.click();
        await expect(page.getByTestId(`${own.p}-picked`)).toContainText(KEEPER_NAME);
        await expect(page.getByTestId(`${own.p}-confirm`)).toBeEnabled();
        await page.getByTestId(`${own.p}-confirm`).click();
        await expect(page.getByTestId("restock-all-supplier-shown")).toContainText(name);

        // Another team: the same supplier under Other Supplier (a click on its tab — the popup opens on the team's own
        // My Supplier), named with the team that keeps it.
        const theirs = await openRestockPicker(other, name, id, "others");
        await expect(theirs.row).toContainText(name);
        await expect(theirs.row).toContainText(KEEPER_NAME);
        await expect(theirs.row).not.toContainText("Your team");
        await theirs.row.click();
        await expect(other.getByTestId(`${theirs.p}-picked`)).toContainText(KEEPER_NAME);
        await expect(other.getByTestId(`${theirs.p}-confirm`)).toBeEnabled();
        await other.getByTestId(`${theirs.p}-confirm`).click();
        await expect(other.getByTestId("restock-all-supplier-shown")).toContainText(name);
      });

      await test.step("regression: the popup opens on the line's supplier's tab; the counts follow the search; the term and the pick stay across tabs", async () => {
        // The other team's line now names the keeper's supplier: its popup (the card's Change) opens on Other Supplier,
        // the pick shown (the-supplier-popup-has-my-supplier-and-other-supplier-tabs, *opens on*).
        const c = "restock-all-supplier-change";
        await other.getByTestId(`${c}-trigger`).click();
        await expect(other.getByTestId(`${c}-dialog`)).toBeVisible();
        await expect(other.getByTestId(`${c}-tab-others`)).toHaveAttribute("aria-selected", "true");
        await expect(other.getByTestId(`${c}-tab-mine`)).toHaveAttribute("aria-selected", "false");
        await expect(other.getByTestId(`${c}-search`)).toHaveAttribute("placeholder", "Search other teams' suppliers");
        await expect(other.getByTestId(`${c}-picked`)).toContainText(name);

        // Nothing typed: My Supplier counts the other team's one supplier, Other Supplier every other team's.
        await expect(other.getByTestId(`${c}-tab-mine-count`)).toHaveText("1");
        await expect(other.getByTestId(`${c}-tab-others-count`)).toHaveText(/^[1-9]\d*$/);

        // A search narrows both counts: the keeper's supplier is its one match, under Other Supplier.
        await other.getByTestId(`${c}-search`).fill(name);
        await expect(other.getByTestId(`${c}-tab-mine-count`)).toHaveText("0");
        await expect(other.getByTestId(`${c}-tab-others-count`)).toHaveText("1");
        await expect(other.getByTestId(`${c}-supplier-${id}`)).toHaveAttribute("data-state", "checked");

        // My Supplier: the term kept, nothing of the team's own matches it, and the pick stays picked.
        await other.getByTestId(`${c}-tab-mine`).click();
        await expect(other.getByTestId(`${c}-tab-mine`)).toHaveAttribute("aria-selected", "true");
        await expect(other.getByTestId(`${c}-search`)).toHaveValue(name);
        await expect(other.getByTestId(`${c}-search`)).toHaveAttribute("placeholder", "Search your team's suppliers");
        await expect(other.getByTestId(`${c}-empty`)).toHaveText("No supplier matches this search.");
        await expect(other.getByTestId(`${c}-create-supplier-help`)).toHaveCount(0);
        await expect(other.getByTestId(`${c}-supplier-${id}`)).toHaveCount(0);
        await expect(other.getByTestId(`${c}-picked`)).toContainText(name);
        await expect(other.getByTestId(`${c}-confirm`)).toBeEnabled();

        // The search cleared: the counts follow back.
        await other.getByTestId(`${c}-search`).fill("");
        await expect(other.getByTestId(`${c}-tab-mine-count`)).toHaveText("1");
        await expect(other.getByTestId(`${c}-tab-others-count`)).toHaveText(/^[1-9]\d*$/);
        await other.getByTestId(`${c}-cancel`).click();
        await expect(other.getByTestId(`${c}-dialog`)).toBeHidden();
        await expect(other.getByTestId("restock-all-supplier-shown")).toContainText(name);
      });
      await other.close();
    });
  }
});
