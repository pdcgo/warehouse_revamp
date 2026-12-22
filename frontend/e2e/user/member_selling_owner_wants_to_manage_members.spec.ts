import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { asRoot, signInAs } from "../shared/metric_ground";

// THE MEMBER PAGE'S `e2e` GIVENS, AS THE SELLING TEAM'S OWNER — docs/acceptances/user/member.md (backlog #474).
// One test.describe per given (its case in parentheses, the <li> items joined by ` · ` as acceptance_mark.py reads
// them — `User 1 's phone`, with the space the tag strip leaves), one test per given's `e2e` when, as its ONE role
// (selling:owner), and one test.step("then: …") per then, verbatim.
//
//   id  given                                              when                              then
//    1  add a person — User 1 has an account               Users ▸ Add Member                listed as Customer Service
//    4  add a person — nobody matches, create User 2       Users ▸ Add Member                listed as Customer Service
//    8  create User 3 with User 1's phone                  Users ▸ Add Member                refused (phone) · Find That Person
//   14  change role — User 1 is CS, found by search        Users ▸ Add Member                listed as Admin
//   18  change role — User 1 is CS                         Users ▸ Change Role on the row    listed as Admin
//   20  find — search the whole username                   Users ▸ Add Member                found: name, username, phone ending
//   22  find — search a fragment (`user`)                  Users ▸ Add Member                no one found
//   24  find — search the phone, typed the local way       Users ▸ Add Member                found
//
// Every RPC rule behind these thens (who may add whom, the history row, the switcher, search by whole handle, the
// phone rule) is pinned per role by revamp_dev's Go tests (backend/cmd/app_development/member_acceptance_test.go —
// the `unittest` givens 2–35) and the drawing rules by the AddMemberDialog / Users page stories (the `frontend`
// givens). What a check here adds is the whole wire: the screen sends what is typed and draws what the server answers.
//
// THE GROUND — the doc's `## seed`, only what a then reads, each test in a team of its own: `Selling 1` (named so)
// owned by a person made teamless first (so it is the only team they sign into), and `User 1` (`User 1` by name).
// Usernames, emails and phones are unique across accounts, so each carries the run's SUFFIX and the test's number:
// username `user1<SUFFIX><n>` (searched whole — the given's `search: user1`), the phone's middle four digits
// `<last 3 of SUFFIX><n>` (its ending — 1234, 7890 — kept as the doc writes it).
//
// Business: owner-root-and-administrator-add-members · a-member-is-found-in-a-search-popup ·
// managers-search-by-exact-username-phone-or-email · a-result-shows-the-phones-last-four-digits ·
// an-existing-member-gets-change-role · a-phone-or-email-belongs-to-one-account (docs/business/user/context_decision.md).

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2epassword1";

// The selling team's roles, as the proto numbers them (role-select-option-<n>) and as the screen labels them.
const CS = { value: 5, label: "Customer Service", proto: "ROLE_SELLING_CS" } as const;
const ADMIN = { value: 4, label: "Team Admin" } as const;

/** A phone's middle four digits for test `n` — unique in the run. */
const mid = (n: number) => `${SUFFIX.slice(-3)}${n}`;

type Ground = { teamId: string; owner: string };

/** `Selling 1`, owned by a person of its own (teamless first, then named its Owner). */
async function sellingOne(n: number): Promise<Ground> {
  const owner = `mbown${SUFFIX}${n}`;
  const { user } = await asRoot<{ user: { id: string } }>("user.v1.UserService/CreateUser", {
    teamId: 0,
    username: owner,
    password: PASSWORD,
    name: "Selling 1 Owner",
  });
  const { team } = await asRoot<{ team: { id: string } }>("team.v1.TeamService/TeamCreate", {
    name: "Selling 1",
    teamCode: `MB${SUFFIX}${n}`,
    type: "TEAM_TYPE_SELLING",
    ownerUserId: user.id,
  });

  return { teamId: team.id, owner };
}

/** `User 1` — in no team, or in `inTeam` as Customer Service. Returns the username. */
async function userOne(n: number, opts: { inTeam?: string; email?: string; phone?: string } = {}): Promise<string> {
  const username = `user1${SUFFIX}${n}`;
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: opts.inTeam ?? 0,
    username,
    password: PASSWORD,
    name: "User 1",
    email: opts.email ?? "",
    phoneNumber: opts.phone ?? "",
    ...(opts.inTeam ? { role: CS.proto } : {}),
  });

  return username;
}

