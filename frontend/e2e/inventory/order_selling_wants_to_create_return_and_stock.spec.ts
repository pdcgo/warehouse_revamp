import { expect, test } from "@playwright/test";
import type { Page, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api, tick } from "../shared/restock_helpers";
import { API_URL } from "../env";
import { listLanded, pickTeam } from "../shared/pickers";

// ── selling:owner wants to create an order — the RETURN MAP givens of docs/acceptances/inventory/order.md ───────────
//
// The rest of create order's checks are order_selling_wants_to_create.spec.ts and
// order_selling_wants_to_create_debt_limit.spec.ts; these givens are a file of their own so no file grows past the
// batch cap. An acceptance has no test file of its own (docs/acceptances/guide.md): this is still create order's
// regression spec, and the rows' statuses are the owner's, set by hand — never by this file.
//
// Business rules (docs/business/order/context_decision.md):
// - a-borrowed-line-needs-its-map-at-create — create refuses a borrowed line the team has not mapped for returns, naming
//   the product; the form holds Create and says why (a-borrowed-product-is-mapped-on-the-order-form,
//   docs/technical/frontend/order_create_decision.md).
// - the-map-is-written-when-it-is-picked + a-return-map-is-written-once — the pick confirmed on the Return Mapping card
//   writes the map at once, and it is never re-pointed: every later order of that product arrives with it, locked.
//
// ONE role (e2e-tests-one-role): the givens' own, selling:owner, through the seller's own order form, typed in: 2 units
// of the product, the order date, Rp 100.000 paid, a fresh Order ID, JNE. Two tests, each ordering its OWN borrowed
// product, so one never moves the other:
// - doc 18 (no return map) — the one e2e test of that frontend given, still ⬜ (`reason shown in frontend`); it also
//   reads doc 19's `cannot create order` (the same case).
// - doc 20 (return map chosen: Product 2 to Product 1).
// Removed — each proven by a cheaper test:
// - the selling:admin and selling:cs runs (who may create) → A's per-role subtests
//   (backend/services/selling_service/selling_v1/order_acceptance_test.go).
// - (own product · no return warehouse set), doc 21 (unittest) → A ›
//   TestInventoryOrderAcceptance_21_NoReturnWarehouseRefusesTheOrder.
// - (own product · ready stock less than ordered), doc 22 (unittest) → B ›
//   TestInventoryOrderAcceptance_22_TooLittleStockRefusesTheOrder (backend/cmd/app_development/inventory_order_acceptance_test.go).
//
// The case words are the doc's seed: Product 2 of Selling 2 = the cross team's (E2E Oq Cross) borrowed E2E "QXNOWN…"
// (no return map) / "QXCOWN…" (return map chosen) product · Product 1 = the seller's own E2E "QMAP…" product the map is
// chosen onto · Selling 1 = E2E Oq Seller · Warehouse 1 = E2E Oq Warehouse.
//
// The ground (beforeAll, root): one warehouse (10% fee) shipping everything; the SELLER (its return warehouse is that
// warehouse); a CROSS team whose products carry a 20% markup and are restocked onto the same rack:
//   (no return map)       — a borrowed product, never mapped.
//   (return map chosen)   — a borrowed product, unmapped until the seller chooses its map on the form (one of its own
//                           products, QMAP), then ordered a second time.
//
// How each then is read:
// - `cannot create order` — the form holds Create (disabled) with the borrowed line unmapped; the same order sent
//   anyway with the seller's own token is refused (failed_precondition, "map these borrowed products for returns …",
//   naming the product); no order of the team carries the Order ID and the product is still unmapped.
// - `reason shown in frontend` — under Create: "1 of these products still need a return mapping before the order can
//   be created."; on the Return Mapping card the product's row reads Needs mapping and the card counts 1 not mapped.
// - `return map saved and locked` — after the order is created: the team's map of the product reads the chosen own
//   product (ProductReturnMapByIds); a second map call naming another own product leaves it as it was (created false,
//   still the chosen one); and the next order form shows the row locked on the chosen product's name, no picker in it.
// - `return map used on next order` — that next order of the same product: the row arrives From last time, nothing
//   asks for a mapping, Create is free, and the order is created with the product on it.
test.describe("selling:owner wants to create an order (return map, return warehouse, ready stock)", () => {
  test.describe.configure({ timeout: 180_000 });

  const PASSWORD = "e2e-acceptance-pass-1";
  // ONE role — the givens' own (e2e-tests-one-role).
  const OWNER = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "own" } as const;

  const NO_MAP_COND = "Product 2 of Selling 2 , cross product · Warehouse 1 · no return map";
  const MAP_CHOSEN_COND = "Product 2 of Selling 2 , cross product · Warehouse 1 · return map chosen: Product 2 to Product 1";

  const STOCK = 10;
  const UNIT_COST = 10_000;
  const QTY = 2;
  const FEE_PERCENT = 10;
  const PLATFORM_TOTAL = 100_000;
  const CROSS_MARKUP_BPS = 2_000;

  const SELLER_USER = `e2eoqs${OWNER.key}${SUFFIX}`;
  // Team codes are at most 10 characters.
  const SELLER_CODE = `QS${SUFFIX}`;
  const CROSS_CODE = `QX${SUFFIX}`;
  const WH_CODE = `QW${SUFFIX}`;
  // The seller's one shop, picked on the form by its name.
  const SHOP_NAME = `E2E Oq Shop s ${OWNER.key} ${SUFFIX}`;
  // The seller's own products a borrowed product's return can become: the one chosen, and the one a re-point names.
  const MAP_CODE = `QMAP${SUFFIX}`;
  const ALT_CODE = `QALT${SUFFIX}`;
  const NO_MAP_SKU = `QXN${OWNER.key.toUpperCase()}${SUFFIX}`;
  const CHOSEN_SKU = `QXC${OWNER.key.toUpperCase()}${SUFFIX}`;
  // A fresh Order ID per test and order, so the duplicate warning never stands in the way.
  const ref = (tag: string) => `OQ${SUFFIX}${OWNER.key.toUpperCase()}${tag.toUpperCase()}`;

  const ground = {
    seller: "",
    cross: "",
    warehouse: "",
    shop: "",
    products: {} as Record<string, string>,
  };

  // An RPC under the page's signed-in token that may be REFUSED: its status and its JSON body, never a throw.
  async function send(page: Page, method: string, body: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
    return page.evaluate(
      async ([m, b, apiUrl]) => {
        const token =
          window.sessionStorage.getItem("warehouse_revamp.token") ?? window.localStorage.getItem("warehouse_revamp.token");
        const res = await fetch(`${apiUrl}/warehouse.${m as string}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(b),
        });
        return { status: res.status, json: (await res.json()) as Record<string, unknown> };
      },
      [method, body, API_URL] as const,
    );
  }

  // The team's map of one borrowed product — the own product a return of it becomes, or "" when it has none.
  async function mapOf(page: Page, team: string, shared: string): Promise<string> {
    const res = await api(page, "selling.v1.TeamReturnConfigurationService/ProductReturnMapByIds", {
      teamId: team,
      filter: { ids: [shared] },
      dataRequest: ["PRODUCT_RETURN_MAP_BY_IDS_DATA_TYPE_PAIR"],
    });
    for (const item of res.items?.[shared]?.items ?? []) {
      const pair = item.pair?.mapData?.[shared];
      if (pair) return String(pair.ownProductId ?? "");
    }
    return "";
  }

  // Whether any order of `team` carries the Order ID.
  async function orderHolds(page: Page, team: string, orderRef: string): Promise<boolean> {
    const held = await api(page, "selling.v1.OrderService/OrderByExternalRefs", {
      teamId: team,
      filter: { refs: [orderRef] },
      dataRequest: ["ORDER_BY_EXTERNAL_REFS_DATA_TYPE_ORDER_REF"],
    });
    return held.items?.[orderRef] !== undefined;
  }

  // The order the form would have sent, sent ANYWAY with the seller's own token — the server's own answer to it.
  async function sendAnyway(page: Page, o: { team: string; shop: string; code: string; orderRef: string }) {
    return send(page, "selling.v1.OrderService/OrderCreate", {
      idempotencyKey: `e2e-oq-${SUFFIX}-${o.orderRef}`,
      shipmentChannelId: "1",
      teamId: o.team,
      shopId: o.shop,
      warehouseId: ground.warehouse,
      customerName: `E2E Direct Buyer ${o.orderRef}`,
      platformTotal: PLATFORM_TOTAL,
      platformCreatedAtUnix: Math.floor(Date.now() / 1000),
      orderExternalRefId: o.orderRef,
      items: [{ productId: ground.products[o.code], productCode: o.code, name: `E2E ${o.code}`, quantity: QTY }],
    });
  }

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000);
    const page = await browser.newPage();
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);

    const team = async (name: string, teamCode: string, type: string) =>
      String((await api(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);

    ground.seller = await team(`E2E Oq Seller ${SUFFIX}`, SELLER_CODE, "TEAM_TYPE_SELLING");
    ground.cross = await team(`E2E Oq Cross ${SUFFIX}`, CROSS_CODE, "TEAM_TYPE_SELLING");
    ground.warehouse = await team(`E2E Oq Warehouse ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
    const rack = String(
      (await api(page, "inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `oq-${SUFFIX}`, name: "E2E oq shelf" }))
        .rack.id,
    );
    await api(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", {
      teamId: ground.warehouse,
      feePercent: FEE_PERCENT,
      minFee: 0,
    });

    const seller = String(
      (
        await api(page, "user.v1.UserService/CreateUser", {
          teamId: ground.seller,
          username: SELLER_USER,
          password: PASSWORD,
          name: `Oq s ${OWNER.given} ${SUFFIX}`,
          role: OWNER.role,
        })
      ).user.id,
    );
    // The seller returns to the warehouse (create refuses a team with no return warehouse).
    await api(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
      teamId: ground.seller,
      warehouseId: ground.warehouse,
    });

    const category = await api(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Oq Cat ${SUFFIX}` });
    const supplierOf = async (teamId: string, tag: string) =>
      String((await api(page, "supplier.v1.SupplierService/SupplierCreate", { teamId, name: `E2E Oq Supplier ${tag} ${SUFFIX}` })).supplier.id);
    const accountOf = async (teamId: string, tail: string) => {
      const id = String(
        (
          await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
            teamId,
            type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
            provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
            name: `E2E Oq BCA ${tail} ${SUFFIX}`,
            holderName: "E2E",
            accountNumber: `86${SUFFIX}${tail}`,
            openingBalance: 10_000_000,
            openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
          })
        ).account.id,
      );
      return id;
    };
    // Only the cross team restocks — the seller's own products here need no stock.
    const paying: Record<string, { supplier: string; account: string }> = {
      [ground.cross]: { supplier: await supplierOf(ground.cross, "Cross"), account: await accountOf(ground.cross, "03") },
    };

    const product = async (owner: string, code: string) => {
      const id = String(
        (
          await api(page, "product.v1.ProductService/ProductCreate", {
            teamId: owner,
            productCodePart: code,
            name: `E2E ${code}`,
            categoryId: category.category.id,
            ...(owner === ground.cross ? { crossMarkupBps: CROSS_MARKUP_BPS } : {}),
          })
        ).product.id,
      );
      ground.products[code] = id;
      return id;
    };
    // `count` of each product, restocked by its owner from its supplier at Rp 10.000 a unit and accepted onto the rack.
    const restock = async (owner: string, codes: string[], count: number) => {
      const raised = await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
        teamId: owner,
        warehouseId: ground.warehouse,
        financeAccountId: paying[owner]!.account,
        items: codes.map((code) => ({
          productId: ground.products[code],
          productCode: code,
          name: `E2E ${code}`,
          count,
          total: UNIT_COST * count,
          supplierId: paying[owner]!.supplier,
        })),
      });
      await api(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
        teamId: ground.warehouse,
        requestId: raised.request.id,
        lines: (raised.request.items as { id: string }[]).map((item) => ({
          itemId: item.id,
          receivedCount: count,
          placements: [{ placementId: rack, quantity: count }],
        })),
      });
    };

    // The seller's own products a return can become — they need no stock.
    await product(ground.seller, MAP_CODE);
    await product(ground.seller, ALT_CODE);
    // The cross team's borrowed products: one never mapped, one mapped on the form.
    const crossCodes = [NO_MAP_SKU, CHOSEN_SKU];
    for (const code of crossCodes) await product(ground.cross, code);
    await restock(ground.cross, crossCodes, STOCK);

    // The seller's shop, selling:owner on it.
    ground.shop = String(
      (
        await api(page, "selling.v1.ShopService/ShopCreate", {
          teamId: ground.seller,
          name: SHOP_NAME,
          shopCode: `QS1${SUFFIX}`,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );
    await api(page, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.seller, shopId: ground.shop, userId: seller });

    await page.close();
  });

  async function signIn(page: Page, user: string, team: string) {
    await login(page, user, PASSWORD);
    await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), team);
  }

  // The marketplace's order date — today's cell, in the browser's own clock (orders.spec.ts's pickOrderDate).
  async function pickOrderDate(page: Page) {
    await page.getByTestId("order-create-order-date").click();
    // Jakarta's day, never the browser's: the e2e PC's browser runs on UTC, a day behind from 00:00 to 07:00 WIB,
    // and the order form's calendar opens on Jakarta's day (todayWibDateInput).
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
    await page.getByTestId("order-create-order-date-content").locator(`[data-part="table-cell-trigger"][data-value="${today}"]`).click();
    await page.keyboard.press("Escape");
  }

  // Chooses the borrowed product's return map on the Return Mapping card — the seller's own QMAP — and confirms it.
  async function chooseMap(page: Page, pid: string) {
    const row = page.getByTestId(`return-map-${pid}`);
    await expect(row.getByTestId(`return-map-needs-${pid}`)).toBeVisible();
    const field = row.getByTestId("product-select").getByRole("combobox");
    await field.click();
    await field.pressSequentially(MAP_CODE, { delay: 30 });
    await page.locator('[data-testid^="product-select-option-"]').filter({ hasText: MAP_CODE }).filter({ visible: true }).first().click();
    await page.getByTestId("confirm-action").click();
    await expect(page.getByTestId(`return-map-locked-${pid}`)).toBeVisible();
  }

  // WHEN, up to Create — the form typed in on `shop`: the product (a borrowed one on the picker's Other tab), 2 units,
  // the order date, Rp 100.000 paid, the Order ID, JNE. `chooseMap` maps a borrowed product on the card on the way.
  async function fill(page: Page, o: { shop: string; code: string; cross: boolean; orderRef: string; chooseMap?: boolean }) {
    await page.goto("/outbound/orders/new");
    await expect(page.getByTestId("order-create-page")).toBeVisible();
    await page.getByTestId("order-create-customer-name").fill(`E2E Buyer ${OWNER.key} ${o.orderRef}`);
    await listLanded(page.locator('[data-testid^="shop-select-option-"]'));
    // Retried until the field names the shop: under load the option's click was taken while the list stayed open on
    // *Select a shop*, and Create Order never enabled (gate full run 20261211-182349, w6-b4 — passed alone; the pattern
    // of shared/order_ground.ts fillOrderForm).
    const shopField = page.getByTestId("shop-select");
    const shopOption = page.getByTestId(`shop-select-option-${o.shop}`);
    await expect(async () => {
      if ((await shopField.inputValue()) === SHOP_NAME) return;
      if (!(await shopOption.isVisible())) await shopField.click({ timeout: 2_000 });
      await shopOption.click({ timeout: 2_000 });
      await expect(shopField).toHaveValue(SHOP_NAME, { timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
    await pickTeam(page, page.getByTestId("order-warehouse"), WH_CODE);
    await page.getByTestId("order-create-add-line").click();
    if (o.cross) await page.getByTestId("product-picker-tab-other").click();
    await tick(page, o.code);
    await page.getByTestId("product-picker-confirm").click();
    await page.getByTestId("order-line-qty-0").fill(String(QTY));
    if (o.chooseMap) await chooseMap(page, ground.products[o.code]!);
    await pickOrderDate(page);
    await page.getByTestId("order-marketplace-total").fill(String(PLATFORM_TOTAL));
    await page.getByTestId("order-external-ref-id").fill(o.orderRef);
    await page.getByTestId("shipment-channel-select").getByRole("combobox").click();
    await page.getByTestId("shipment-channel-option-jne").click();
  }

  // Create — and the OrderCreate answer it got.
  async function createAnswer(page: Page): Promise<Response> {
    const [answer] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith("/warehouse.selling.v1.OrderService/OrderCreate")),
      page.getByTestId("order-create-save").click(),
    ]);
    return answer;
  }

  // The order's own page, opened by Create: ONE item line, the product, pending.
  async function expectCreated(page: Page, answer: Response, code: string) {
    expect.soft(answer.status()).toBe(200);
    await expect.soft(page).toHaveURL(/\/orders\/\d+$/);
    await expect.soft(page.getByTestId("order-detail-page")).toBeVisible();
    const lines = page.getByTestId("section-items").locator('[data-testid^="order-item-"]');
    await expect.soft(lines).toHaveCount(1);
    await expect.soft(lines.first()).toContainText(code);
    await expect.soft(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "pending");
  }

  test(`${OWNER.given} create order (${NO_MAP_COND})`, async ({ page }) => {
    await signIn(page, SELLER_USER, ground.seller);
    const code = NO_MAP_SKU;
    const pid = ground.products[code]!;
    const orderRef = ref("nm");

    // WHEN — the order filled in on the form, the borrowed product's map never chosen.
    await fill(page, { shop: ground.shop, code, cross: true, orderRef });

    await test.step("then: cannot create order", async () => {
      // The form holds Create while the line is unmapped.
      await expect.soft(page.getByTestId(`return-map-needs-${pid}`)).toBeVisible();
      await expect.soft(page.getByTestId("order-create-save")).toBeDisabled();
      // The server refuses the same order sent anyway, naming the product.
      const direct = await sendAnyway(page, { team: ground.seller, shop: ground.shop, code, orderRef });
      expect.soft(direct.status).not.toBe(200);
      expect.soft(direct.json.code).toBe("failed_precondition");
      expect.soft(String(direct.json.message)).toContain("map these borrowed products for returns");
      expect.soft(String(direct.json.message)).toContain(code);
      // Nothing was placed, and nothing was mapped on the way.
      expect.soft(await orderHolds(page, ground.seller, orderRef)).toBe(false);
      expect.soft(await mapOf(page, ground.seller, pid)).toBe("");
      await expect.soft(page).toHaveURL(/\/orders\/new$/);
    });

    await test.step("then: reason shown in frontend", async () => {
      await expect.soft(page.getByTestId("order-create-blocked-mapping")).toHaveText(
        "1 of these products still need a return mapping before the order can be created.",
      );
      await expect.soft(page.getByTestId(`return-map-needs-${pid}`)).toHaveText("Needs mapping");
      await expect.soft(page.getByTestId("return-map-unmapped")).toHaveText("1 not mapped");
    });
  });

  test(`${OWNER.given} create order (${MAP_CHOSEN_COND})`, async ({ page }) => {
    await signIn(page, SELLER_USER, ground.seller);
    const code = CHOSEN_SKU;
    const pid = ground.products[code]!;
    const mapId = ground.products[MAP_CODE]!;

    // WHEN — the order filled in, the borrowed product's map chosen on the card (the seller's own QMAP), Create.
    await fill(page, { shop: ground.shop, code, cross: true, orderRef: ref("mc1"), chooseMap: true });
    await expect(page.getByTestId("order-create-save")).toBeEnabled();
    const first = await createAnswer(page);
    expect(first.status()).toBe(200);
    await expect(page).toHaveURL(/\/orders\/\d+$/);

    // The next order of the same product, up to Create — read by both thens.
    const nextRef = ref("mc2");
    await fill(page, { shop: ground.shop, code, cross: true, orderRef: nextRef });

    await test.step("then: return map saved and locked", async () => {
      // Saved — the team's map of the product is the chosen own product.
      expect.soft(await mapOf(page, ground.seller, pid)).toBe(mapId);
      // Locked — a second map naming another own product leaves it as it was.
      const repoint = await send(page, "selling.v1.TeamReturnConfigurationService/ProductReturnMapCreate", {
        teamId: ground.seller,
        sharedProductId: pid,
        ownProductId: ground.products[ALT_CODE],
      });
      expect.soft(repoint.status).toBe(200);
      expect.soft(Boolean(repoint.json.created)).toBe(false);
      expect.soft(String((repoint.json.map as { ownProductId?: string } | undefined)?.ownProductId ?? "")).toBe(mapId);
      expect.soft(await mapOf(page, ground.seller, pid)).toBe(mapId);
      // …and the form shows it locked on the chosen product, with nothing to pick.
      const row = page.getByTestId(`return-map-${pid}`);
      await expect.soft(row.getByTestId(`return-map-locked-${pid}`)).toContainText(`E2E ${MAP_CODE}`);
      await expect.soft(row.getByTestId("product-select")).toHaveCount(0);
    });

    await test.step("then: return map used on next order", async () => {
      // The row arrives with last time's answer, and nothing asks for a mapping.
      await expect.soft(page.getByTestId(`return-map-remembered-${pid}`)).toBeVisible();
      await expect.soft(page.getByTestId(`return-map-needs-${pid}`)).toHaveCount(0);
      await expect.soft(page.getByTestId("order-create-blocked-mapping")).toHaveCount(0);
      await expect.soft(page.getByTestId("order-create-save")).toBeEnabled();
      // The next order is created on it.
      const next = await createAnswer(page);
      await expectCreated(page, next, code);
      expect.soft(await orderHolds(page, ground.seller, nextRef)).toBe(true);
    });
  });
});
