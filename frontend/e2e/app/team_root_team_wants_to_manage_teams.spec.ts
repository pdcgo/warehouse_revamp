import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { signIn } from "../session";

// Unique per run — the e2e hits a real, persistent database.
const SUFFIX = Date.now().toString().slice(-6);
const CODE = `E2E${SUFFIX}`.slice(0, 10);
const NAME = `E2E Team ${SUFFIX}`;

// A second team, whose Owner is made on the form — someone other than the person creating it.
const OWNED_CODE = `E2O${SUFFIX}`.slice(0, 10);
const OWNED_NAME = `E2E Owned ${SUFFIX}`;
const OWNER_USERNAME = `own${SUFFIX}`;
const OWNER_PASSWORD = "ownerpass123";

async function login(page: Page, username: string, password: string) {
  await signIn(page, username, password);
}

async function gotoTeams(page: Page) {
  await page.getByRole("link", { name: "Teams" }).click();
  await expect(page.getByTestId("teams-table")).toBeVisible();
}

test.describe.configure({ mode: "serial" });

test("CreateTeam: a new team appears in the list", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await gotoTeams(page);

  await page.getByTestId("open-create-team").click();
  await page.getByTestId("new-team-name").fill(NAME);
  await page.getByTestId("new-team-code").fill(CODE);
  await page.getByTestId("new-team-description").fill("created by e2e");

  // The form names the team's Owner (the-create-team-form-names-the-first-owner). Root names THEMSELVES here,
  // so the tests below can act in it as a member; the next test names somebody else.
  await page.getByTestId("new-team-owner").getByRole("combobox").fill(ROOT_USERNAME);
  await page.getByTestId(`user-select-option-${ROOT_USERNAME}`).click();
  await page.getByTestId("submit-create-team").click();

  await expect(page.getByTestId(`team-row-${CODE}`)).toBeVisible();
  await expect(page.getByTestId(`team-row-${CODE}`)).toContainText(NAME);
});

// #529 (each-service-declares-its-refusals-as-one-error-oneof): a code another team holds is refused TYPED — on the wire
// AlreadyExists + the server's English as before, plus ONE TeamServiceError detail whose case `codeTaken` names the
// code and its holder; the form says the case's own sentence (serviceError.team.codeTaken — the words Settings' *Kode
// tim* and Edit Team say for the same refusal), never the server's English. Nothing is created.
test("regression: CreateTeam with a code another team holds is refused — TeamServiceError.codeTaken names the holder", async ({
  page,
}) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await gotoTeams(page);

  await page.getByTestId("open-create-team").click();
  await page.getByTestId("new-team-name").fill(`${NAME} twin`);
  await page.getByTestId("new-team-code").fill(CODE);
  await page.getByTestId("new-team-owner").getByRole("combobox").fill(ROOT_USERNAME);
  await page.getByTestId(`user-select-option-${ROOT_USERNAME}`).click();
  const [refused] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/warehouse.team.v1.TeamService/TeamCreate")),
    page.getByTestId("submit-create-team").click(),
  ]);

  const body = (await refused.json()) as { code?: string; message?: string; details?: { type?: string; debug?: unknown }[] };
  expect(refused.status(), JSON.stringify(body)).toBe(409);
  expect(body.code).toBe("already_exists");
  expect(body.message).toBe(`team_code already exists — ${CODE} is ${NAME}'s code`);
  const details = (body.details ?? []).filter((d) => d.type === "warehouse.team.v1.TeamServiceError");
  expect(details, `one TeamServiceError detail — ${JSON.stringify(body)}`).toHaveLength(1);
  expect(details[0]!.debug, "its case is codeTaken, naming the code and its holder").toEqual({
    codeTaken: { teamCode: CODE, teamName: NAME },
  });

  await expect(page.getByTestId("create-team-error")).toHaveText(`${CODE} already exists — ${NAME} uses it.`);
  await expect(page.getByTestId("create-team-error")).not.toContainText("team_code already exists");
  // Nothing created: the code still names the one team.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(`team-row-${CODE}`)).toHaveCount(1);
  await expect(page.getByTestId(`team-row-${CODE}`)).toContainText(NAME);
  await expect(page.getByTestId("teams-table")).not.toContainText(`${NAME} twin`);
});