/** The Owner, signed in, in `Selling 1`. */
async function asOwner(page: Page, g: Ground) {
  await signInAs(page, g.owner, PASSWORD, g.teamId);
  await page.goto("/");
  await expect(page.getByTestId("current-user")).toHaveText(g.owner);
  await expect(page.getByTestId("team-switcher")).toContainText("Selling 1");
}

/** open menu Users — the sidebar's link; the page opens on My Team User. */
async function openUsers(page: Page) {
  await page.getByTestId("sidebar").locator('a[href="/users"]').click();
  await expect(page.getByTestId("users-table")).toBeVisible();
  await expect(page.getByTestId("users-tab-team")).toHaveAttribute("aria-selected", "true");
}

/** action: Add Member — the popup, with `term` typed into its search. */
async function addMember(page: Page, term: string): Promise<Locator> {
  await page.getByTestId("open-add-member").click();
  const dialog = page.getByTestId("add-member-dialog");
  await expect(dialog).toBeVisible();
  await page.getByTestId("add-member-search").fill(term);

  return dialog;
}

/** Picks a role in the RoleSelect inside `scope` (the popup or the Change Role dialog); the field then reads it.
 *  The list is opened from its toggle: the field often already reads the role (a selling Owner's picker starts on
 *  Customer Service, and a CS member's Change Role offers Admin alone), and typing the same text again opens nothing. */
async function pickRole(page: Page, scope: Locator, role: { value: number; label: string }) {
  const field = scope.getByTestId("role-select");
  await field.getByRole("button", { name: /toggle/i }).click();
  const option = page.getByTestId(`role-select-option-${role.value}`);
  await expect(option).toBeVisible();
  await option.click();
  await expect(field.locator("input")).toHaveValue(role.label);
}

/** The member's row in My Team User reads `label` — on the screen the write refreshed, and again after a reload. */
async function listedAs(page: Page, username: string, label: string) {
  await expect(page.getByTestId("users-tab-team")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId(`role-${username}`)).toHaveText(label);

  await page.reload();
  await expect(page.getByTestId("users-tab-team")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId(`role-${username}`)).toHaveText(label);
}

// ── add member ─────────────────────────────────────────────────────────────────────────────────────────────────────

test.describe("selling:owner wants to add a person to the team (User 1 has an account, not in the team · search: user1 · role: customer service)", () => {
  test("selling:owner open menu Users · action: Add Member (User 1 has an account, not in the team · search: user1 · role: customer service)", async ({ page }) => {
    const g = await sellingOne(1);
    const user1 = await userOne(1);

    await asOwner(page, g);
    await openUsers(page);
    await expect(page.getByTestId(`user-row-${user1}`)).toHaveCount(0);

    const dialog = await addMember(page, user1);
    await page.getByTestId(`add-member-result-${user1}`).click();
    await expect(page.getByTestId("add-member-picked")).toContainText(user1);
    await pickRole(page, dialog, CS);
    await page.getByTestId("submit-add-member").click();
    await expect(dialog).toBeHidden();

    await test.step("then: User 1 listed in My Team User as Customer Service", async () => {
      await listedAs(page, user1, CS.label);
    });
  });
});

test.describe("selling:owner wants to add a person to the team (nobody matches search: user2 · username: user2 · name: User 2 · phone: 0812 3456 7890 · role: customer service)", () => {
  test("selling:owner open menu Users · action: Add Member (nobody matches search: user2 · username: user2 · name: User 2 · phone: 0812 3456 7890 · role: customer service)", async ({ page }) => {
    const g = await sellingOne(2);
    const user2 = `user2${SUFFIX}2`;

    await asOwner(page, g);
    await openUsers(page);

    const dialog = await addMember(page, user2);
    await expect(page.getByTestId("add-member-no-match")).toBeVisible();
    await page.getByTestId("add-member-create").click();
    await expect(page.getByTestId("add-member-new-username")).toHaveValue(user2);
    await page.getByTestId("add-member-new-password").fill(PASSWORD);
    await page.getByTestId("add-member-new-name").fill("User 2");
    await page.getByTestId("add-member-new-phone").fill(`0812 ${mid(2)} 7890`);
    await pickRole(page, dialog, CS);
    await page.getByTestId("submit-add-member").click();
    await expect(dialog).toBeHidden();

    await test.step("then: User 2 listed in My Team User as Customer Service", async () => {
      await listedAs(page, user2, CS.label);
      await expect(page.getByTestId(`user-row-${user2}`)).toContainText("User 2");
    });
  });
});

