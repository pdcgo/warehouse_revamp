import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { createHash, randomBytes } from "node:crypto";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { SUFFIX } from "../shared/restock_helpers";
import { asRoot, call, login, signInAs } from "../shared/metric_ground";

// ── The Agen AI (MCP) app's page — #367, the MCP as a built-in app, live ─────────────────────────────────────────────
//
// Decisions: docs/business/apps/context_decision.md#the-mcp-is-a-built-in-app (the feature: the MCP is a BUILT-IN app in
// Aplikasi — no file, no versions, made by app_service's migration under the key `mcp`, shown to Root · Selling ·
// Warehouse; its page is where a person connects an agent and manages their own; Profile loses its Agen AI, Settings
// keeps its own) and #the-mcp-app-prototype-is-accepted (the owner's accept of #366's pictures — THE spec of the live
// build): the page's header as any app's (the Bot glyph while it has no icon); **Hubungkan Agen** in Versi Terbaru's
// place — the hint, `<API>/mcp`, **Salin** (✓ Tersalin only when the browser took it); **Agen Saya** — Profile's list
// moved whole (each agent with the team it reads, Cabut asking first, its empty state pointing at the URL); **Cara
// Pakai** — the migration's guide; Root gets a plain **Ubah** alone (no Unggah Versi, no ⋯, no Hapus); CS and staff while
// the team's switch is off read *Pemilik tim belum mengizinkan CS dan staf menghubungkan agen* in place of the URL and
// Salin; on a phone one column — Hubungkan Agen, Agen Saya, Cara Pakai. ⚠ the build's: `/apps/mcp` finds the app by its
// key and replaces the address with `/apps/<id>`; Settings › Agen AI's hint ends with **Cara menghubungkan** → there.
//
// NO ACCEPTANCE ROWS (docs/acceptances has no apps folder; `grep "Agen AI (MCP)"` → none): the thens are the accept's
// rows (pictures 06, 10–13, 16–23, 32–33 of D:/hermes/profiles/revamp_dev/accepts/366/), written as plain steps. The
// LIST row (01–05) is app_aplikasi_page_wants_to_publish_and_download's; /profile without Agen AI (30, 31) is
// profile_wants_to_edit's. Not here: a team type Root unticked → /apps/mcp not found (it would edit the one built-in app
// every spec of the worker reads — the page's story pins it), Root's Ubah SAVED (same reason: opened and closed only).
//
// The screen is English (the e2e's default language): *Hubungkan Agen* is "Connect an Agent", *Salin* / *Tersalin*
// "Copy" / "Copied", *Agen Saya* "My Agents", *Cara Pakai* "How to Use", *Cabut* "Revoke", *Cara menghubungkan* "How to
// connect". The app's own name, description and guide are the migration's Indonesian text.
//
// ⚠ THE APP IS GLOBAL within a worker's database and every spec of the worker may read it: this spec never changes it.
// An agent is connected the way an agent's OAuth does it (RFC 7591 registration → AgentConnect with PKCE → the token
// exchange), from the runner, as the person — there is no other door that makes one.
//
// GROUND (beforeAll, root from the runner): a selling team with its Admin and its CS, a warehouse team with its staff —
// the teams the spec's own, so turning the agent switch on touches no other spec.

const PASSWORD = "e2e-agen-ai-367";
const ROOT_TEAM = "1";
const APP = "app.v1.AppService";
const AGENT = "user.v1.AgentService";

const MCP_NAME = "Agen AI (MCP)";
const MCP_DESCRIPTION = "Hubungkan ChatGPT atau Claude ke data tim — agen hanya membaca.";
const MCP_URL = `${API_URL}/mcp`;
const NOT_ALLOWED = "The team's owner has not allowed CS and staff to connect agents yet";
const EMPTY_HINT = "Copy the URL and add it in ChatGPT or Claude — the agent shows here.";

/** Where the agent says it lives — https, as a real one's (the registration refuses anything else off this machine). */
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";