// the-pass-1-prototype-is-accepted: the person the form names — here made on the form itself — becomes the
// Owner, and the person who pressed Create is NOT made a member.
test("CreateTeam: an Owner made on the form owns the team, and the creator is not a member", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await gotoTeams(page);

  await page.getByTestId("open-create-team").click();
  await page.getByTestId("new-team-name").fill(OWNED_NAME);
  await page.getByTestId("new-team-code").fill(OWNED_CODE);

  await page.getByTestId("new-owner-create").click();
  await page.getByTestId("new-owner-username").fill(OWNER_USERNAME);
  await page.getByTestId("new-owner-password").fill(OWNER_PASSWORD);
  await page.getByTestId("new-owner-name").fill(`Owner ${SUFFIX}`);
  await page.getByTestId("submit-create-team").click();

  await expect(page.getByTestId(`team-row-${OWNED_CODE}`)).toBeVisible();

  await page.getByTestId(`open-team-${OWNED_CODE}`).click();
  await page.getByTestId("team-detail-tab-member").click();
  await expect(page.getByTestId(`member-row-${OWNER_USERNAME}`)).toBeVisible();
  await expect(page.getByTestId(`member-row-${ROOT_USERNAME}`)).toHaveCount(0);

  // The new Owner signs in to the team: it is their only membership, so it is their current team.
  await login(page, OWNER_USERNAME, OWNER_PASSWORD);
  await expect(page.getByTestId("team-switcher")).toContainText(OWNED_NAME);
});

test("EditTeam: rename sticks; type and code are untouched", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await gotoTeams(page);

  await page.getByTestId(`row-actions-team-${CODE}`).click();
  await page.getByTestId(`edit-team-${CODE}`).click();
  await page.getByTestId("edit-team-name").fill(`${NAME} renamed`);
  await page.getByTestId("submit-edit-team").click();

  const row = page.getByTestId(`team-row-${CODE}`);
  await expect(row).toContainText(`${NAME} renamed`);
  // Code is immutable — the row is still keyed by the same code.
  await expect(row).toContainText(CODE);
});

test("TeamInfo: the contact round-trips", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await gotoTeams(page);

  await page.getByTestId(`row-actions-team-${CODE}`).click();
  await page.getByTestId(`info-team-${CODE}`).click();
  await page.getByTestId("info-contact").fill("0812-0000");
  await page.getByTestId("submit-team-info").click();
  await expect(page.getByTestId("submit-team-info")).toBeHidden();

  // Reopen: the value must have persisted (TeamDetail returns it).
  await page.getByTestId(`row-actions-team-${CODE}`).click();
  await page.getByTestId(`info-team-${CODE}`).click();
  await expect(page.getByTestId("info-contact")).toHaveValue("0812-0000");
});

test("TeamDetail: the dedicated detail page shows the team and its members", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await gotoTeams(page);

  // Clicking the team opens its dedicated detail page (not a dialog).
  await page.getByTestId(`open-team-${CODE}`).click();
  await expect(page.getByTestId("team-detail-page")).toBeVisible();
  await expect(page.getByTestId("team-detail-page")).toContainText(`${NAME} renamed`);

  // Members live under the Member tab now (#89) — switch to it.
  await page.getByTestId("team-detail-tab-member").click();

  // The create form named root as the Owner, so root is a member of this team.
  await expect(page.getByTestId("team-detail-members")).toContainText(ROOT_USERNAME);

  // The member list is searchable: a non-matching query empties it, clearing it brings root back.
  await page.getByTestId("member-list-search").fill("zzz-no-such-member");
  await expect(page.getByTestId("team-detail-no-members")).toBeVisible();
  await page.getByTestId("member-list-search").fill("");
  await expect(page.getByTestId("team-detail-members")).toContainText(ROOT_USERNAME);

  // Back returns to the list.
  await page.getByTestId("team-detail-back").click();
  await expect(page.getByTestId("teams-table")).toBeVisible();
});

test("the root team cannot be deleted (no delete action offered)", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await gotoTeams(page);

  await expect(page.getByTestId("team-row-ROOT")).toBeVisible();
  // The super-admin scope is protected: the delete action is never rendered for it.
  await expect(page.getByTestId("delete-team-ROOT")).toHaveCount(0);
});

test("DeleteTeam: the team is gone", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await gotoTeams(page);

  await page.getByTestId(`row-actions-team-${CODE}`).click();
  await page.getByTestId(`delete-team-${CODE}`).click();
  await page.getByTestId("confirm-action").click();

  await expect(page.getByTestId(`team-row-${CODE}`)).toBeHidden();
});