test.describe("selling:owner wants to add a person to the team (nobody matches search: user3 · username: user3 · name: User 3 · phone: 0812 3456 7890 · User 1 's phone is +62 812 3456 7890 · role: customer service)", () => {
  test("selling:owner open menu Users · action: Add Member (nobody matches search: user3 · username: user3 · name: User 3 · phone: 0812 3456 7890 · User 1 's phone is +62 812 3456 7890 · role: customer service)", async ({ page }) => {
    const g = await sellingOne(3);
    // User 1 holds the number stored the international way; the Owner types it the local way.
    const user1 = await userOne(3, { phone: `+62 812 ${mid(3)} 7890` });
    const user3 = `user3${SUFFIX}3`;

    await asOwner(page, g);
    await openUsers(page);

    const dialog = await addMember(page, user3);
    await expect(page.getByTestId("add-member-no-match")).toBeVisible();
    await page.getByTestId("add-member-create").click();
    await expect(page.getByTestId("add-member-new-username")).toHaveValue(user3);
    await page.getByTestId("add-member-new-password").fill(PASSWORD);
    await page.getByTestId("add-member-new-name").fill("User 3");
    await page.getByTestId("add-member-new-phone").fill(`0812 ${mid(3)} 7890`);
    await pickRole(page, dialog, CS);
    const [refused] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/warehouse.user.v1.UserService/CreateUser")),
      page.getByTestId("submit-add-member").click(),
    ]);

    await test.step("then: cannot create, message says the phone is another account's", async () => {
      // Since #529 (each-service-declares-its-refusals-as-one-error-oneof) the popup says the TYPED case's sentence
      // (serviceError.user.phoneTaken), never the server's English.
      await expect(page.getByTestId("add-member-error")).toHaveText(
        "This phone number is already another account's — add that person instead.",
      );
      await expect(page.getByTestId("add-member-error")).not.toContainText("that phone number");
      // Still on Create, nothing made: no User 3 account anywhere (Root searches by part).
      await expect(page.getByTestId("add-member-new-username")).toHaveValue(user3);
      const found = await asRoot<{ users?: { username: string }[] }>("user.v1.UserService/SearchUser", {
        q: user3,
        limit: 20,
        teamId: 0,
      });
      expect((found.users ?? []).map((u) => u.username)).not.toContain(user3);
    });

    await test.step("then: Find That Person finds User 1", async () => {
      await page.getByTestId("add-member-find-taken").click();
      await expect(page.getByTestId(`add-member-result-${user1}`)).toBeVisible();
      await expect(page.getByTestId(`add-member-result-${user1}`)).toContainText("User 1");
    });

    await test.step("regression: CreateUser's refusal carries UserServiceError.phoneTaken — the case Find That Person reads", async () => {
      const body = (await refused.json()) as { code?: string; message?: string; details?: { type?: string; debug?: unknown }[] };
      expect(refused.status(), JSON.stringify(body)).toBe(409);
      expect(body.code).toBe("already_exists");
      expect(String(body.message)).toContain("that phone number is already another account's");
      const details = (body.details ?? []).filter((d) => d.type === "warehouse.user.v1.UserServiceError");
      expect(details, `one UserServiceError detail — ${JSON.stringify(body)}`).toHaveLength(1);
      expect(details[0]!.debug, "its case is phoneTaken").toEqual({ phoneTaken: {} });
    });
  });
});

// ── change role ────────────────────────────────────────────────────────────────────────────────────────────────────

test.describe("selling:owner wants to change a member's role (User 1 in the team as Customer Service · search: user1 · role: admin)", () => {
  test("selling:owner open menu Users · action: Add Member (User 1 in the team as Customer Service · search: user1 · role: admin)", async ({ page }) => {
    const g = await sellingOne(4);
    const user1 = await userOne(4, { inTeam: g.teamId });

    await asOwner(page, g);
    await openUsers(page);
    await expect(page.getByTestId(`role-${user1}`)).toHaveText(CS.label);

    const dialog = await addMember(page, user1);
    await page.getByTestId(`add-member-result-${user1}`).click();
    await expect(page.getByTestId("add-member-current-role")).toContainText(`Already in this team as ${CS.label}.`);
    await pickRole(page, dialog, ADMIN);
    await expect(page.getByTestId("submit-add-member")).toHaveText("Change Role");
    await page.getByTestId("submit-add-member").click();
    await expect(dialog).toBeHidden();

    await test.step("then: User 1 listed in My Team User as Admin", async () => {
      await listedAs(page, user1, ADMIN.label);
    });
  });
});

