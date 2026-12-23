import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api, tick, readyAt } from "../shared/restock_helpers";
import { listLanded, pickTeam } from "../shared/pickers";

// ── selling:owner wants to create an order — the checks behind docs/acceptances/inventory/order.md ──────────────────
//
// An acceptance has no test file of its own (docs/acceptances/guide.md#acceptances-are-markdown): its checks live in the
// regression spec of the feature its WHEN belongs to — create order. orders.spec.ts is one serial chain of 2.000 lines,
// so the acceptance block is its own file beside it, as the restock family's are (restock_selling_wants_to_*.spec.ts).
// The rows' statuses are the owner's, set by hand on the owner's instruction — never by this file.
//
// ONE role (e2e-tests-one-role): the givens' own, selling:owner, through the seller's own order form. Three tests:
// - doc 1 (own product · typed in) — its steps also read the lower thens of docs 2, 3 and 4 (the same case).
// - doc 6 (cross product · typed in) — the one e2e test of that integration given, still ⬜; its steps also read
//   doc 5's thens (the same case).
// - doc 7 (own product · from draft) — its steps also read the lower thens of docs 8 and 9.
// Each THEN is its own step, named exactly as its row, and checked SOFTLY so one failing then does not hide the next.
// Each case orders its OWN product (10 units restocked from the ONE supplier, accepted onto the ONE rack at Rp 10.000 a
// unit) through its OWN shop, so a figure read in one test is never moved by another. The ground is seeded in
// beforeAll, so a worker restarted after a failure seeds its own instead of reading a moved SUFFIX.
//
// Removed — each proven by a cheaper test:
// - the selling:admin and selling:cs runs of docs 1, 6 and 7 (who may create) → A's per-role subtests,
//   TestInventoryOrderAcceptance_3_…, _5_… and _8_… (backend/services/selling_service/selling_v1/order_acceptance_test.go).
// - the Order ID givens, docs 10–13 (frontend) → frontend/src/pages/order-create/stories/DuplicateRef.stories.tsx ›
//   ALiveOrderOnTheRefWarns + CreateAnywayGoesThrough (10), ACancelledOrderOnTheRefDoesNotWarn (11),
//   NoDuplicateCreatesStraightAway (12), ADraftOnTheRefWarns (13).
//
// The case words are the doc's seed: Product 1 = the seller's own E2E "OCOWNTY…" (typed in) / "OCOWNDR…" (from draft)
// product · Product 2 of Selling 2 = the cross team's (E2E Ocr Cross) E2E "OCOWNCX…" product · Selling 1 = E2E Ocr
// Seller · Warehouse 1 = E2E Ocr Warehouse · Supplier 1 = E2E Ocr Supplier (the cross product is restocked by its own
// team, from E2E Ocr Cross Supplier).
//
// The WHEN — 1 unit of the product, the marketplace paid Rp 100.000, the warehouse charges a flat Rp 1.000 an order (its
// floor and its cap both Rp 1.000): goods Rp 10.000 · warehouse fee Rp 1.000 · total Rp 11.000.
// (typed in) — every field typed on /orders/new. (from draft) — a draft pushed the way the scraper app does (its shop,
// warehouse, buyer, Order ID, order date and Rp 100.000), opened from /order-drafts; the person picks the product,
// its quantity and the courier, writes the note and attaches the label, as on a typed order.
//
// How each then is read:
// - `order created with 1 product` — the order's own page: ONE item line, the product, pending.
// - `draft removed from drafts` — /order-drafts no longer lists the draft.
// - `note shown in order timeline` — the note typed on the form is the order's first timeline row with no status
//   (a-note-is-a-timeline-row), drawn in its Notes section (Catatan).
// - `ready stock of 1 product decreases at 1 warehouse` — the seller's Ready at the warehouse, on its product picker:
//   10 → 9.
// - `recorded in product history` — the selling team's product page, Stock history: ONE Order row, −1.
// - `order shows items cost and warehouse fee` — the order's page: the line at Rp 10.000 a unit, the fee Rp 1.000, the
//   system total Rp 11.000.
// - `target warehouse sees order pending` — the warehouse (warehouse:staff), its orders screen, To Confirm: the row.
// - `target warehouse can print receipt` — the warehouse opens the order and the label the seller attached opens
//   (OrderLabels includes it).
// - `warehouse fee recorded in liability` — the seller's ledger with the warehouse: ONE "Order fee · order #<id>" entry of
//   Rp 1.000.
// - `sale recorded in order settlement` — the order's Settlement section reads the Rp 100.000 the marketplace paid.
// - `order recorded in analytic metric` — Analytic › Orders created, last 7 days, by shop, filtered to the case's shop: 1.
// - `warehouse fee recorded in analytic metric` — (typed in, own product: the one given that names it) Analytic,
//   Warehouse Fee, last 7 days, by shop, filtered to the case's shop: 1 fee transaction of Rp 1.000
//   (the-warehouse-fee-prototype-is-accepted — the fee frozen on the order, on its placement day).
// - `recorded at 1 supplier` — the supplier's Statistics by product, the product's row: 1 sold for Rp 100.000.
// The figures that land on a fold or a listener (liability, settlement, analytic, supplier) are re-read until they do.
//
// (cross product) — the product is ANOTHER selling team's (the cross team), its 10 units restocked by that team from its
// ONE supplier and accepted onto the same warehouse's rack; it carries a 20% cross markup, so it costs the seller
// Rp 12.000 a unit: goods Rp 12.000 · warehouse fee Rp 1.000 · total Rp 13.000. The seller finds it on the order form's
// picker, Other tab. Its return map already stands (written through ProductReturnMapCreate in the GIVEN, onto a product
// of the seller's own) — mapping it on the form is its own given (cross product · return map chosen), and a borrowed
// line with no map cannot be created at all (cross product · no return map).
// - `ready stock of 1 product decreases at 1 warehouse` — what the SELLER can draw: the order form's picker, Other tab,
//   READY at the warehouse, 10 → 9.
// - `cross team's ready stock decreases` — the cross team's own Ready at the warehouse (selling:owner there): 10 → 9.
// - `recorded in product history` — the product's own page, read by its owner (the cross team): ONE Order row, −1.
// - `product fee recorded in liability to cross team` — the seller's ledger with the cross team: ONE
//   "Product fee · order #<id>" entry of Rp 12.000 (the goods with the markup, the-ledger-charges-the-frozen-line-total).
// - `recorded at 1 supplier` — the cross team's supplier (its owner reads it): 1 sold for Rp 100.000.
test.describe("selling:owner wants to create an order", () => {
  test.describe.configure({ timeout: 180_000 });

  const PASSWORD = "e2e-acceptance-pass-1";
  // ONE role — the givens' own (e2e-tests-one-role).
  const OWNER = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "own" } as const;
  const CASES = [
    {
      cond: "Product 1 own product, 1 unit Rp 10.000 · Warehouse 1 fee Rp 1.000 · Supplier 1 · note · receipt label · typed in",
      key: "ty",
      draft: false,
      cross: false,
    },
    {
      cond: "Product 2 of Selling 2 , cross product, 1 unit Rp 12.000 with markup · Warehouse 1 fee Rp 1.000 · Supplier 1 · note · receipt label · typed in",
      key: "cx",
      draft: false,
      cross: true,
    },
    {
      cond: "Product 1 own product, 1 unit Rp 10.000 · Warehouse 1 fee Rp 1.000 · Supplier 1 · note · receipt label · from draft",
      key: "dr",
      draft: true,
      cross: false,
    },
  ] as const;
  type Case = (typeof CASES)[number];

  const STOCK = 10;
  const RESTOCK_TOTAL = 100_000; // Rp 10.000 a unit
  const QTY = 1;
  const WH_FEE = 1_000; // a flat fee an order — the warehouse's floor and cap
  const PLATFORM_TOTAL = 100_000;
  const CROSS_MARKUP_BPS = 2_000; // 20% — a borrowed unit costs the seller Rp 12.000
  // What the order costs the seller — at the product's cost on an own line, with the owner's markup on a borrowed one.
  const money = (c: Case) =>
    c.cross
      ? { unit: "Rp 12.000", goods: "Rp 12.000", fee: "Rp 1.000", total: "Rp 13.000" }
      : { unit: "Rp 10.000", goods: "Rp 10.000", fee: "Rp 1.000", total: "Rp 11.000" };
  const LABEL = "resi-acceptance.pdf";

  const SELLER_USER = `e2eoc${OWNER.key}${SUFFIX}`;
  const WH_USER = `e2eocwh${SUFFIX}`;
  const CROSS_USER = `e2eocxo${SUFFIX}`; // selling:owner of the cross team
  const WH_CODE = `OCW${SUFFIX}`;
  const sku = (c: Case) => `OC${OWNER.key.toUpperCase()}${c.key.toUpperCase()}${SUFFIX}`;
  // The marketplace's Order ID — typed (typed in) or carried by the draft (from draft), unique per case.
  const ref = (c: Case) => `OC${SUFFIX}${OWNER.key.toUpperCase()}${c.key.toUpperCase()}`;
  const note = (c: Case) => `Bungkus rapi, ${OWNER.given} ${c.key} ${SUFFIX}`;

  const ground = {
    team: "",
    warehouse: "",
    rack: "",
    supplier: "",
    // (cross product) — the team whose goods the seller borrows, and that team's one supplier.
    crossTeam: "",
    crossSupplier: "",
    // Per case.
    products: {} as Record<string, string>,
    shops: {} as Record<string, string>,
  };

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    const page = await browser.newPage();
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);

    const team = async (name: string, teamCode: string, type: string) =>
      String((await api(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
    ground.team = await team(`E2E Ocr Seller ${SUFFIX}`, `OCS${SUFFIX}`, "TEAM_TYPE_SELLING");
    ground.crossTeam = await team(`E2E Ocr Cross ${SUFFIX}`, `OCX${SUFFIX}`, "TEAM_TYPE_SELLING");
    ground.warehouse = await team(`E2E Ocr Warehouse ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
    ground.rack = String(
      (await api(page, "inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `oc-${SUFFIX}`, name: "E2E order shelf" }))
        .rack.id,
    );

    const seller = String(
      (
        await api(page, "user.v1.UserService/CreateUser", {
          teamId: ground.team,
          username: SELLER_USER,
          password: PASSWORD,
          name: `Ocr ${OWNER.given} ${SUFFIX}`,
          role: OWNER.role,
        })
      ).user.id,
    );
    await api(page, "user.v1.UserService/CreateUser", {
      teamId: ground.warehouse,
      username: WH_USER,
      password: PASSWORD,
      name: `Ocr warehouse:staff ${SUFFIX}`,
      role: "ROLE_WAREHOUSE_STAFF",
    });
    await api(page, "user.v1.UserService/CreateUser", {
      teamId: ground.crossTeam,
      username: CROSS_USER,
      password: PASSWORD,
      name: `Ocr cross selling:owner ${SUFFIX}`,
      role: "ROLE_SELLING_OWNER",
    });

    // The warehouse charges a flat Rp 1.000 an order (floor = cap); the seller returns to it (create refuses a team with
    // no return warehouse).
    await api(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", {
      teamId: ground.warehouse,
      feePercent: 0,
      minFee: WH_FEE,
      maxFee: WH_FEE,
    });
    await api(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
      teamId: ground.team,
      warehouseId: ground.warehouse,
    });

    ground.supplier = String(
      (await api(page, "supplier.v1.SupplierService/SupplierCreate", { teamId: ground.team, name: `E2E Ocr Supplier ${SUFFIX}` }))
        .supplier.id,
    );
    ground.crossSupplier = String(
      (
        await api(page, "supplier.v1.SupplierService/SupplierCreate", {
          teamId: ground.crossTeam,
          name: `E2E Ocr Cross Supplier ${SUFFIX}`,
        })
      ).supplier.id,
    );
    const category = await api(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Ocr Cat ${SUFFIX}` });
    // An operational account per selling team — a restock is paid from the raising team's own.
    const accountOf = async (teamId: string, tail: string) => {
      const id = String(
        (
          await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
            teamId,
            type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
            provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
            name: `E2E Ocr BCA ${tail} ${SUFFIX}`,
            holderName: "E2E",
            accountNumber: `84${SUFFIX}${tail}`,
            openingBalance: 10_000_000,
            openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
          })
        ).account.id,
      );
      return id;
    };
    const account = await accountOf(ground.team, "01");
    const crossAccount = await accountOf(ground.crossTeam, "02");

    // (cross product) — the seller's own product every borrowed product's return map points at.
    const mapTo = String(
      (
        await api(page, "product.v1.ProductService/ProductCreate", {
          teamId: ground.team,
          productCodePart: `OCMAP${SUFFIX}`,
          name: `E2E OCMAP${SUFFIX}`,
          categoryId: category.category.id,
        })
      ).product.id,
    );

    // GIVEN — per case: the product, 10 restocked from the one supplier and accepted onto the one rack; a shop the seller
    // writes to. (cross product): the product, the restock, the account and the supplier are the CROSS team's, the
    // product carries its markup, and the seller's return map for it already stands.
    let n = 0;
    for (const c of CASES) {
      const code = sku(c);
      const owner = c.cross ? ground.crossTeam : ground.team;
      const productId = String(
        (
          await api(page, "product.v1.ProductService/ProductCreate", {
            teamId: owner,
            productCodePart: code,
            name: `E2E ${code}`,
            categoryId: category.category.id,
            ...(c.cross ? { crossMarkupBps: CROSS_MARKUP_BPS } : {}),
          })
        ).product.id,
      );
      ground.products[c.key] = productId;

      const raised = await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
        teamId: owner,
        warehouseId: ground.warehouse,
        financeAccountId: c.cross ? crossAccount : account,
        items: [
          {
            productId,
            productCode: code,
            name: `E2E ${code}`,
            count: STOCK,
            total: RESTOCK_TOTAL,
            supplierId: c.cross ? ground.crossSupplier : ground.supplier,
          },
        ],
      });
      await api(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
        teamId: ground.warehouse,
        requestId: raised.request.id,
        lines: [{ itemId: raised.request.items[0].id, receivedCount: STOCK, placements: [{ placementId: ground.rack, quantity: STOCK }] }],
      });
      if (c.cross) {
        await api(page, "selling.v1.TeamReturnConfigurationService/ProductReturnMapCreate", {
          teamId: ground.team,
          sharedProductId: productId,
          ownProductId: mapTo,
        });
      }

      const shop = String(
        (
          await api(page, "selling.v1.ShopService/ShopCreate", {
            teamId: ground.team,
            name: `E2E Ocr Shop ${OWNER.key} ${c.key} ${SUFFIX}`,
            shopCode: `O${++n}${SUFFIX}`,
            marketplace: "MARKETPLACE_SHOPEE",
          })
        ).shop.id,
      );
      ground.shops[c.key] = shop;
      await api(page, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.team, shopId: shop, userId: seller });
    }

    await page.close();
  });

  // GIVEN (from draft) — the draft the scraper app pushed. A draft is its AUTHOR's (OrderDraftList reads the signed-in
  // person's own), and the app authenticates as that person — so it is pushed with the seller's own token, right before
  // the WHEN, into the case's shop and the warehouse.
  async function pushDraft(page: Page, c: Case) {
    await api(page, "selling.v1.OrderDraftService/OrderDraftPush", {
      teamId: ground.team,
      source: "e2e-scraper",
      externalId: ref(c),
      shopId: ground.shops[c.key],
      warehouseId: ground.warehouse,
      customerName: `E2E Buyer ${OWNER.key} ${c.key}`,
      platformCreatedAtUnix: String(Math.floor(Date.now() / 1000)),
      platformTotal: PLATFORM_TOTAL,
      items: [{ externalSku: "MP-OC-1", externalName: "Kaos Acceptance", quantity: QTY, unitPrice: PLATFORM_TOTAL / QTY }],
    });
  }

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

  // (cross product) — what the SELLER can draw of a borrowed product: the order form's picker, Other tab, READY at the
  // warehouse (the form's "available" lens — what a pick would find).
  async function readyOnOrderForm(page: Page, code: string) {
    await page.goto("/orders/new");
    await expect(page.getByTestId("order-create-page")).toBeVisible();
    await pickTeam(page, page.getByTestId("order-warehouse"), WH_CODE);
    await page.getByTestId("order-create-add-line").click();
    await page.getByTestId("product-picker-tab-other").click();
    await page.getByTestId("product-picker-search").fill(code);
    const row = page
      .getByTestId("product-picker-list")
      .locator('[data-testid^="product-picker-option-"]')
      .filter({ hasText: code });
    await expect(row).toHaveCount(1);
    return row.locator('[data-testid^="product-picker-ready-"]');
  }

  // WHEN — create order through the seller's own form, as whoever is signed in. Returns the order's id.
  async function create(page: Page, c: Case): Promise<string> {
    const shop = ground.shops[c.key];

    if (c.draft) {
      // Opened from the drafts list, where the scraper's push landed: the form is seeded from it.
      await page.goto("/order-drafts");
      await page.getByTestId(/^draft-row-/).filter({ hasText: ref(c) }).getByTestId(/^draft-updated-/).click();
      await expect(page).toHaveURL(/\/orders\/new\?draft=\d+$/);
      await expect(page.getByTestId("order-create-draft-ref")).toHaveText(`Draft ${ref(c)}`);
      await expect(page.getByTestId("order-external-ref-id")).toHaveValue(ref(c));
      await expect(page.getByTestId("order-marketplace-total")).toHaveValue("100.000");
    } else {
      await page.goto("/orders/new");
      await expect(page.getByTestId("order-create-page")).toBeVisible();
      await page.getByTestId("order-create-customer-name").fill(`E2E Buyer ${OWNER.key} ${c.key}`);
      await listLanded(page.locator('[data-testid^="shop-select-option-"]'));
      await page.getByTestId("shop-select").click();
      await page.getByTestId(`shop-select-option-${shop}`).click();
      await pickTeam(page, page.getByTestId("order-warehouse"), WH_CODE);
    }

    await page.getByTestId("order-create-add-line").click();
    // (cross product) — another team's goods are on the picker's Other tab.
    if (c.cross) await page.getByTestId("product-picker-tab-other").click();
    await tick(page, sku(c));
    await page.getByTestId("product-picker-confirm").click();
    await page.getByTestId("order-line-qty-0").fill(String(QTY));
    // (cross product) — the return map that already stands arrives locked on the Return Mapping card.
    if (c.cross) await expect(page.getByTestId(`return-map-locked-${ground.products[c.key]}`)).toBeVisible();

    if (!c.draft) {
      await pickOrderDate(page);
      await page.getByTestId("order-marketplace-total").fill(String(PLATFORM_TOTAL));
      await page.getByTestId("order-external-ref-id").fill(ref(c));
    }
    await page.getByTestId("shipment-channel-select").getByRole("combobox").click();
    await page.getByTestId("shipment-channel-option-jne").click();

    await page.getByTestId("order-create-note").fill(note(c));
    // an-upload-the-owner-names-is-a-drop-box: the form's resi is a drop field (`order-create-receipt`) — its hidden input takes the file, and the
    // attached file's name stands in the box (was the `order-receipt-attached` row under a button).
    await page
      .getByTestId("order-create-receipt-input")
      .setInputFiles({ name: LABEL, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 e2e acceptance label") });
    await expect(page.getByTestId("order-create-receipt-name")).toContainText(LABEL);

    await expect(page.getByTestId("order-create-save")).toBeEnabled();
    await page.getByTestId("order-create-save").click();
    await expect(page).toHaveURL(/\/orders\/\d+$/);
    await expect(page.getByTestId("order-detail-page")).toBeVisible();

    return /\/orders\/(\d+)$/.exec(page.url())![1]!;
  }

  for (const c of CASES) {
    test(`${OWNER.given} create order (${c.cond})`, async ({ page, browser }) => {
      const code = sku(c);
      const productId = ground.products[c.key];
      const shop = ground.shops[c.key];

      // The starting point — the seller's Ready at the warehouse is the 10 the restock put away. (cross product): the
      // seller's is what it can draw on the order form, and the cross team — signed in on a page of its own, which
      // also reads its product's history and its supplier below — reads the same 10 as its own.
      await signIn(page, SELLER_USER, ground.team);
      const sellerReady = () => (c.cross ? readyOnOrderForm(page, code) : readyAt(page, WH_CODE, code));
      await expect(await sellerReady()).toHaveText(String(STOCK));
      const crossPage = c.cross ? await browser.newPage() : undefined;
      if (crossPage) {
        await signIn(crossPage, CROSS_USER, ground.crossTeam);
        await expect(await readyAt(crossPage, WH_CODE, code)).toHaveText(String(STOCK));
      }
      // Whoever owns the product reads its history and its supplier.
      const owner = crossPage ?? page;
      const supplier = c.cross ? ground.crossSupplier : ground.supplier;
      const m = money(c);
      if (c.draft) await pushDraft(page, c);

      // WHEN — through the seller's own form, as selling:owner.
      const orderId = await create(page, c);

      // THEN — as the seller, on the order it just made.
      await test.step("then: order created with 1 product", async () => {
        const lines = page.getByTestId("section-items").locator('[data-testid^="order-item-"]');
        await expect.soft(lines).toHaveCount(1);
        await expect.soft(lines.first()).toContainText(code);
        await expect.soft(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "pending");
      });

      if (c.draft) {
        await test.step("then: draft removed from drafts", async () => {
          await page.goto("/order-drafts");
          await expect(page.getByTestId("order-drafts-table")).toBeVisible();
          await expect.soft(page.getByTestId(/^draft-row-/).filter({ hasText: ref(c) })).toHaveCount(0);
        });
      }

      await test.step("then: note shown in order timeline", async () => {
        await page.goto(`/orders/${orderId}`);
        const notes = page.getByTestId("section-notes").getByTestId("order-note-text");
        await expect.soft(notes.filter({ hasText: note(c) })).toHaveCount(1);
      });

      await test.step("regression: the tab names the order by its number, never the buyer (#374)", async () => {
        // the-browser-tab-names-the-page-and-its-record: an order has no code, its page's title reads `#<number>`, and a
        // tab title lands in the browser's history — never a buyer's name or phone.
        await expect.soft(page).toHaveTitle(`Orders #${orderId} · PDC Warehouse`);
        expect.soft(await page.title(), "the tab after the order loaded").not.toContain("E2E Buyer");
      });

      await test.step("then: ready stock of 1 product decreases at 1 warehouse", async () => {
        await expect
          .soft(async () => {
            await expect(await sellerReady()).toHaveText(String(STOCK - QTY), { timeout: 2_000 });
          })
          .toPass({ timeout: 30_000 });
      });

      if (crossPage) {
        await test.step("then: cross team's ready stock decreases", async () => {
          await expect
            .soft(async () => {
              await expect(await readyAt(crossPage, WH_CODE, code)).toHaveText(String(STOCK - QTY), { timeout: 2_000 });
            })
            .toPass({ timeout: 30_000 });
        });
      }

      await test.step("then: recorded in product history", async () => {
        await owner.goto(`/products/${productId}`);
        await owner.getByTestId("pd-tab-history").click();
        const rows = owner
          .getByTestId("pd-panel-history")
          .locator('[data-testid^="pd-history-row-"]')
          .filter({ hasText: /Order/ });
        await expect.soft(rows).toHaveCount(1);
        // The row's change cell reads −1 (its cells run together in the row's text: "#<order> -1 9").
        await expect.soft(rows.first().locator("td").filter({ hasText: new RegExp(`^\\s*[−-]${QTY}\\s*$`) })).toHaveCount(1);
      });

      await test.step("then: order shows items cost and warehouse fee", async () => {
        await page.goto(`/orders/${orderId}`);
        await expect.soft(page.getByTestId("section-items").locator('[data-testid^="order-item-"]').first()).toContainText(m.unit);
        await expect.soft(page.getByTestId("order-money-breakdown")).toContainText(m.goods);
        await expect.soft(page.getByTestId("money-fees")).toContainText(m.fee);
        await expect.soft(page.getByTestId("money-system")).toContainText(m.total);
      });

      await test.step("then: sale recorded in order settlement", async () => {
        await expect
          .soft(async () => {
            await page.goto(`/orders/${orderId}`);
            await expect(page.getByTestId("order-ledger-panel")).toBeVisible({ timeout: 3_000 });
            await expect(page.getByTestId("settlement-summary")).toContainText("Rp 100.000", { timeout: 2_000 });
          })
          .toPass({ timeout: 30_000 });
      });

      await test.step("then: order recorded in analytic metric", async () => {
        await expect
          .soft(async () => {
            await page.goto(`/analytic?g=shop&m=metrics/orders/created&r=7d&shop=${shop}`);
            await expect(page.getByTestId(`analytic-cell-${shop}-created_count`)).toHaveText("1", { timeout: 3_000 });
          })
          .toPass({ timeout: 30_000 });
      });

      // Only the (typed in, own product) given names this then.
      if (c.key === "ty") {
        await test.step("then: warehouse fee recorded in analytic metric", async () => {
          await expect
            .soft(async () => {
              await page.goto(`/analytic?g=shop&m=metrics/warehouse_fee&r=7d&shop=${shop}`);
              await expect(page.getByTestId(`analytic-cell-${shop}-transaction_count`)).toHaveText("1", { timeout: 3_000 });
              await expect(page.getByTestId(`analytic-cell-${shop}-amount`)).toHaveText(m.fee, { timeout: 3_000 });
            })
            .toPass({ timeout: 30_000 });
        });
      }

      await test.step("then: recorded at 1 supplier", async () => {
        await expect
          .soft(async () => {
            await owner.goto(`/inventories/suppliers/${supplier}`);
            await owner.getByTestId("supplier-tab-statistics").click();
            await owner.getByTestId("statistics-view-product").click();
            const row = owner
              .getByTestId("supplier-statistics")
              .locator('[data-testid^="statistics-product-row-"]')
              .filter({ hasText: code });
            await expect(row).toHaveCount(1, { timeout: 2_000 });
            await expect(row.getByTestId("figure-sales")).toHaveText(/^1\s*Rp\s?100\.000$/, { timeout: 2_000 });
          })
          .toPass({ timeout: 30_000 });
      });
      if (crossPage) await crossPage.close();

      // THEN — the seller's ledger with the warehouse (and, for a cross product, with the cross team).
      const entryOf = () =>
        page
          .getByTestId("liability-detail-all")
          .locator('[data-testid^="liability-detail-entry-"]')
          .filter({ hasText: `order #${orderId}` });
      await test.step("then: warehouse fee recorded in liability", async () => {
        await expect
          .soft(async () => {
            await page.goto(`/liability/${ground.warehouse}`);
            const entry = entryOf();
            await expect(entry).toHaveCount(1, { timeout: 3_000 });
            await expect(entry).toContainText("Order fee");
            await expect(entry).toContainText(m.fee);
          })
          .toPass({ timeout: 30_000 });
      });
      if (c.cross) {
        await test.step("then: product fee recorded in liability to cross team", async () => {
          await expect
            .soft(async () => {
              await page.goto(`/liability/${ground.crossTeam}`);
              const entry = entryOf();
              await expect(entry).toHaveCount(1, { timeout: 3_000 });
              await expect(entry).toContainText("Product fee");
              await expect(entry).toContainText(m.goods);
            })
            .toPass({ timeout: 30_000 });
        });
      }

      // THEN — as the warehouse the order ships from (warehouse:staff).
      await signIn(page, WH_USER, ground.warehouse);
      await test.step("then: target warehouse sees order pending", async () => {
        await page.goto("/warehouse-orders");
        await expect.soft(page.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true");
        await expect.soft(page.getByTestId(`pick-queue-row-${orderId}`)).toBeVisible();
      });

      await test.step("then: target warehouse can print receipt", async () => {
        await page.goto(`/orders/${orderId}`);
        await expect(page.getByTestId("order-detail-page")).toBeVisible();
        await expect.soft(page.getByTestId("order-detail-receipt")).toContainText(LABEL);
        const [answer, popup] = await Promise.all([
          page.waitForResponse((res) => res.url().endsWith("/warehouse.selling.v1.OrderService/OrderLabels")),
          page.waitForEvent("popup"),
          page.getByTestId("order-receipt-open").click(),
        ]);
        expect.soft(answer.status()).toBe(200);
        const labels = (await answer.json()) as { url: string; results: { orderId: string; included?: boolean }[] };
        expect.soft(labels.results).toEqual([{ orderId, included: true }]);
        expect.soft(labels.url).toContain(LABEL);
        await popup.close();
      });
    });
  }
});
