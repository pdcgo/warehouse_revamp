import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { listLanded } from "../shared/pickers";
import { SUFFIX, api, login } from "../shared/restock_helpers";

// ── selling:owner searches its drafts and filters them by shop (#376) — a regression, no acceptance row ──────────────
//
// Business rule: docs/technical/frontend/order_draft_decision.md#the-drafts-list-searches-and-filters-by-shop (owner B,
// 2026-12-11). /outbound/order-drafts gets the order list's search box and shop picker:
// - the search matches the marketplace's order number, the buyer's name, phone and Shopee username, the resi — and the
//   product titles on the draft's lines; any letter case, any part of the text (⚠ my spec rows of that decision);
// - a draft matching on two of its lines is ONE row and one in the total;
// - the shop filter is the team's shops, all by default;
// - both are kept in the address (`q`, `shop`), and the summary cards follow them;
// - nothing found → the list's no-match state, whose Clear Filters brings every row back.
// The scope never widens: a draft is its author's (OrderDraftList narrows to author_user_id), so a colleague's draft is
// never found by a search, even one its text matches. No docs/acceptances row names this search yet (the hand-off's
// *Acceptance thens: none*); the Go tests (order_draft_list_search_test.go) pin each column, the escaper and the short
// term, the stories (pages/order-drafts/stories/Filters) the page-1 reset and the phone sheet — this file proves the
// screen against the real server.
//
// GROUND (beforeAll): one selling team (root its owner) with shops A and B; its selling:owner and a selling:admin
// colleague, each granted on both shops. Every draft is pushed with its AUTHOR's own token, as the app pushes it:
//
//   D1  owner · shop A   ref ORD-KUNING-<S>-77 · buyer Budi Hartawan<S> · phone 0812<S>55 · username budi.merah<S>
//                        · resi JNT<S>HIJAU · TWO lines titled Kaos Zebra<S> Hitam / Putih
//   D2  owner · shop B   ref ORD-BIRU-<S>-1 · Celana Jeans
//   D3  owner · shop B   ref ORD-BIRU-<S>-2 · Topi Rajut
//   C1  admin · shop A   ref ORD-KUNING-<S>-88 · Kaos Zebra<S> Abu — matches D1's ref and title terms, never listed
//
// <S> is the run's SUFFIX, so every term is unique to this file's ground.
test.describe("selling:owner wants to search its drafts and filter them by shop (#376)", () => {
  test.describe.configure({ timeout: 150_000 });

  const PASSWORD = "e2e-draft-search-pass-1";
  const OWNER = { role: "ROLE_SELLING_OWNER", key: "own" } as const;
  const COLLEAGUE = { role: "ROLE_SELLING_ADMIN", key: "adm" } as const;
  const SERVICE = "selling.v1.OrderDraftService";
  const S = SUFFIX;

  const username = (key: string) => `e2eds${key}${S}`;
  const TEAM = `E2E Ds Seller ${S}`;
  const SHOP_A = `E2E Ds Shop A ${S}`;
  const SHOP_B = `E2E Ds Shop B ${S}`;

  // Each search: what it finds D1 by, and the term — in another letter case than stored, and a part of the text.
  const TERMS: [string, string][] = [
    ["order number", `kuning-${S}`], // ORD-KUNING-<S>-77 (C1's ORD-KUNING-<S>-88 matches too — the colleague's)
    ["buyer's name", `RTAWAN${S}`], // Budi Hartawan<S>
    ["buyer's phone", `${S}5`], // 0812<S>55
    ["buyer's username", `MERAH${S}`], // budi.merah<S>
    ["resi", `${S}hij`], // JNT<S>HIJAU
    ["product title on two lines", `ZEBRA${S}`], // Kaos Zebra<S> Hitam + Kaos Zebra<S> Putih (C1's Abu too)
  ];

  const ground = {
    team: "",
    shopA: "",
    shopB: "",
    d1: "",
    d2: "",
    d3: "",
    c1: "",
  };

  async function push(page: Page, body: Record<string, unknown>): Promise<string> {
    const res = await api(page, `${SERVICE}/OrderDraftPush`, { teamId: ground.team, source: "e2e-scraper", ...body });
    return String(res.draft.id);
  }

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    const root = await browser.newPage();
    await login(root, ROOT_USERNAME, ROOT_PASSWORD);

    ground.team = String(
      (
        await api(root, "team.v1.TeamService/TeamCreate", {
          name: TEAM,
          teamCode: `DSS${S}`,
          type: "TEAM_TYPE_SELLING",
          ownerUserId: ROOT_USER_ID,
        })
      ).team.id,
    );
    const users: Record<string, string> = {};
    for (const r of [OWNER, COLLEAGUE]) {
      const made = await api(root, "user.v1.UserService/CreateUser", {
        teamId: ground.team,
        username: username(r.key),
        password: PASSWORD,
        name: `Ds ${r.key} ${S}`,
        role: r.role,
      });
      users[r.key] = String(made.user.id);
    }
    for (const [k, name] of [
      ["A", SHOP_A],
      ["B", SHOP_B],
    ] as const) {
      const shop = String(
        (
          await api(root, "selling.v1.ShopService/ShopCreate", {
            teamId: ground.team,
            name,
            shopCode: `DS${k}${S}`,
            marketplace: "MARKETPLACE_SHOPEE",
          })
        ).shop.id,
      );
      // Root first — the first grant is the shop's primary CS; then the two people who push onto it.
      for (const userId of [ROOT_USER_ID, users[OWNER.key], users[COLLEAGUE.key]]) {
        await api(root, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.team, shopId: shop, userId });
      }
      if (k === "A") ground.shopA = shop;
      else ground.shopB = shop;
    }
    await root.close();

    // GIVEN — the owner's three drafts, pushed with its own login …
    const owner = await browser.newPage();
    await login(owner, username(OWNER.key), PASSWORD);
    ground.d1 = await push(owner, {
      externalId: `ORD-KUNING-${S}-77`,
      shopId: ground.shopA,
      customerName: `Budi Hartawan${S}`,
      customerPhone: `0812${S}55`,
      buyerUsername: `budi.merah${S}`,
      receiptCode: `JNT${S}HIJAU`,
      items: [
        { externalSku: "DS-1", externalName: `Kaos Zebra${S} Hitam`, quantity: 1, unitPrice: "50000" },
        { externalSku: "DS-2", externalName: `Kaos Zebra${S} Putih`, quantity: 2, unitPrice: "50000" },
      ],
    });
    ground.d2 = await push(owner, {
      externalId: `ORD-BIRU-${S}-1`,
      shopId: ground.shopB,
      customerName: "Siti",
      items: [{ externalSku: "DS-3", externalName: "Celana Jeans", quantity: 1, unitPrice: "120000" }],
    });
    ground.d3 = await push(owner, {
      externalId: `ORD-BIRU-${S}-2`,
      shopId: ground.shopB,
      customerName: "Rina",
      items: [{ externalSku: "DS-4", externalName: "Topi Rajut", quantity: 1, unitPrice: "35000" }],
    });
    await owner.close();

    // … and the colleague's one, whose ref and title the owner's terms match too.
    const colleague = await browser.newPage();
    await login(colleague, username(COLLEAGUE.key), PASSWORD);
    ground.c1 = await push(colleague, {
      externalId: `ORD-KUNING-${S}-88`,
      shopId: ground.shopA,
      customerName: "Andi",
      items: [{ externalSku: "DS-5", externalName: `Kaos Zebra${S} Abu`, quantity: 1, unitPrice: "50000" }],
    });
    await colleague.close();
  });

  async function signIn(page: Page) {
    await login(page, username(OWNER.key), PASSWORD);
    await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.team);
  }

  // Pick a shop in the bar's ShopSelect, CHECKED: the field must name the shop. Under a 6-worker load an option's click
  // can be taken while the list stays open and nothing is picked (the 12-10 / 12-11 shop-pick flakes, pickers.ts) —
  // so the pick is repeated until the field reads the shop.
  async function pickShop(filter: Locator, shopId: string, name: string) {
    const field = filter.getByTestId("shop-select");
    const option = filter.getByTestId(`shop-select-option-${shopId}`);
    await listLanded(filter.locator('[data-testid^="shop-select-option-"]'));
    await expect(async () => {
      if ((await filter.locator('input[aria-expanded="true"]').count()) === 0) await field.click();
      await option.filter({ visible: true }).click({ timeout: 3_000 });
      await expect(field).toHaveValue(name, { timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
  }

  test("selling:owner searches by order number, buyer, phone, username, resi and product title, then filters by shop", async ({
    page,
  }) => {
    const rows = page.locator('[data-testid^="draft-row-"]');
    const total = page.getByTestId("draft-summary-total-value");
    const search = page.getByTestId("order-drafts-search");
    const param = (name: string) => new URL(page.url()).searchParams.get(name);

    /** Exactly these drafts on the page, and the Total card agreeing — the server's narrowed set. */
    async function listed(ids: string[]) {
      await expect(rows).toHaveCount(ids.length);
      for (const id of ids) await expect(page.getByTestId(`draft-row-${id}`)).toBeVisible();
      await expect(total).toHaveText(String(ids.length));
    }

    // GIVEN — the owner's list, unfiltered: its three drafts, none of the colleague's.
    await signIn(page);
    await page.goto("/outbound/order-drafts");
    await expect(page.getByTestId("order-drafts-filters")).toBeVisible();
    await listed([ground.d1, ground.d2, ground.d3]);
    await expect(page.getByTestId(`draft-row-${ground.c1}`)).toHaveCount(0);

    // WHEN — a term in the search box, one per field the decision names.
    for (const [what, term] of TERMS) {
      await test.step(`regression: a search by the ${what} (another case, a part of it) finds the one draft`, async () => {
        await search.fill(term);
        await expect.poll(() => param("q")).toBe(term);
        await listed([ground.d1]);
        // The colleague's draft is never found, even where the term matches it (its ref, its title).
        await expect(page.getByTestId(`draft-row-${ground.c1}`)).toHaveCount(0);
      });
    }

    await test.step("regression: a draft matching on two of its lines is listed once", async () => {
      // The last term was the title both of D1's lines carry: one row, one in the Total, its two lines.
      await expect(page.getByTestId(`draft-lines-${ground.d1}`)).toHaveText("2");
    });

    await test.step("regression: the search is kept in the address — a reload keeps it", async () => {
      await page.reload();
      await expect(search).toHaveValue(`ZEBRA${S}`);
      await listed([ground.d1]);
    });

    await test.step("regression: the shop filter lists only that shop's drafts, kept in the address", async () => {
      await search.fill("");
      await expect.poll(() => param("q")).toBeNull();
      await listed([ground.d1, ground.d2, ground.d3]);

      await pickShop(page.getByTestId("order-drafts-shop-filter"), ground.shopB, SHOP_B);
      await expect.poll(() => param("shop")).toBe(ground.shopB);
      await listed([ground.d2, ground.d3]);
    });

    await test.step("regression: nothing found shows the no-match state, whose Clear Filters brings every row back", async () => {
      // D1's order number under shop B: nothing matches both.
      await search.fill(`kuning-${S}`);
      await expect.poll(() => param("q")).toBe(`kuning-${S}`);
      await expect(page.getByTestId("order-drafts-empty")).toBeVisible();
      await expect(rows).toHaveCount(0);
      await expect(total).toHaveText("0");

      await page.getByTestId("order-drafts-clear-filters").click();
      await expect.poll(() => [param("q"), param("shop")]).toEqual([null, null]);
      await expect(search).toHaveValue("");
      await listed([ground.d1, ground.d2, ground.d3]);
    });
  });
});