test.describe("selling:owner wants to change a member's role (User 1 in the team as Customer Service · role: admin)", () => {
  test("selling:owner open menu Users · action: Change Role on User 1's row (User 1 in the team as Customer Service · role: admin)", async ({ page }) => {
    const g = await sellingOne(5);
    const user1 = await userOne(5, { inTeam: g.teamId });

    await asOwner(page, g);
    await openUsers(page);
    await expect(page.getByTestId(`role-${user1}`)).toHaveText(CS.label);

    await page.getByTestId(`row-actions-${user1}`).click();
    await page.getByTestId(`change-role-${user1}`).click();
    const dialog = page.getByTestId("change-role-dialog");
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId("change-role-current")).toContainText(CS.label);
    await pickRole(page, dialog, ADMIN);
    await page.getByTestId("submit-change-role").click();
    await expect(dialog).toBeHidden();

    await test.step("then: User 1 listed in My Team User as Admin", async () => {
      await listedAs(page, user1, ADMIN.label);
    });
  });
});

// ── find a person ──────────────────────────────────────────────────────────────────────────────────────────────────

/** `User 1` for a find given: in no team, with its email and phone (+62 813 <mid> 1234). */
const findable = (n: number) => userOne(n, { email: `user1${SUFFIX}${n}@mail.com`, phone: `+62 813 ${mid(n)} 1234` });

test.describe("selling:owner wants to find a person to add (User 1 has an account, not in the team · email: user1@mail.com · phone: +62 813 7700 1234 · search: user1)", () => {
  test("selling:owner open menu Users · action: Add Member (User 1 has an account, not in the team · email: user1@mail.com · phone: +62 813 7700 1234 · search: user1)", async ({ page }) => {
    const g = await sellingOne(6);
    const user1 = await findable(6);

    await asOwner(page, g);
    await openUsers(page);
    await addMember(page, user1);

    await test.step("then: User 1 found, showing name, username and phone ending 1234", async () => {
      const row = page.getByTestId(`add-member-result-${user1}`);
      await expect(row).toBeVisible();
      await expect(page.locator('[data-testid^="add-member-result-"]')).toHaveCount(1);
      await expect(row).toContainText("User 1");
      await expect(row).toContainText(`@${user1}`);
      await expect(row).toContainText("phone ending 1234");
    });
  });
});

test.describe("selling:owner wants to find a person to add (User 1 has an account, not in the team · email: user1@mail.com · phone: +62 813 7700 1234 · search: user)", () => {
  test("selling:owner open menu Users · action: Add Member (User 1 has an account, not in the team · email: user1@mail.com · phone: +62 813 7700 1234 · search: user)", async ({ page }) => {
    const g = await sellingOne(7);
    const user1 = await findable(7);

    await asOwner(page, g);
    await openUsers(page);
    // A fragment of User 1's username: an Owner types a whole handle, and a part is a browse.
    expect(user1.startsWith("user")).toBe(true);
    await addMember(page, "user");

    await test.step("then: no one found", async () => {
      await expect(page.getByTestId("add-member-no-match")).toBeVisible();
      await expect(page.getByTestId("add-member-no-match")).toContainText("“user”");
      await expect(page.locator('[data-testid^="add-member-result-"]')).toHaveCount(0);
    });
  });
});

test.describe("selling:owner wants to find a person to add (User 1 has an account, not in the team · email: user1@mail.com · phone: +62 813 7700 1234 · search: 0813 7700 1234)", () => {
  test("selling:owner open menu Users · action: Add Member (User 1 has an account, not in the team · email: user1@mail.com · phone: +62 813 7700 1234 · search: 0813 7700 1234)", async ({ page }) => {
    const g = await sellingOne(8);
    const user1 = await findable(8);

    await asOwner(page, g);
    await openUsers(page);
    // The number User 1 holds as +62 813 …, typed the local way.
    await addMember(page, `0813 ${mid(8)} 1234`);

    await test.step("then: User 1 found", async () => {
      await expect(page.getByTestId(`add-member-result-${user1}`)).toBeVisible();
      await expect(page.locator('[data-testid^="add-member-result-"]')).toHaveCount(1);
    });
  });
});