interface Person {
  username: string;
  team: string;
  token: string;
}
const ground = {
  selling: "",
  sellingName: `E2E Mcp Selling ${SUFFIX}`,
  warehouse: "",
  people: {} as Record<"admin" | "cs" | "staff", Person>,
};

// ── the API (Connect JSON and the OAuth endpoints, from the runner) ───────────────────────────────────────────────────

let mcpId = "";
/** The built-in Agen AI (MCP)'s id — found by its KEY, as the screens find it (never by its name or id). */
async function mcpAppId(): Promise<string> {
  if (mcpId === "") {
    const res = await asRoot(`${APP}/AppList`, { teamId: ROOT_TEAM, q: "Agen AI", page: { page: 1, limit: 20 } });
    const mcp = ((res.items ?? []) as Record<string, any>[]).find((a) => a.key === "mcp");
    expect(mcp, "the built-in MCP app").toBeDefined();
    mcpId = String(mcp!.id);
  }

  return mcpId;
}

async function team(type: string, name: string, teamCode: string): Promise<string> {
  return String((await asRoot("team.v1.TeamService/TeamCreate", { type, name, teamCode, ownerUserId: ROOT_USER_ID })).team.id);
}

async function person(teamId: string, key: string, role: string): Promise<Person> {
  const username = `e2emcp${key}${SUFFIX}`; // lowercase letters and digits only
  await asRoot("user.v1.UserService/CreateUser", { teamId, username, password: PASSWORD, name: `Mcp ${key} ${SUFFIX}`, role });

  return { username, team: teamId, token: await login(username, PASSWORD) };
}

/**
 * An agent connected for `who`, reading `who`'s team, named `name` — as an agent's OAuth makes one: the agent registers
 * itself (RFC 7591), the person allows it (AgentConnect, the connect page's call, with the agent's PKCE challenge), and the
 * agent trades the one-time code for its credential (the token exchange) — the connection exists from there.
 */
