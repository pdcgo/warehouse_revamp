import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api } from "../shared/restock_helpers";

// ── warehouse:owner wants to validate an order's package — validate package order's givens of
//    docs/acceptances/inventory/order.md (### process: pick and pack) ─────────────────────────────────────────────────
//
// validate package order's regression spec. An acceptance has no test file of its own (docs/acceptances/guide.md): the
// checks for its thens live here, one test per given + when, one test.step("then: …") per then. The rows' statuses are
// the owner's, set by hand — never by this file.
//
// ONE role (e2e-tests-one-role): every test runs as warehouse:owner. Who may act is proven by the Go acceptance tests
// (a subtest per warehouse role): A = backend/services/selling_service/selling_v1/order_acceptance_test.go,
// B = backend/cmd/app_development/inventory_order_acceptance_test.go.
// Kept: 64 (e2e) — all its steps, with the thens of 65 on the same case; 68, 69, 73 (frontend, a then still ⬜) and
// 74 (unittest ⬜) — one e2e test each.
// Removed, and the cheaper test that proves it:
// - warehouse:admin / warehouse:staff of all five — A and B, a subtest per role;
// - 66 + 67 (status: processed · 1 product · 2 racks · all items scanned) —
//   B › TestInventoryOrderAcceptance_66_ThePickPageNamesBothRacks +
//   A › TestInventoryOrderAcceptance_67_ProcessedToPicked;
// - 70 (status: processed · not every item scanned) — frontend/src/pages/warehouse-order-pick/stories/Orders.stories.tsx ›
//   ATickedOrderIsMarkedPicked (since #238 the one pick page; the old pick-order page is retired);
// - 71 (status: processed · 1 product · restock sticker scanned) —
//   frontend/src/pages/warehouse-order-pick/stories/Scan.stories.tsx › AFormerCodeStillFindsIt;
// - 72 (status: processed · 1 receipt on 2 orders · receipt scan) — frontend/src/pages/pick-queue/index.stories.tsx ›
//   ScanLabelListsSeveralAndOpensNone;
// - 65's `pick recorded in analytic metric` (a test per role) — A › TestInventoryOrderAcceptance_65_SetPicked.
//
// Seed words: Product 1 = product ONE (`E2E ZKA…`) · Rack 1 = rack A (`zpa-…`) · Warehouse 1 = the E2E Opk Warehouse
// team · Selling 1 = the E2E Opk Seller team · Shop 1 = its E2E Opk Shop · Supplier 1 = the E2E Opk Supplier ·
// Account 1 = the E2E Opk BCA account.
//
// Business rules:
// - docs/business/inventory/order.md, How Warehouse Process The Order › Order Picked Process — the crew takes the goods
//   from their placement, opens the order's page ("usually for fast, staff scan `receipt_file`"), scans the label on
//   each item taken, makes sure all are picked, and changes the status.
// - docs/business/order/context_decision.md — processed → picked is the WAREHOUSE's move, written to the order's timeline
//   with who made it; picked → shipping (the handover) follows it.
// - scan-label-opens-the-pick-page / a-label-scan-reads-the-ref-or-the-receipt — a scanned tracking number finds its one
//   order; since #182 a WRITER scans it in the pick station (*Pindai untuk Kemas* since hfrada's 3fd4427b, in *Pindai
//   Label*'s place — docs/technical/frontend/warehouse_order_list_decision.md#the-pick-station-design-is-accepted, which
//   amends scan-label-opens-the-pick-page, and since hfrada's 688b32d2 #the-pick-scan-lists-orders-for-the-pick-page:
//   the label puts its Dikemas order INTO THE STATION'S LIST, and *Ambil Pesanan n* / Pick Orders n opens the pick page
//   `/warehouse-orders/pick?ids=…` with the listed orders — the goods are scanned and the order marked there);
//   🔄 hfrada 61b116a7: the station is *Pindai untuk Ambil* / Scan to Pick (picked-stands-between-confirmed-and-packed),
//   a line of the header's ⋯ on a desktop; it has no field — the scanner is heard from the window — and every code is a
//   row of its table with its answer, Valid / Not valid / Not found (a-scanned-code-is-a-row-with-its-answer); its
//   *Daftar Ambil n* / Pick List n (pick-is-one-act) opens the pick OVER the list as a dialog
//   (ambil-pesanan-is-a-dialog-and-its-page-stays — `/warehouse-orders/pick?ids=…` still draws the same body as a page);
//   the-pick-page-opens-first-by-the-label — the racks first, EVERY rack the take drew from with its
//   own quantity (#135/#151); the-item-scans-live-on-the-page — a scan counts its line up to the ordered quantity, an item
//   not on the order or one too many is refused with the wrong sound, Set Picked is on only once every line is exact;
//   two people on one order each count on their own page, and the second Set Picked changes nothing. 🔄 61b116a7: one
//   too many now *sounds as already full, not as an error* (a-pick-card-shows-asked-and-scanned) — still refused.
// - two-orders-on-one-label-are-shown-not-chosen (docs/business/inventory/order_decision.md) — a `cancel` order is
//   skipped, so a label whose only order is cancelled finds nothing to open: the wrong sound and a sentence.
//
// The ground (beforeAll, root): one warehouse with a rack A; one seller (return warehouse = that warehouse) with a
// shop; product ONE restocked onto rack A; a product TWO of the seller, never ordered here (the item not on the order).
// Orders placed by root and confirmed by root, so each stands processed: ONE ×2 with a tracking number on its label,
// ONE ×2 (item not on order), ONE ×2 (more items than ordered), ONE ×2 with a tracking number (the parcel before the
// cancelled one), and ONE ×2 that another person sets picked; plus one ONE ×2 with a tracking number placed and then
// cancelled by root as the seller (never confirmed). Users: the warehouse's owner (every test's role), its admin (only
// the *another person* of set picked by another person), and a selling:owner of the seller who reads the selling
// team's side.
//
// The WHEN — warehouse:owner validates the order's package:
//   (… opened by receipt scan …) / (… receipt of cancelled order scanned) — Orders › ⋯ › Pindai untuk Ambil (the pick
//                                  station, a writer's door since #182; Pindai untuk Kemas until 61b116a7), the label's
//                                  tracking number scanned (the pick then from the station's Pick List 1 — over the
//                                  list since 61b116a7).
//   every other given            — the order's pick page opened directly (/warehouse-orders/<id>).
//
// The pick page since #238 is hfrada's ONE pick page for any number of orders (warehouse_order_pick_decision.md ›
// the-pick-page-takes-any-number-of-orders; /warehouse-orders/<id> is it with one order): a card per product
// (`pick-line-<product>`, its count `pick-scan-line-<product>`, a rack pill `pick-shelf-<product>-<rack>`), the scan
// heard from the whole window with no field (a-product-is-fulfilled-by-scan-or-by-hand — this file types it as a
// scanner does: a burst of keys and Enter), and the order list beside them: an order's box (`pick-order-check-<id>`)
// is tickable once every product of it is counted, and Mark Packed (`pick-order-set-packed`) moves the ticked ones
// (checked-orders-are-marked-picked). A processed order draws no status badge there; one that is not is listed with its
// badge and *not in Packing* (`pick-order-left-out-<id>`). The page holds no order step: the hand-over is the row's one
// button on Orders (`pick-queue-step-<id>`).
// 🔄 hfrada 61b116a7: a card's count is two figures, Asked and Scanned (`pick-scan-line-<product>`'s data-need /
// data-have, a-pick-card-shows-asked-and-scanned); the foot has two marks (pick-is-one-act) — *Picked*
// (`pick-order-set-picked`, to the new Pengemasan) first, *Packed* (`pick-order-set-packed`) second; the givens' mark is
// *Packed* (their `picked` is today's packed, #183) — *Picked* is pressed only by the #575 regression at the end (the
// server takes `picked` since #575, picked-stands-between-confirmed-and-packed); the
// hand-over is a line of the row's ⋯ (`pick-queue-move-<id>-handover`, a-rows-acts-are-all-in-its-menu-by-status — no
// row has a button of its own any more).
//
// #183 renamed the status picked → packed (the-picked-status-is-renamed-packed-inside-too): the rows still say
// "picked" (the owner's words, never edited here), each then reads the status as packed / Packed / ORDER_STATUS_PACKED.
//
// How each then is read:
// - `pick page opens from receipt scan` — the scan puts the order into the station's list (since 61b116a7 a row per
//   scanned code, `pick-station-row-<code>`: Valid, the order's #id, its AWB and Order ID), and *Pick List 1*
//   (`pick-station-pick`) answers with the pick of that one order — over the list (`order-pick-dialog`, its line; was
//   the page `/warehouse-orders/pick?ids=<id>` — ambil-pesanan-is-a-dialog-and-its-page-stays).
// - `pick page shows 1 rack for 1 product` — the pick list's line for the product names exactly the rack the take drew
//   from, with its quantity (in the pill's units circle `…-count`, no longer ×n — a-rack-is-a-pill-with-the-rack-icon).
// - `every scanned item correct` — each scan is taken (the scanner's good sound, `correct`, no problem said), the line's
//   two figures read n of n (data-have / data-need, a-pick-card-shows-asked-and-scanned) and the page says all items
//   are scanned.
// - `status changed from processed to picked` — the order's box ticked, Mark Packed (the foot's *Packed*) pressed: the
//   page lists the order as Packed, the order's own record says ORDER_STATUS_PACKED, and on Orders it has left Confirmed
//   and stands on Packed.
// - `pick recorded in order timeline` — the warehouse's order detail › Timeline: ONE Packed step, by the owner's user.
// - `selling team sees order picked` — the seller (selling:owner) opens the order: its stepper stands on packed and its
//   timeline shows the Packed step.
// - `order can be handed over` — the order's next step is the handover (since #238 not the pick page's: it holds no order
//   step; since 61b116a7 a line of its row's ⋯ on Orders › Packed, *Move forward to Handed over* — a-rows-acts-are-all-
//   in-its-menu-by-status, which retired the row's 1440 button *Hand Over*), and choosing it — and the confirm every move
//   on the list asks first since 3fd4427b (a-move-confirms-first-and-a-bulk-one-lists-its-orders) — moves the order to
//   shipping.
// - `scan refused with wrong sound` — the scanner's WRONG sound: since 61b116a7 the warehouse's own `wrong` file
//   (each-scan-answers-with-its-own-sound — no longer the browser's oscillator), recorded by which file the page plays and
//   told apart from the good scan's `correct`; one scan too many sounds `fulfilled` (a-pick-card-shows-asked-and-scanned:
//   *a scan past the need sounds as already full, not as an error*). The page says why, the line does not count it.
// - `cannot set picked` — the order's box and both marks of the foot (*Picked*, *Packed*) stay off; *Packed* pressed
//   anyway, no status change is sent and the order stays processed.
//   Read for (item not on order scanned) as the crew's slip it is: one unit of the order's product scanned and the other
//   product scanned in place of the second — the wrong item does not make up the order.
// - `item count stays at ordered quantity` — after one scan too many the line still reads 2 of 2.
// - `no pick page opened` — a beat later the page is still Orders with the station open, nothing in its list to pick
//   (no Valid row, *Pick List* off), no pick — neither its dialog nor its page — and no item scan anywhere, and the
//   orders are where they were. (Since 61b116a7 the refused label stays as a row of the list — every code is a row,
//   a-scanned-code-is-a-row-with-its-answer — so the scanner's icon gives way to it.)
// - `scan marked with wrong sound` — the cancelled order's label: the scan's answer is marked as an error (its row Not
//   valid — the order is cancelled — or Not found — no order is found; both say nothing is taken), no order is offered
//   to pick, and the sound is the wrong one, told apart from the good one the same station made for the parcel scanned
//   just before it (a live, confirmed order's label, which put that order into the station's list; its ✕ — *Lepas dari
//   Meja* until 688b32d2, Lewati until 3fd4427b, *Take off the list* now — took it out again, unmoved).
// - `set picked refused` — the owner's page counted every unit while the order was processed; another person of the
//   warehouse (its admin) moves it to packed first; the owner's Mark Packed is answered "not moved, already packed",
//   the order stays packed, and its timeline still has ONE Packed step — the other person's.
// - `message says already packed` — the page says so: its toast reads "already packed" (the then read *already picked*
//   until #476 reworded it to the screen's words).
test.describe("warehouse:owner wants to validate an order's package", () => {
  test.describe.configure({ timeout: 180_000 });

  const PASSWORD = "e2e-acceptance-pass-1";
  // The one role every test runs as (e2e-tests-one-role).
  const OWNER = { given: "warehouse:owner", role: "ROLE_WAREHOUSE_OWNER", key: "own" } as const;
  // Not a role under test: the "another person" of (set picked by another person) — a second user of the warehouse.
  const ANOTHER = { given: "warehouse:admin", role: "ROLE_WAREHOUSE_ADMIN", key: "adm" } as const;

  const COND_SCAN = "status: processed · Product 1 · Rack 1 · opened by receipt scan · all items scanned";
  const COND_NOT_ON_ORDER = "status: processed · item not on order scanned";
  const COND_TOO_MANY = "status: processed · more items than ordered scanned";
  // ⚠ CONFLICT (#574, the merge of hfrada 61b116a7): given 69's then *scan refused with wrong sound* (order.md, hfrada
  // 2026-11-14) against a-pick-card-shows-asked-and-scanned (warehouse_order_pick_decision.md, owner 2026-12-29 — later):
  // *a scan past the need sounds as already full, not as an error* (each-scan-answers-with-its-own-sound: `fulfilled`).
  // The role test proves what is built as a regression step (still refused, the already-full sound); the conflict test
  // after it keeps the row's literal then and is expected to fail on the sound. The rewording is the owner's pick.
  const CONFLICT_OVER_SOUND =
    "conflict: a-pick-card-shows-asked-and-scanned — a scan past the need sounds as already full (the fulfilled file), not as an error; the then asks for the wrong sound";
  const COND_CANCELLED = "status: cancel · receipt of cancelled order scanned";
  const COND_ALREADY = "status: picked · set picked by another person";

  // Order kinds, in placing order — each takes product ONE, and stands processed once root confirms them. `markPicked`
  // (#575) is the pick's *Picked* mark's regression order.
  const KINDS = ["scan", "notOnOrder", "tooMany", "before", "already", "markPicked"] as const;
  type Kind = (typeof KINDS)[number];

  const QTY = 2; // product ONE, per order
  // Every ONE order, the cancelled one, the pending one (#575) — and a few spare.
  const ONE_STOCK = (KINDS.length + 2) * QTY + 4;
  const UNIT_COST = 10_000;
  const PLATFORM_TOTAL = 100_000;

  const username = (key: string) => `e2eopk${key}${SUFFIX}`;
  const SELLER_OWNER = username("sel");
  // Team codes are at most 10 characters. SUFFIX is ONE per worker, shared by every spec file the worker runs, so each
  // code's prefix must be this file's alone (PS/PW collided with restock_warehouse_wants_to_accept): the Z… ones are.
  const SELLER_CODE = `ZPS${SUFFIX}`;
  const WH_CODE = `ZPW${SUFFIX}`;
  const SKU_ONE = `ZKA${SUFFIX}`;
  // Product TWO: another product of the seller, on none of the orders — the item not on the order.
  const SKU_TWO = `ZKB${SUFFIX}`;
  const RECEIPT = `ZRS${SUFFIX}`;
  const BEFORE_RECEIPT = `ZRR${SUFFIX}`;
  const CANCELLED_RECEIPT = `ZRC${SUFFIX}`;
  const RACK_A = `zpa-${SUFFIX}`;

  const ground = {
    seller: "",
    warehouse: "",
    rackA: "",
    one: "",
    orders: {} as Record<Kind, string>,
    cancelled: "",
    pendPick: "", // #575: an order left pending — the pick's Picked mark confirms it on the way
    users: {} as Record<string, string>, // user ids by key — the actor on the history rows
  };

  // The order's own record, read with the page's signed-in token — its status, as the server keeps it.
  async function statusOf(page: Page, team: string, orderId: string): Promise<string> {
    const res = await api(page, "selling.v1.OrderService/OrderDetail", { teamId: team, orderId });
    return String(res.order?.status ?? "");
  }

  async function signIn(page: Page, user: string, team: string) {
    await login(page, user, PASSWORD);
    await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), team);
  }

  // THE SCANNER'S EAR. Since hfrada's 61b116a7 lib/beep.ts plays the warehouse's own sound files on an audio element —
  // `correct`, `fulfilled`, `wrong`, `check-error`, … (each-scan-answers-with-its-own-sound) — in place of the two tones
  // the browser's oscillator made. The page gets a stand-in for the element's play() that writes down WHICH FILE was asked
  // for, then lets the browser try (headless may refuse to play: its refusal is swallowed — beep.ts fails silent too).
  // Installed before the app loads; a full page load starts a new ear, the app's own (client-side) navigation keeps it.
  type Sound = string;
  const SOUNDS = ["belum-selesai-packing", "check-error", "correct", "fulfilled", "on-the-way", "order-return", "wrong"];
  async function installEar(page: Page) {
    await page.addInitScript((names: string[]) => {
      const heard: string[] = [];
      (window as unknown as { __heard: string[] }).__heard = heard;
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
        // The file's name, as served (`correct.mp3`) or as built (`correct-<hash>.mp3`).
        const file = decodeURIComponent((this.src.split("?")[0] ?? "").split("/").pop() ?? "");
        heard.push(names.find((name) => file.startsWith(`${name}.`) || file.startsWith(`${name}-`)) ?? file);
        try {
          const played = play.call(this);
          played.catch(() => undefined);
          return played;
        } catch {
          return Promise.resolve();
        }
      };
    }, SOUNDS);
  }
  async function heard(page: Page): Promise<Sound[]> {
    return page.evaluate(() => (window as unknown as { __heard?: string[] }).__heard ?? []);
  }
  // One scan on the pick, and the ONE sound it made — as a handheld scanner types it: a burst of keys and Enter, heard
  // from the whole window (a-product-is-fulfilled-by-scan-or-by-hand). Nothing is left focused first: keys typed into a
  // field are that field's.
  async function scanAndHear(page: Page, code: string): Promise<Sound> {
    const before = (await heard(page)).length;
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.type(code);
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await heard(page)).length).toBe(before + 1);
    return (await heard(page))[before]!;
  }
  // The wrong sound: the `wrong` file (each-scan-answers-with-its-own-sound: *not found, or not this one*) — told apart
  // from the good scan's `correct` the same page made (was: a lower, longer oscillator tone).
  function expectWrongSound(sound: Sound, good: Sound) {
    expect.soft(good, "the good scan's sound").toBe("correct");
    expect.soft(sound, "the wrong sound").toBe("wrong");
  }

  // Watch the page for a status change being sent.
  function countMoves(page: Page) {
    const sent = { n: 0 };
    page.on("request", (req) => {
      if (req.url().endsWith("/warehouse.selling.v1.OrderService/OrderStatusChange")) sent.n += 1;
    });
    return sent;
  }

  const scanLine = (page: Page) => page.locator("[data-testid^='pick-scan-line-']");

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000);
    const page = await browser.newPage();
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);

    const team = async (name: string, teamCode: string, type: string) =>
      String((await api(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);

    ground.seller = await team(`E2E Opk Seller ${SUFFIX}`, SELLER_CODE, "TEAM_TYPE_SELLING");
    ground.warehouse = await team(`E2E Opk Warehouse ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
    const rack = async (code: string, name: string) =>
      String((await api(page, "inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code, name })).rack.id);
    ground.rackA = await rack(RACK_A, "E2E opk shelf A");
    await api(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 10, minFee: 0 });
    await api(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
      teamId: ground.seller,
      warehouseId: ground.warehouse,
    });

    // The warehouse's owner (every test's role) and its admin (the other person who sets picked first), and the
    // seller's owner who reads the selling team's side.
    for (const r of [OWNER, ANOTHER]) {
      ground.users[r.key] = String(
        (
          await api(page, "user.v1.UserService/CreateUser", {
            teamId: ground.warehouse,
            username: username(r.key),
            password: PASSWORD,
            name: `Opk ${r.given} ${SUFFIX}`,
            role: r.role,
          })
        ).user.id,
      );
    }
    const sellerOwner = String(
      (
        await api(page, "user.v1.UserService/CreateUser", {
          teamId: ground.seller,
          username: SELLER_OWNER,
          password: PASSWORD,
          name: `Opk selling:owner ${SUFFIX}`,
          role: "ROLE_SELLING_OWNER",
        })
      ).user.id,
    );

    // The seller's products: ONE (on rack A), and TWO (never stocked here, on no order — the item not on the order).
    const category = await api(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Opk Cat ${SUFFIX}` });
    const product = async (sku: string) =>
      (
        await api(page, "product.v1.ProductService/ProductCreate", {
          teamId: ground.seller,
          productCodePart: sku,
          name: `E2E ${sku}`,
          categoryId: category.category.id,
        })
      ).product as { id: string; productCode: string };
    ground.one = String((await product(SKU_ONE)).id);
    await product(SKU_TWO);

    const supplier = String(
      (await api(page, "supplier.v1.SupplierService/SupplierCreate", { teamId: ground.seller, name: `E2E Opk Supplier ${SUFFIX}` }))
        .supplier.id,
    );
    const account = String(
      (
        await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId: ground.seller,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E Opk BCA ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `89${SUFFIX}01`,
          openingBalance: 10_000_000,
          openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
        })
      ).account.id,
    );

    type Line = { productId: string; sku: string; count: number; placements: { placementId: string; quantity: number }[] };
    const restock = async (lines: Line[]) => {
      const raised = await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
        teamId: ground.seller,
        warehouseId: ground.warehouse,
        financeAccountId: account,
        items: lines.map((l) => ({
          productId: l.productId,
          productCode: l.sku,
          name: `E2E ${l.sku}`,
          count: l.count,
          total: UNIT_COST * l.count,
          supplierId: supplier,
        })),
      });
      await api(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
        teamId: ground.warehouse,
        requestId: raised.request.id,
        lines: (raised.request.items as { id: string; productId: string }[]).map((item) => {
          const line = lines.find((l) => l.productId === String(item.productId))!;
          return { itemId: item.id, receivedCount: line.count, placements: line.placements };
        }),
      });
    };
    await restock([
      { productId: ground.one, sku: SKU_ONE, count: ONE_STOCK, placements: [{ placementId: ground.rackA, quantity: ONE_STOCK }] },
    ]);

    // The seller's shop, its owner on it.
    const shopOf = async (name: string, shopCode: string) => {
      const id = String(
        (await api(page, "selling.v1.ShopService/ShopCreate", { teamId: ground.seller, name, shopCode, marketplace: "MARKETPLACE_SHOPEE" }))
          .shop.id,
      );
      await api(page, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.seller, shopId: id, userId: sellerOwner });
      return id;
    };
    const shop = await shopOf(`E2E Opk Shop ${SUFFIX}`, `ZPK${SUFFIX}`);

    const place = async (o: { key: string; shopId: string; productId: string; code: string; quantity: number; receipt?: string }) =>
      String(
        (
          await api(page, "selling.v1.OrderService/OrderCreate", {
            idempotencyKey: `e2e-opk-${SUFFIX}-${o.key}`,
            shipmentChannelId: "1",
            teamId: ground.seller,
            shopId: o.shopId,
            warehouseId: ground.warehouse,
            customerName: `E2E Opk Buyer ${o.key}`,
            platformTotal: PLATFORM_TOTAL,
            platformCreatedAtUnix: Math.floor(Date.now() / 1000),
            orderExternalRefId: `ZOP${SUFFIX}${o.key.toUpperCase()}`,
            ...(o.receipt ? { receiptCode: o.receipt } : {}),
            items: [{ productId: o.productId, productCode: o.code, name: `E2E ${o.code}`, quantity: o.quantity }],
          })
        ).order.id,
      );

    // GIVEN — the orders placed by root, then confirmed by root: each stands processed.
    const placed: string[] = [];
    for (const kind of KINDS) {
      const receipt = kind === "scan" ? RECEIPT : kind === "before" ? BEFORE_RECEIPT : undefined;
      const id = await place({ key: kind, shopId: shop, productId: ground.one, code: SKU_ONE, quantity: QTY, receipt });
      ground.orders[kind] = id;
      placed.push(id);
    }
    // (status: cancel …) — placed with its label, then cancelled by the seller's side; never confirmed.
    ground.cancelled = await place({
      key: "cancelled",
      shopId: shop,
      productId: ground.one,
      code: SKU_ONE,
      quantity: QTY,
      receipt: CANCELLED_RECEIPT,
    });
    await api(page, "selling.v1.OrderService/OrderCancel", { teamId: ground.seller, orderId: ground.cancelled });
    // #575 — placed and left pending: the pick's Picked mark confirms it on the way.
    ground.pendPick = await place({ key: "pendPick", shopId: shop, productId: ground.one, code: SKU_ONE, quantity: QTY });
    const confirmed = await api(page, "selling.v1.OrderService/OrderStatusChange", {
      teamId: ground.warehouse,
      orderIds: placed,
      to: "ORDER_STATUS_PROCESSED",
    });
    for (const x of confirmed.results as { orderId: string; moved?: boolean; refusedReason?: string }[]) {
      if (!x.moved) throw new Error(`confirm #${x.orderId}: ${x.refusedReason}`);
    }

    await page.close();
  });

  // On Orders: the order has left Confirmed and stands on Packed (#183: the tab was Picked).
  async function expectOnPickedTab(page: Page, orderId: string) {
    await page.goto("/warehouse-orders");
    await expect(page.getByTestId("pick-queue-table")).toBeVisible();
    await page.getByTestId("pick-tab-confirm").click();
    await expect(page.getByTestId("pick-tab-confirm")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("pick-queue-table")).toBeVisible();
    await expect.soft(page.getByTestId(`pick-queue-row-${orderId}`)).toHaveCount(0);
    await page.getByTestId("pick-tab-packed").click();
    await expect(page.getByTestId("pick-tab-packed")).toHaveAttribute("aria-selected", "true");
    await expect.soft(page.getByTestId(`pick-queue-row-${orderId}`)).toBeVisible();
  }

  // The order's pick page, opened directly, its scan waiting.
  async function openPickPage(page: Page, orderId: string) {
    await page.goto(`/warehouse-orders/${orderId}`);
    await expectToPick(page, orderId);
    await expect(page.getByTestId("pick-scan-hint")).toBeVisible();
  }

  // The order on the pick page's order list as one to pick — still processed: its box drawn, no *not in Packing* line
  // (an order not processed is listed with its status badge instead, and no box).
  async function expectToPick(page: Page, orderId: string) {
    await expect(page.getByTestId(`pick-order-row-${orderId}`)).toBeVisible();
    await expect.soft(page.getByTestId(`pick-order-check-${orderId}`)).toBeVisible();
    await expect.soft(page.getByTestId(`pick-order-left-out-${orderId}`)).toHaveCount(0);
  }

  // Orders › ⋯ › Pindai untuk Ambil — the pick station (#182: a writer's door, in Scan Label's place; *Pindai untuk Kemas*
  // until hfrada's 61b116a7 — picked-stands-between-confirmed-and-packed: *the header — a desktop keeps Kemas and
  // Diserahkan as buttons, Ambil is the ⋯'s first line*), open and listening. A monitoring team keeps Scan Label; every
  // role here writes. a-scanned-code-is-a-row-with-its-answer: the station has no field any more — the scanner is heard
  // from the window, under its big listening icon (was: a label field that took the focus).
  async function openStation(page: Page) {
    await expect(page.getByTestId("warehouse-orders-scan-label")).toHaveCount(0);
    await page.getByTestId("warehouse-orders-actions").click();
    const door = page.getByTestId("warehouse-orders-pick-station");
    await expect(door).toContainText("Scan to Pick");
    await door.click();
    await expect(page.getByTestId("pick-station")).toBeVisible();
    await expect(page.getByTestId("pick-station-scan-hint")).toBeVisible();
  }

  // A scanned code's row in the station's list (a-scanned-code-is-a-row-with-its-answer: every code is a row, keyed by
  // the code — was `pick-station-order-<id>`, a row per order taken in).
  const stationRow = (page: Page, code: string) => page.getByTestId(`pick-station-row-${code}`);

  // A label scanned in the station as the crew's handheld scanner does — a burst of keys and Enter, no field — and the
  // ONE sound its answer made. Its row is on the list AT ONCE, before the answer (scanRows.tsx): a burst a slow machine
  // broke lists nothing and is scanned again (the same code twice would be one row, sounding `fulfilled`).
  async function scanInStation(page: Page, code: string): Promise<Sound> {
    const before = (await heard(page)).length;
    const row = stationRow(page, code);
    await expect(async () => {
      if ((await row.count()) > 0) return;
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.type(code);
      await page.keyboard.press("Enter");
      await expect(row).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
    await expect(row).not.toHaveAttribute("data-valid", "asking");
    await expect.poll(async () => (await heard(page)).length).toBe(before + 1);
    return (await heard(page))[before]!;
  }

  // The label's row in the station's list — alone, Valid — then *Pick List 1* (`pick-station-pick`, Daftar Ambil —
  // pick-is-one-act; was *Pick Orders 1*): the pick of that order, opened OVER the list as a dialog
  // (ambil-pesanan-is-a-dialog-and-its-page-stays — was the page `/warehouse-orders/pick?ids=<id>`); the station closes.
  async function pickFromStation(page: Page, code: string) {
    await expect(stationRow(page, code)).toHaveAttribute("data-valid", "valid");
    await expect.soft(page.getByTestId(/^pick-station-row-/)).toHaveCount(1);
    const pick = page.getByTestId("pick-station-pick");
    await expect(pick).toBeEnabled();
    await expect.soft(pick).toHaveText("Pick List 1");
    await pick.click();
    await expect(page.getByTestId("order-pick-dialog")).toBeVisible();
    await expect.soft(page.getByTestId("pick-station")).toHaveCount(0);
  }

  // Mark Packed (pick-order-set-packed since #183), and the server's answer to it. On the one pick page (#238) the order's
  // box is ticked first — tickable once every product of it is counted (checked-orders-are-marked-picked).
  // pick-is-one-act (61b116a7): the foot's marks are *Picked* (pick-order-set-picked, to the new Pengemasan) first and
  // *Packed* second; the givens' *set picked* is today's packed (#183), so *Packed* — what Mark Packed was — is pressed
  // here (*Picked* is the #575 regression's, at the end).
  async function setPicked(page: Page, orderId: string) {
    const box = page.getByTestId(`pick-order-check-${orderId}`);
    await box.click();
    await expect(box).toHaveAttribute("data-state", "checked");
    const button = page.getByTestId("pick-order-set-packed");
    await expect(button).toBeEnabled();
    const [answer] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith("/warehouse.selling.v1.OrderService/OrderStatusChange")),
      button.click(),
    ]);
    return answer;
  }

  // The order's box and both marks of the pick's foot are off (pick-is-one-act: *Picked* first, *Packed* second); *Packed*
  // pressed anyway, nothing is sent and the order stays processed. (*Picked* is not pressed: it is off too, and the
  // givens' mark is *Packed*.)
  async function expectCannotSetPicked(page: Page, orderId: string, sent: { n: number }) {
    const button = page.getByTestId("pick-order-set-packed");
    await expect.soft(button).toBeDisabled();
    await expect.soft(page.getByTestId("pick-order-set-picked")).toBeDisabled();
    await expect.soft(page.getByTestId(`pick-order-check-${orderId}`).locator("input")).toBeDisabled();
    await expect.soft(page.getByTestId("pick-scan-complete")).toHaveCount(0);
    const before = sent.n;
    await button.click({ force: true });
    await page.waitForTimeout(500);
    expect.soft(sent.n, "no status change sent").toBe(before);
    await expectToPick(page, orderId);
    expect.soft(await statusOf(page, ground.warehouse, orderId)).toBe("ORDER_STATUS_PROCESSED");
  }

  // No pick opened: a beat later the page is still Orders, the station still open over it with nothing in its list to
  // pick — no Valid row, Pick List off — and no pick anywhere, neither its dialog nor its page; no item scan anywhere.
  // a-scanned-code-is-a-row-with-its-answer (61b116a7): the refused label stays on the list as its one row — every code
  // is a row, none turned away — so the list is drawn and the scanner's icon gives way to it (was: no list, the icon back
  // — the-scan-icon-shows-only-before-a-list).
  async function expectNoPickPage(page: Page, code: string) {
    await page.waitForTimeout(800);
    await expect.soft(page).toHaveURL(/\/warehouse-orders$/);
    await expect.soft(page.getByTestId("pick-station")).toBeVisible();
    await expect.soft(page.locator("[data-testid^='pick-station-row-'][data-valid='valid']")).toHaveCount(0);
    await expect.soft(page.getByTestId(/^pick-station-row-/)).toHaveCount(1);
    await expect.soft(stationRow(page, code)).toBeVisible();
    await expect.soft(page.getByTestId("pick-station-pick")).toBeDisabled();
    await expect.soft(page.getByTestId("order-pick-dialog")).toHaveCount(0);
    await expect.soft(page.getByTestId("pick-order-page")).toHaveCount(0);
    await expect.soft(page.getByTestId("pick-list-table")).toHaveCount(0);
  }

  // The rack cells of one product's pick-list line — each a RackPill since hfrada's 85946fe4, whose rack NAME carries
  // `<its id>-name` and whose units circle `<its id>-count` (a-rack-is-a-pill-with-the-rack-icon, 🔄 2026-12-18) under
  // the same prefix: only the pills themselves are counted.
  const shelvesOf = (page: Page, productId: string) =>
    page
      .getByTestId(`pick-line-${productId}`)
      .locator(`[data-testid^='pick-shelf-${productId}-']:not([data-testid$='-name']):not([data-testid$='-count'])`);

  test(`${OWNER.given} validate package order (${COND_SCAN})`, async ({ page, browser }) => {
    await installEar(page);
    await signIn(page, username(OWNER.key), ground.warehouse);
    const orderId = ground.orders.scan;
    expect(await statusOf(page, ground.warehouse, orderId)).toBe("ORDER_STATUS_PROCESSED");

    // WHEN — Orders › ⋯ › Pindai untuk Ambil, the parcel's tracking number scanned.
    await page.goto("/warehouse-orders");
    await openStation(page);
    await scanInStation(page, RECEIPT);

    await test.step("then: pick page opens from receipt scan", async () => {
      // The order goes into the station's list — a-scanned-code-is-a-row-with-its-answer: the label's row, Valid, with
      // the order's #id, its AWB, its Order ID (was `pick-station-awb-<id>` / `-ref-<id>`); Pick List 1 is the pick with
      // it, over the list (ambil-pesanan-is-a-dialog-and-its-page-stays: was the page `/warehouse-orders/pick?ids=<id>`).
      const row = stationRow(page, RECEIPT);
      await expect.soft(row).toContainText(`#${orderId}`);
      await expect.soft(row).toContainText(RECEIPT);
      await expect.soft(row).toContainText(`ZOP${SUFFIX}SCAN`);
      await expect.soft(page.getByTestId(`pick-station-valid-${RECEIPT}`)).toHaveText("Valid");
      await pickFromStation(page, RECEIPT);
      await expect(page).toHaveURL(/\/warehouse-orders$/);
      // The pick of that one order, no other.
      await expect.soft(page.getByTestId(/^pick-order-row-\d+$/)).toHaveCount(1);
      await expect.soft(page.getByTestId("pick-list-table")).toContainText(SKU_ONE);
      await expectToPick(page, orderId);
      await expect(page.getByTestId("pick-scan-hint")).toBeVisible();
    });

    await test.step("then: pick page shows 1 rack for 1 product", async () => {
      await expect.soft(shelvesOf(page, ground.one)).toHaveCount(1);
      const shelf = page.getByTestId(`pick-shelf-${ground.one}-${ground.rackA}`);
      await expect.soft(shelf).toContainText(RACK_A);
      // a-rack-is-a-pill-with-the-rack-icon (🔄 2026-12-18): the quantity reads in the pill's filled circle, not as ×n.
      await expect.soft(shelf.getByTestId(`pick-shelf-${ground.one}-${ground.rackA}-count`)).toHaveText(String(QTY));
    });

    await test.step("then: every scanned item correct", async () => {
      // The product's card (its code, the units the order wants) and its count.
      const card = page.getByTestId(`pick-line-${ground.one}`);
      await expect.soft(card).toContainText(SKU_ONE);
      await expect.soft(card).toHaveAttribute("data-total", String(QTY));
      await expect(scanLine(page)).toHaveCount(1);
      const line = page.getByTestId(`pick-scan-line-${ground.one}`);
      // a-pick-card-shows-asked-and-scanned: the count is two figures, Asked and Scanned — the line's data-need /
      // data-have (was its text `n / QTY`).
      await expect.soft(line).toHaveAttribute("data-need", String(QTY));
      await expect.soft(line).toHaveAttribute("data-have", "0");
      const sounds: Sound[] = [];
      for (let n = 0; n < QTY; n += 1) {
        sounds.push(await scanAndHear(page, SKU_ONE));
        await expect.soft(page.getByTestId("pick-scan-problem")).toHaveCount(0);
        await expect.soft(line).toHaveAttribute("data-have", String(n + 1));
      }
      // Every scan the good sound — each-scan-answers-with-its-own-sound: *an item counted* is `correct` (was: the same
      // good oscillator tone each time).
      for (const sound of sounds) expect.soft(sound).toBe("correct");
      await expect(line).toHaveAttribute("data-exact", "true");
      await expect.soft(page.getByTestId("pick-scan-complete")).toBeVisible();
    });

    await test.step("then: status changed from processed to picked", async () => {
      const answer = await setPicked(page, orderId);
      expect.soft(answer.status()).toBe(200);
      // The page lists it as Packed now — no longer one to pick.
      await expect.soft(page.getByTestId(`pick-order-row-${orderId}`).getByTestId("order-status-5")).toBeVisible();
      expect.soft(await statusOf(page, ground.warehouse, orderId)).toBe("ORDER_STATUS_PACKED");
      await expectOnPickedTab(page, orderId);
    });

    await test.step("then: pick recorded in order timeline", async () => {
      await page.goto(`/orders/${orderId}`);
      await expect(page.getByTestId("order-detail-page")).toBeVisible();
      await page.getByTestId("order-detail-tab-timeline").click();
      await expect(page.getByTestId("order-detail-timeline")).toBeVisible();
      await expect.soft(page.getByTestId("order-timeline-packed")).toHaveCount(1);
      await expect.soft(page.getByTestId("order-timeline-packed-by")).toContainText(username(OWNER.key));
      // The scan's move, not a forced one (#182): no *forced, no scan* mark on it.
      await expect.soft(page.getByTestId("order-timeline-packed-forced")).toHaveCount(0);
    });

    await test.step("then: selling team sees order picked", async () => {
      const seller = await browser.newPage();
      await signIn(seller, SELLER_OWNER, ground.seller);
      await seller.goto(`/orders/${orderId}`);
      await expect(seller.getByTestId("order-detail-page")).toBeVisible();
      await expect.soft(seller.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "packed");
      await expect.soft(seller.getByTestId("section-timeline").getByTestId("order-timeline-packed")).toBeVisible();
      await seller.close();
    });

    await test.step("then: order can be handed over", async () => {
      // The pick page holds no order step since #238 (warehouse_order_pick_decision.md ›
      // the-pick-page-takes-any-number-of-orders: *no … order actions (confirm, hand over, …) — the order's page and the
      // list hold them*). a-rows-acts-are-all-in-its-menu-by-status (hfrada 61b116a7 — it replaces
      // the-rows-button-is-its-steps-main-action and a-rows-button-shows-only-from-1440: no width has the row's button):
      // the order's next step is the first move of its row's ⋯ on Orders › Packed, *Move forward to Handed over*
      // (ubah-status-is-boxes-with-their-counts' words; was the 1440 row button *Hand Over*).
      await page.goto("/warehouse-orders");
      await expect(page.getByTestId("pick-queue-table")).toBeVisible();
      await page.getByTestId("pick-tab-packed").click();
      await expect(page.getByTestId("pick-tab-packed")).toHaveAttribute("aria-selected", "true");
      const row = page.getByTestId(`pick-queue-row-${orderId}`);
      await expect(row).toBeVisible();
      await expect.soft(row.getByTestId("order-status-5")).toBeVisible();
      await page.getByTestId(`pick-queue-actions-${orderId}`).click();
      const advance = page.getByTestId(`pick-queue-move-${orderId}-handover`);
      await expect(advance).toContainText("Move forward to Handed over");
      // The move asks first (a-move-confirms-first-and-a-bulk-one-lists-its-orders) — the order named, Packed → Handed
      // over as badges — and runs on its yes. a-bulk-dialog-lists-its-orders-with-a-box-each: *one order alone keeps the
      // small dialog, its identity card and Status berubah* — the card names the order by its resi (was the message
      // naming its Order ID).
      await advance.click();
      const confirm = page.getByRole("alertdialog", { name: "Move forward to Handed over" });
      await expect(confirm).toBeVisible();
      await expect.soft(confirm.getByTestId("pick-queue-move-confirm-order")).toContainText(RECEIPT);
      const change = confirm.getByTestId("pick-queue-move-confirm-status");
      await expect.soft(change.getByTestId("pick-queue-move-confirm-status-from").getByTestId("order-status-5")).toBeVisible();
      await expect.soft(change.getByTestId("pick-queue-move-confirm-status-to").getByTestId("order-status-6")).toBeVisible();
      const [answer] = await Promise.all([
        page.waitForResponse((res) => res.url().endsWith("/warehouse.selling.v1.OrderService/OrderStatusChange")),
        confirm.getByTestId("confirm-action").click(),
      ]);
      expect.soft(answer.status()).toBe(200);
      await expect.soft(row).toHaveCount(0);
      expect.soft(await statusOf(page, ground.warehouse, orderId)).toBe("ORDER_STATUS_SHIPPING");
      await page.getByTestId("pick-tab-handover").click();
      await expect(page.getByTestId("pick-tab-handover")).toHaveAttribute("aria-selected", "true");
      await expect.soft(page.getByTestId(`pick-queue-row-${orderId}`).getByTestId("order-status-6")).toBeVisible();
    });
  });

  test(`${OWNER.given} validate package order (${COND_NOT_ON_ORDER})`, async ({ page }) => {
    await installEar(page);
    await signIn(page, username(OWNER.key), ground.warehouse);
    const orderId = ground.orders.notOnOrder;
    const sent = countMoves(page);

    // WHEN — on the pick page, one unit of the order's product, then ANOTHER product of the seller in place of the
    // second.
    await openPickPage(page, orderId);
    const line = scanLine(page);
    const good = await scanAndHear(page, SKU_ONE);
    // a-pick-card-shows-asked-and-scanned: the count's two figures (data-have / data-need — was the text `1 / 2`).
    await expect(line).toHaveAttribute("data-have", "1");
    await expect(line).toHaveAttribute("data-need", String(QTY));
    const wrong = await scanAndHear(page, SKU_TWO);

    await test.step("then: scan refused with wrong sound", async () => {
      expectWrongSound(wrong, good);
      await expect.soft(page.getByTestId("pick-scan-problem")).toContainText("Not on this order");
      await expect.soft(line).toHaveAttribute("data-have", "1");
      await expect.soft(line).toHaveAttribute("data-need", String(QTY));
      await expect.soft(line).not.toHaveAttribute("data-exact", "true");
    });

    await test.step("then: cannot set picked", async () => {
      await expectCannotSetPicked(page, orderId, sent);
    });
  });

  test(`${OWNER.given} validate package order (${COND_TOO_MANY})`, async ({ page }) => {
    await installEar(page);
    await signIn(page, username(OWNER.key), ground.warehouse);
    const orderId = ground.orders.tooMany;

    // WHEN — on the pick page, every unit scanned, then one more.
    await openPickPage(page, orderId);
    const line = scanLine(page);
    let good: Sound | undefined;
    for (let n = 0; n < QTY; n += 1) good = await scanAndHear(page, SKU_ONE);
    await expect(line).toHaveAttribute("data-exact", "true");
    const over = await scanAndHear(page, SKU_ONE);

    await test.step("regression: scan past the need refused with the already-full sound", async () => {
      // a-pick-card-shows-asked-and-scanned (hfrada 61b116a7): *a scan past the need sounds as already full, not as an
      // error* — the `fulfilled` file (each-scan-answers-with-its-own-sound: *already there — a product already full*),
      // told apart from the good scans' `correct` (was: the wrong tone, lower and longer). Still refused: the page says
      // why, and the count does not take it (the next then). The row's *wrong sound* is the conflict test below.
      expect.soft(good, "the good scan's sound").toBe("correct");
      expect.soft(over, "one past the need sounds as already full").toBe("fulfilled");
      await expect.soft(page.getByTestId("pick-scan-problem")).toContainText("more than ordered");
    });

    await test.step("then: item count stays at ordered quantity", async () => {
      // a-pick-card-shows-asked-and-scanned: the two figures, 2 scanned of 2 asked (was the text `2 / 2`).
      await expect.soft(line).toHaveAttribute("data-have", String(QTY));
      await expect.soft(line).toHaveAttribute("data-need", String(QTY));
      await expect.soft(line).toHaveAttribute("data-exact", "true");
      expect.soft(await statusOf(page, ground.warehouse, orderId)).toBe("ORDER_STATUS_PROCESSED");
    });
  });

  // The row's literal then (CONFLICT_OVER_SOUND): the same order — a pick's count lives on the page, nothing is written —
  // scanned full and once more, and the wrong sound asked for.
  test(`${OWNER.given} validate package order (${COND_TOO_MANY}) · conflict: scan refused with wrong sound`, async ({ page }) => {
    await installEar(page);
    await signIn(page, username(OWNER.key), ground.warehouse);
    const orderId = ground.orders.tooMany;

    // WHEN — on the pick page, every unit scanned, then one more.
    await openPickPage(page, orderId);
    const line = scanLine(page);
    for (let n = 0; n < QTY; n += 1) await scanAndHear(page, SKU_ONE);
    await expect(line).toHaveAttribute("data-exact", "true");
    const over = await scanAndHear(page, SKU_ONE);
    test.fail(true, CONFLICT_OVER_SOUND);

    await test.step("then: scan refused with wrong sound", async () => {
      expect(over, "one past the need makes the wrong sound").toBe("wrong");
    });
  });

  test(`${OWNER.given} validate package order (${COND_CANCELLED})`, async ({ page }) => {
    await installEar(page);
    await signIn(page, username(OWNER.key), ground.warehouse);
    const cancelled = ground.cancelled;
    const before = ground.orders.before;
    expect(await statusOf(page, ground.warehouse, cancelled)).toBe("ORDER_STATUS_CANCEL");

    // The parcel before it: a live, confirmed order's label, scanned — the good sound, and the order goes into the
    // station's list (its label's row, Valid); its ✕ (*Take off the list*; Lepas dari Meja until 688b32d2, Lewati until
    // 3fd4427b) takes it out again — nothing moves.
    await page.goto("/warehouse-orders");
    await openStation(page);
    const good = await scanInStation(page, BEFORE_RECEIPT);
    await expect(stationRow(page, BEFORE_RECEIPT)).toHaveAttribute("data-valid", "valid");
    await expect(stationRow(page, BEFORE_RECEIPT)).toContainText(`#${before}`);
    await page.getByTestId(`pick-station-remove-${BEFORE_RECEIPT}`).click();
    await expect(stationRow(page, BEFORE_RECEIPT)).toHaveCount(0);
    await expect(page.getByTestId("pick-station-scan-hint")).toBeVisible();

    // WHEN — Pindai untuk Ambil, the cancelled order's label scanned.
    const sound = await scanInStation(page, CANCELLED_RECEIPT);

    await test.step("then: scan marked with wrong sound", async () => {
      expectWrongSound(sound, good);
      // a-scanned-code-is-a-row-with-its-answer (61b116a7): every code is a row and none is turned away — the label's row
      // says it is not taken: Not valid (found, cancelled) or Not found (no order found), as the station's answer said
      // cancelled / none before (was `pick-station-result`'s data-state).
      const row = stationRow(page, CANCELLED_RECEIPT);
      await expect.soft(row).toHaveAttribute("data-valid", /^(invalid|notFound)$/);
      await expect.soft(row).toContainText(CANCELLED_RECEIPT);
      await expect.soft(page.getByTestId(`pick-station-valid-${CANCELLED_RECEIPT}`)).toHaveText(/^(Not valid|Not found)$/);
      // No order offered to pick (was: no open button on the answer): nothing on the list is Valid, Pick List counts
      // none and is off — the cancelled order is not taken in (was: not put into the list).
      await expect.soft(page.locator("[data-testid^='pick-station-row-'][data-valid='valid']")).toHaveCount(0);
      await expect.soft(page.getByTestId("pick-station-pick")).toHaveText("Pick List 0");
      await expect.soft(page.getByTestId("pick-station-pick")).toBeDisabled();
    });

    await test.step("then: no pick page opened", async () => {
      await expectNoPickPage(page, CANCELLED_RECEIPT);
      expect.soft(await statusOf(page, ground.warehouse, cancelled)).toBe("ORDER_STATUS_CANCEL");
      expect.soft(await statusOf(page, ground.warehouse, before), "its ✕ in the list moved nothing").toBe("ORDER_STATUS_PROCESSED");
    });
  });

  test(`${OWNER.given} validate package order (${COND_ALREADY})`, async ({ page, browser }) => {
    await installEar(page);
    await signIn(page, username(OWNER.key), ground.warehouse);
    const orderId = ground.orders.already;

    // GIVEN — the owner's page has every unit counted while the order is still processed …
    await openPickPage(page, orderId);
    for (let n = 0; n < QTY; n += 1) await scanAndHear(page, SKU_ONE);
    await expect(scanLine(page)).toHaveAttribute("data-exact", "true");
    // … and another person of the warehouse (its admin, on a page of their own) moves it to packed first.
    const otherPage = await browser.newPage();
    await signIn(otherPage, username(ANOTHER.key), ground.warehouse);
    const first = await api(otherPage, "selling.v1.OrderService/OrderStatusChange", {
      teamId: ground.warehouse,
      orderIds: [orderId],
      to: "ORDER_STATUS_PACKED",
    });
    expect((first.results as { moved?: boolean }[])[0]?.moved, "the other person's Mark Packed moved it").toBe(true);
    expect(await statusOf(page, ground.warehouse, orderId)).toBe("ORDER_STATUS_PACKED");

    // WHEN — Mark Packed, on the owner's page (the order's box ticked, then the button).
    const answer = await setPicked(page, orderId);

    await test.step("then: set picked refused", async () => {
      expect.soft(answer.status()).toBe(200);
      const body = (await answer.json()) as { results?: { moved?: boolean; refusedReason?: string }[] };
      expect.soft(body.results?.[0]?.moved ?? false, "the owner's Mark Packed moved nothing").toBe(false);
      // #575 (picked-stands-between-confirmed-and-packed, *two people, one order*): the pick says the status it read the
      // order at (`seen_statuses`: processed). The same move made twice is told first, before that seen check
      // (refuseMove: *already packed*); the screen's words come from the seen status (the next then).
      expect.soft(answer.request().postDataJSON(), "the pick said what it saw").toMatchObject({
        seenStatuses: { [orderId]: "ORDER_STATUS_PROCESSED" },
      });
      expect.soft(body.results?.[0]?.refusedReason ?? "").toContain("already packed");
      expect.soft(await statusOf(page, ground.warehouse, orderId)).toBe("ORDER_STATUS_PACKED");
      // Nothing written twice: the timeline still has ONE Packed step — the other person's.
      await otherPage.goto(`/orders/${orderId}`);
      await expect(otherPage.getByTestId("order-detail-page")).toBeVisible();
      await otherPage.getByTestId("order-detail-tab-timeline").click();
      await expect(otherPage.getByTestId("order-detail-timeline")).toBeVisible();
      await expect.soft(otherPage.getByTestId("order-timeline-packed")).toHaveCount(1);
      await expect.soft(otherPage.getByTestId("order-timeline-packed-by")).toContainText(username(ANOTHER.key));
      await expect.soft(otherPage.getByTestId("order-timeline-packed-by")).not.toContainText(username(OWNER.key));
    });

    await test.step("then: message says already packed", async () => {
      // picked-stands-between-confirmed-and-packed (hfrada 61b116a7) — *two people, one order: a move says the status its
      // screen read the order at; an order somebody moved since is refused, and the screen says where it is now*: the
      // toast names the order and says it is Packed now, changed since the page was opened (features/orders/seenStatus.ts
      // `refusalOf`, `orders.movedSince`) — the screen's words for *already packed* (the server's own reason, the then
      // above, is never shown as is).
      const toast = page.locator('[data-scope="toast"][data-part="root"]').filter({ hasText: "Could not record that step" });
      await expect(toast).toBeVisible();
      await expect(toast).toContainText(`ZOP${SUFFIX}ALREADY: now Packed — it changed since you opened it`);
    });

    await otherPage.close();
  });

  // #575 — the pick's *Picked* mark (pick-is-one-act: *Picked* first, to Pengemasan; *Packed* second). Not an acceptance
  // given (order.md's `picked` rows mean today's packed, #183): a REGRESSION of the server part,
  // docs/technical/frontend/warehouse_order_list_decision.md#picked-stands-between-confirmed-and-packed — a processed order
  // lands at Packing (ORDER_STATUS_PICKED, the Packing tab); a pending one goes too, its confirm written on the history
  // first, by the same person (*who confirmed an order is who is in charge of it, so that name is never missing*).
  test("regression #575: the pick's Picked mark moves the order to Packing — a pending one confirmed on the way, by the same person", async ({
    page,
  }) => {
    await installEar(page);
    await signIn(page, username(OWNER.key), ground.warehouse);
    type Log = { id?: string; status?: string; actorId?: string; forced?: boolean };

    // Every unit counted on the order's own pick, its box ticked, then *Picked* — and the server's answer.
    async function markPicked(orderId: string, seen: string) {
      await openPickPage(page, orderId);
      for (let n = 0; n < QTY; n += 1) await scanAndHear(page, SKU_ONE);
      await expect(scanLine(page)).toHaveAttribute("data-exact", "true");
      const box = page.getByTestId(`pick-order-check-${orderId}`);
      await box.click();
      await expect(box).toHaveAttribute("data-state", "checked");
      const mark = page.getByTestId("pick-order-set-picked");
      await expect.soft(mark).toContainText("Picked");
      await expect(mark).toBeEnabled();
      const [answer] = await Promise.all([
        page.waitForResponse((res) => res.url().endsWith("/warehouse.selling.v1.OrderService/OrderStatusChange")),
        mark.click(),
      ]);
      expect.soft(answer.status()).toBe(200);
      expect.soft(answer.request().postDataJSON(), "to Packing, saying what it saw").toMatchObject({
        orderIds: [orderId],
        to: "ORDER_STATUS_PICKED",
        seenStatuses: { [orderId]: seen },
      });
      const result = ((await answer.json()) as { results?: { moved?: boolean; refusedReason?: string }[] }).results?.[0];
      expect.soft(result?.moved, result?.refusedReason).toBe(true);
    }
    const logsOf = async (orderId: string) =>
      ((await api(page, "selling.v1.OrderService/OrderDetail", { teamId: ground.warehouse, orderId })).order.timelineLogs ?? []) as Log[];

    await test.step("a processed order: Picked lands it at Packing — the Packing tab lists it, not Packed", async () => {
      const orderId = ground.orders.markPicked;
      await markPicked(orderId, "ORDER_STATUS_PROCESSED");
      expect.soft(await statusOf(page, ground.warehouse, orderId)).toBe("ORDER_STATUS_PICKED");
      const logs = await logsOf(orderId);
      expect.soft(logs.filter((l) => l.status === "ORDER_STATUS_PICKED").map((l) => l.actorId), "one Packing row, the owner's").toEqual([
        ground.users[OWNER.key],
      ]);
      expect.soft(logs.filter((l) => l.status === "ORDER_STATUS_PACKED"), "no Packed row").toHaveLength(0);

      await page.goto(`/warehouse-orders?step=picked&q=ZOP${SUFFIX}MARKPICKED`);
      await expect.soft(page.getByTestId(`pick-queue-row-${orderId}`)).toBeVisible({ timeout: 15_000 });
      await expect.soft(page.getByTestId(`pick-queue-status-${orderId}`)).toHaveAttribute("data-status", "13");
    });

    await test.step("a pending order: Picked lands it at Packing too — its confirm written first, by the same person, never forced", async () => {
      const orderId = ground.pendPick;
      expect(await statusOf(page, ground.warehouse, orderId)).toBe("ORDER_STATUS_PENDING");
      await markPicked(orderId, "ORDER_STATUS_PENDING");
      expect.soft(await statusOf(page, ground.warehouse, orderId)).toBe("ORDER_STATUS_PICKED");
      const logs = await logsOf(orderId);
      const confirm = logs.filter((l) => l.status === "ORDER_STATUS_PROCESSED");
      const picked = logs.filter((l) => l.status === "ORDER_STATUS_PICKED");
      expect.soft(confirm.map((l) => l.actorId), "one confirm, the owner's").toEqual([ground.users[OWNER.key]]);
      expect.soft(picked.map((l) => l.actorId), "one Packing row, the owner's").toEqual([ground.users[OWNER.key]]);
      expect.soft(confirm.map((l) => l.forced ?? false), "a confirm is never forced").toEqual([false]);
      if (confirm.length === 1 && picked.length === 1) {
        expect.soft(Number(confirm[0]!.id), "the confirm is written first").toBeLessThan(Number(picked[0]!.id));
      }
    });
  });
});