async function connectAgent(who: Person, name: string): Promise<void> {
  const registered = await fetch(`${API_URL}/oauth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_name: "Claude", redirect_uris: [REDIRECT] }),
  });
  const registration = await registered.text();
  expect(registered.status, `the agent's registration ${registration}`).toBe(201);
  const clientId = String(JSON.parse(registration).client_id);

  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const allowed = await call<{ redirectUrl: string }>(who.token, `${AGENT}/AgentConnect`, {
    clientId,
    redirectUri: REDIRECT,
    codeChallenge: challenge,
    codeChallengeMethod: "S256",
    state: `e2e-${SUFFIX}`,
    teamId: who.team,
    name,
  });
  const code = new URL(allowed.redirectUrl).searchParams.get("code") ?? "";
  expect(code, "the one-time code on the redirect").not.toBe("");

  const traded = await fetch(`${API_URL}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: clientId, redirect_uri: REDIRECT, code_verifier: verifier }).toString(),
  });
  const answer = await traded.text();
  expect(traded.status, `the token exchange ${traded.status === 200 ? "" : answer}`).toBe(200);
}

// ── the screens ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** A member of the ground, signed in, standing in its one team. */
const asMember = (page: Page, who: Person) => signInAs(page, who.username, PASSWORD, who.team);

/** The Agen AI (MCP)'s page is open at its own address and drawn as the connector's. */
async function expectConnectorPage(page: Page, id: string) {
  await expect(page).toHaveURL(new RegExp(`/apps/${id}$`));
  await expect(page.getByTestId("app-detail-page")).toHaveAttribute("data-state", "shown");
  await expect(page.getByTestId("app-detail-name")).toHaveText(MCP_NAME);
  await expect(page.getByTestId("app-detail-page").locator('[data-kind="connector"]')).toBeVisible();
}

/** The person's own agent named `name` in My Agents — its row; its id is the row's test id's tail. */
async function agentRow(page: Page, name: string): Promise<{ row: Locator; id: string }> {
  const label = page.getByTestId("app-detail-agents").locator('[data-testid^="agent-connection-name-"]', { hasText: name });
  await expect(label).toHaveCount(1);
  const id = String(await label.getAttribute("data-testid")).slice("agent-connection-name-".length);

  return { row: page.getByTestId(`agent-connection-${id}`), id };
}

test.describe("the Agen AI (MCP) app's page — connect an agent, my agents, the guide (#367)", () => {
  test.describe.configure({ timeout: 90_000 });

  test.beforeAll(async () => {
    test.setTimeout(120_000);

    ground.selling = await team("TEAM_TYPE_SELLING", ground.sellingName, `MCS${SUFFIX}`);
    ground.warehouse = await team("TEAM_TYPE_WAREHOUSE", `E2E Mcp Warehouse ${SUFFIX}`, `MCW${SUFFIX}`);
    ground.people = {
      admin: await person(ground.selling, "adm", "ROLE_SELLING_ADMIN"),
      cs: await person(ground.selling, "cs", "ROLE_SELLING_CS"),
      staff: await person(ground.warehouse, "wh", "ROLE_WAREHOUSE_STAFF"),
    };
  });

  test.describe("Root", () => {
    test.use({ permissions: ["clipboard-read", "clipboard-write"] });

    test("/apps/mcp opens its page: the Bot glyph, Connect an Agent with the URL and Copy, How to Use, Edit alone; a phone stacks it", async ({
      page,
    }) => {
      const mcp = await mcpAppId();
      await signInAs(page, ROOT_USERNAME, ROOT_PASSWORD, ROOT_TEAM);

      await test.step("/apps/mcp finds the app by its key and replaces the address with /apps/<id>", async () => {
        await page.goto("/apps");
        await expect(page.getByTestId("apps-page")).toBeVisible();
        await page.goto("/apps/mcp");
        await expectConnectorPage(page, mcp);
        // Replaced, not pushed: Back goes where the link was, never to /apps/mcp again.
        await page.goBack();
        await expect(page).toHaveURL(/\/apps$/);
        await page.goForward();
        await expectConnectorPage(page, mcp);
      });

      await test.step("the header as any app's: the Bot glyph, its name, its description, shown to Root · Selling · Warehouse", async () => {
        await expect(page.getByTestId("app-detail-icon")).toHaveAttribute("data-kind", "glyph");
        await expect(page.getByTestId("app-detail-description")).toHaveText(MCP_DESCRIPTION);
        for (const word of ["root", "selling", "warehouse"]) {
          await expect(page.getByTestId(`app-detail-show-to-${word}`)).toBeVisible();
        }
      });

      await test.step("Connect an Agent stands in Latest Version's place: the MCP URL and Copy — no version, no Unduh, no history", async () => {
        const card = page.getByTestId("app-detail-connect");
        await expect(card).toHaveAttribute("data-state", "allowed");
        await expect(card).toContainText("Connect an Agent");
        await expect(page.getByTestId("app-detail-mcp-url")).toHaveText(MCP_URL);
        await expect(page.getByTestId("app-detail-copy")).toHaveText("Copy");
        await expect(page.getByTestId("app-detail-latest")).toHaveCount(0);
        await expect(page.getByTestId("app-detail-no-version")).toHaveCount(0);
        await expect(page.getByTestId("app-detail-download")).toHaveCount(0);
        await expect(page.getByTestId("app-detail-history")).toHaveCount(0);
      });

      await test.step("Copy puts the URL on the clipboard and says Copied", async () => {
        await page.getByTestId("app-detail-copy").click();
        await expect(page.getByTestId("app-detail-copy")).toHaveAttribute("data-state", "copied");
        await expect(page.getByTestId("app-detail-copy")).toHaveText("Copied");
        await expect(page.getByTestId("app-detail-copy-failed")).toHaveCount(0);
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(MCP_URL);
      });

      await test.step("My Agents and How to Use: the migration's guide names ChatGPT's and Claude's steps", async () => {
        await expect(page.getByTestId("app-detail-agents")).toContainText("My Agents");
        await expect(page.getByTestId("app-detail-usage")).toContainText("How to Use");
        await expect(page.getByTestId("app-detail-usage-body")).toContainText("ChatGPT");
        await expect(page.getByTestId("app-detail-usage-body")).toContainText("Claude");
      });

      await test.step("Root's actions: Edit alone — no Upload Version, no ⋯, no Delete", async () => {
        await expect(page.getByTestId("app-detail-page")).toHaveAttribute("data-manages", "");
        await expect(page.getByTestId("app-detail-edit")).toBeVisible();
        await expect(page.getByTestId("app-detail-upload")).toHaveCount(0);
        await expect(page.getByTestId("app-detail-actions")).toHaveCount(0);
        await expect(page.getByTestId("app-detail-menu-delete")).toHaveCount(0);
      });

      await test.step("Edit opens the app's form — its name, the Bot symbol for its icon — and closes unchanged", async () => {
        await page.getByTestId("app-detail-edit").click();
        const form = page.getByTestId("app-form");
        await expect(form).toBeVisible();
        await expect(form.getByTestId("app-form-name")).toHaveValue(MCP_NAME);
        await expect(form.getByTestId("app-form-icon-preview")).toHaveAttribute("data-kind", "glyph");
        await expect(form.getByTestId("app-form-icon-caption")).toHaveText("No icon — the Bot symbol shows");
        await form.getByTestId("app-form-close").click();
        await expect(form).toHaveCount(0);
        await expect(page.getByTestId("app-detail-name")).toHaveText(MCP_NAME);
      });

      await test.step("on a phone one column: Connect an Agent, then My Agents, then How to Use", async () => {
        await page.setViewportSize({ width: 390, height: 844 });
        await expectConnectorPage(page, mcp);
        const top = async (id: string) => (await page.getByTestId(id).boundingBox())?.y ?? Number.NaN;
        const connect = await top("app-detail-connect");
        const agents = await top("app-detail-agents");
        const usage = await top("app-detail-usage");
        expect(connect, "Connect an Agent above My Agents").toBeLessThan(agents);
        expect(agents, "My Agents above How to Use").toBeLessThan(usage);
        await expect(page.getByTestId("app-detail-mcp-url")).toHaveText(MCP_URL);
      });
    });

    test("Settings › AI Agents: its hint ends with How to connect, which opens the Agen AI (MCP) page", async ({ page }) => {
      const mcp = await mcpAppId();
      await signInAs(page, ROOT_USERNAME, ROOT_PASSWORD, ROOT_TEAM);
      await page.goto("/settings");

      const link = page.getByTestId("settings-agents").getByTestId("settings-agents-connect-link");
      await expect(link).toHaveText("How to connect");
      await link.click();
      await expectConnectorPage(page, mcp);
      await expect(page.getByTestId("app-detail-connect")).toHaveAttribute("data-state", "allowed");
    });
  });

  test("CS and staff: with the owner's switch off the page says why in place of the URL; switched on, the URL and Copy", async ({
    page,
    browser,
  }) => {
    const mcp = await mcpAppId();

    for (const who of [ground.people.cs, ground.people.staff]) {
      const tab = who === ground.people.cs ? page : await browser.newPage();
      await asMember(tab, who);

      await test.step(`${who.username}: Detail on the first row of Aplikasi opens the page`, async () => {
        await tab.goto("/apps");
        await expect(tab.getByTestId("apps-page")).toBeVisible();
        await tab.getByTestId(`apps-detail-${mcp}`).click();
        await expectConnectorPage(tab, mcp);
      });

      await test.step(`${who.username}, the switch off: the owner's line in place of the URL and Copy; My Agents and the guide stay`, async () => {
        await expect(tab.getByTestId("app-detail-connect")).toHaveAttribute("data-state", "not-allowed");
        await expect(tab.getByTestId("app-detail-connect-not-allowed")).toHaveText(NOT_ALLOWED);
        await expect(tab.getByTestId("app-detail-mcp-url")).toHaveCount(0);
        await expect(tab.getByTestId("app-detail-copy")).toHaveCount(0);
        // No hint to copy a URL this person is not given.
        await expect(tab.getByTestId("app-detail-agents-empty")).toBeVisible();
        await expect(tab.getByTestId("app-detail-agents-empty")).not.toContainText(EMPTY_HINT);
        await expect(tab.getByTestId("app-detail-usage-body")).toContainText("ChatGPT");
        // A member: no Edit, no ticks.
        await expect(tab.getByTestId("app-detail-edit")).toHaveCount(0);
        await expect(tab.getByTestId("app-detail-show-to")).toHaveCount(0);
      });

      await test.step(`${who.username}, the owner turns the switch on: the URL and Copy, and the empty list points at it`, async () => {
        await asRoot(`${AGENT}/TeamAgentPolicySet`, { teamId: who.team, membersMayConnect: true });
        await tab.reload();
        await expectConnectorPage(tab, mcp);
        await expect(tab.getByTestId("app-detail-connect")).toHaveAttribute("data-state", "allowed");
        await expect(tab.getByTestId("app-detail-mcp-url")).toHaveText(MCP_URL);
        await expect(tab.getByTestId("app-detail-copy")).toBeVisible();
        await expect(tab.getByTestId("app-detail-connect-not-allowed")).toHaveCount(0);
        await expect(tab.getByTestId("app-detail-agents-empty")).toContainText(EMPTY_HINT);
      });

      if (tab !== page) await tab.close();
    }
  });

  test("My Agents: an agent connected through the OAuth lists with the team it reads; Revoke asks first, and the list is empty again", async ({
    page,
  }) => {
    const mcp = await mcpAppId();
    const admin = ground.people.admin;
    const name = `E2E Claude ${SUFFIX}`;

    await asMember(page, admin);
    await page.goto(`/apps/${mcp}`);
    await expectConnectorPage(page, mcp);

    await test.step("with none: No agent connected, and the hint points at the URL", async () => {
      // The selling Admin connects without the owner's switch (the-owner-decides-who-connects-an-agent).
      await expect(page.getByTestId("app-detail-connect")).toHaveAttribute("data-state", "allowed");
      await expect(page.getByTestId("app-detail-agents-empty")).toContainText("No agent connected");
      await expect(page.getByTestId("app-detail-agents-empty")).toContainText(EMPTY_HINT);
    });

    await test.step("an agent connected through the OAuth lists by its name, with the team it reads", async () => {
      await connectAgent(admin, name);
      await page.reload();
      await expectConnectorPage(page, mcp);
      const { row, id } = await agentRow(page, name);
      await expect(row).toBeVisible();
      await expect(page.getByTestId(`agent-connection-context-${id}`)).toHaveText(ground.sellingName);
      await expect(page.getByTestId("app-detail-agents-empty")).toHaveCount(0);
      // One agent fits page 1: the pager steps aside.
      await expect(page.getByTestId("app-detail-agents-pager")).toHaveCount(0);
    });

    await test.step("Revoke asks first, naming the agent; confirmed, the row goes and the list is empty — after a reload too", async () => {
      const { id } = await agentRow(page, name);
      await page.getByTestId(`agent-revoke-${id}`).click();
      const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog")).filter({ hasText: `Revoke ${name}?` });
      await expect(dialog).toBeVisible();
      await dialog.getByTestId("confirm-action").click();
      await expect(page.getByTestId(`agent-connection-${id}`)).toHaveCount(0);
      await expect(page.getByTestId("app-detail-agents-empty")).toBeVisible();

      await page.reload();
      await expectConnectorPage(page, mcp);
      await expect(page.getByTestId("app-detail-agents-empty")).toContainText("No agent connected");
      await expect(page.getByTestId(`agent-connection-${id}`)).toHaveCount(0);
    });
  });
});
