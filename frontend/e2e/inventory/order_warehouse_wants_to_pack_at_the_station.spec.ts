import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api } from "../shared/restock_helpers";

// ── THE PICK STATION (KEMAS PESANAN), THE ROW'S STATUS POPUP AND PAKSA DIKEMAS — backlog #182, end to end ─────────────
//
// No acceptance row covers the station, the popup or forcing yet (docs/acceptances/inventory/order.md 64–72 are the pick
// page's, order_warehouse_wants_to_pick.spec.ts reads them). So this file is a REGRESSION spec: its describe is named so
// the acceptance marker never matches it.
//
// Business rules:
// - docs/technical/frontend/warehouse_order_list_decision.md#the-pick-station-prototype-is-accepted (+ the-pick-station-
//   design-is-accepted, its 🔄 points 1–3): a WRITER's header door is **Kemas Pesanan** (en *Pack Orders*,
//   `warehouse-orders-pick-station`) in *Pindai Label*'s place; a MONITORING team keeps *Pindai Label*. The station: a
//   label scanned (or typed + Enter) opens its one Dikonfirmasi order INSIDE — ref, shop · customer, its racks, ONE table
//   *Produk · Jml · Rak · Dipindai*; an item not on the order or one too many is refused with the wrong sound; every line
//   exact → the order is **Dikemas by itself** (one OrderStatusChange), the green line, *N dikemas sesi ini* +1, the label
//   field ready. Footer: **Paksa Dikemas** (one confirm → the move sent `forced`), **Lewati** (clears), **Tandai
//   Dikemas** (off until exact). *Baru saja dikemas* lists the session's orders (a forced one marked *dipaksa, tanpa
//   scan*) with *Buka* (the pick page). Count and list are the browser TAB's (sessionStorage — a reload keeps them).
//   A label on several live orders lists each, opens none; an order not Dikonfirmasi shows its status and *Buka*; no
//   match → the wrong sound and a sentence.
// - …#a-row-status-popup-offers-picked-two-ways: a writer's Status badge (`pick-queue-status-<id>`) opens a popup with the
//   order's allowed moves (a move back asks its note inside); a Dikonfirmasi order adds *Kemas dengan scan* (the station
//   with that order inside) and *Paksa Dikemas*. A monitor's badge, and an order with no move left, stay plain.
//   *Ubah Langkah* (bulk) offers *Paksa Dikemas* when every ticked order is Dikonfirmasi — one confirm, one batch.
// - docs/business/inventory/order_decision.md#a-warehouse-may-force-an-order-to-picked-without-scanning (🔄 *Stored as a
//   mark*): `OrderStatusChange.forced` is allowed ONLY for the order's warehouse moving `processed → packed`; any other
//   move or side sent forced is refused for that order in words. The move's history line reads *Packed · forced, no
//   scan · by <who>* (`order-timeline-packed-forced`) on the warehouse's AND the seller's order detail.
// - #183 (the-picked-status-is-renamed-packed-inside-too): the status is `packed` — Dikemas / Packed, ORDER_STATUS_PACKED.
//
// One warehouse WRITER (warehouse:owner) works every station / popup / bulk check — the doors are the same for owner,
// admin and staff (canWrite). The monitor check is about the role: an admin team's owner working in the warehouse
// (order_warehouse_wants_to_work_the_order_list.spec.ts's monitor seat). The app runs in English here (locale en-US).
//
// THE GROUND (beforeAll, root, through the API): a seller (its return warehouse = the warehouse) with one shop; a
// warehouse with one rack holding products ONE and TWO (restocked onto it); the warehouse:owner, the seller's
// selling:owner (on the shop), and the monitor. One order per check, each with its own label (tracking number) and ref,
// walked by root to the status its check starts from — so every test stands alone.
test.describe("regression: the pick station, the row status popup and Paksa Dikemas (#182)", () => {
  test.describe.configure({ timeout: 180_000 });

  const PASSWORD = "e2e-station-pass-1";
  // Usernames, team codes and names carry this file's own prefixes (e2estn…, UQ…, "Stn") — SUFFIX is shared with every
  // file the worker runs.
  const OWNER = `e2estnown${SUFFIX}`;
  const OWNER_NAME = `Stn warehouse owner ${SUFFIX}`;
  const SELLER_OWNER = `e2estnsel${SUFFIX}`;
  const MONITOR = `e2estnmon${SUFFIX}`;
  const SELLER_CODE = `UQP${SUFFIX}`;
  const WH_CODE = `UQW${SUFFIX}`;
  const ADMIN_CODE = `UQM${SUFFIX}`;
  const SHOP_CODE = `UQK${SUFFIX}`;
  const PART_ONE = `UQE${SUFFIX}`;
  const PART_TWO = `UQF${SUFFIX}`;
  const RACK = `uq-a-${SUFFIX}`;
  const SHOP_NAME = `E2E Stn Shop ${SUFFIX}`;
  const refOf = (key: string) => `UQR${SUFFIX}${key.toUpperCase()}`;
  const labelOf = (key: string) => `UQL${SUFFIX}${key.toUpperCase()}`;
  const buyerOf = (key: string) => `E2E Stn Buyer ${key}`;
  // The label two live orders carry, and a label no order carries.
  const TWIN_LABEL = `UQL${SUFFIX}TWIN`;
  const NO_LABEL = `UQN${SUFFIX}NONE`;
  const REASON = `E2E stn: not on the rack ${SUFFIX}`;

  const MOVE = "selling.v1.OrderService/OrderStatusChange";
  const MOVE_URL = `/warehouse.${MOVE}`;

  type Walk = "pending" | "processed" | "packed" | "shipping";
  // Each check's order: its lines (product ONE / TWO × quantity), the status it starts from, and its label.
  const ORDERS: Record<string, { one: number; two?: number; walk: Walk; label?: string }> = {
    auto: { one: 2, two: 1, walk: "processed" }, // exact scans → Packed by itself; the reload
    force: { one: 2, walk: "processed" }, // Paksa Dikemas in the station + the history line
    skip: { one: 2, walk: "processed" }, // Lewati
    probe: { one: 1, walk: "processed" }, // a good tone to tell the wrong one by (then Lewati — it never moves)
    twinA: { one: 1, walk: "processed", label: TWIN_LABEL },
    twinB: { one: 1, walk: "processed", label: TWIN_LABEL },
    pending: { one: 1, walk: "pending" }, // not Dikonfirmasi
    back: { one: 1, walk: "processed" }, // the popup's move back with its note
    onward: { one: 1, walk: "packed" }, // the popup's move on
    shipped: { one: 1, walk: "shipping" }, // no move left — the plain badge
    popScan: { one: 2, walk: "processed" }, // Kemas dengan scan
    popForce: { one: 1, walk: "processed" }, // the popup's Paksa Dikemas
    bulkA: { one: 1, walk: "processed" },
    bulkB: { one: 1, walk: "processed" },
    bulkP: { one: 1, walk: "pending" },
    refuseW: { one: 1, walk: "pending" }, // the server: the warehouse's forced on another move
    refuseS: { one: 1, walk: "processed" }, // the server: the selling side's forced processed → packed
    refuseH: { one: 1, walk: "shipping" }, // the server: the selling side's forced on its own move
    mon: { one: 1, walk: "processed" }, // the monitor reads it
  };
  const ONE_STOCK = Object.values(ORDERS).reduce((n, o) => n + o.one, 0) + 4;
  const TWO_STOCK = 3;
  const UNIT_COST = 10_000;

  const ground = {
    seller: "",
    warehouse: "",
    rack: "",
    one: "",
    two: "",
    codeOne: "",
    codeTwo: "",
    orders: {} as Record<string, string>,
  };

  type Log = { status?: string; forced?: boolean; note?: string };
  type OrderRecord = { status: string; timelineLogs?: Log[] };
  type Sent = { orderIds?: string[]; to?: string; forced?: boolean; note?: string };
  type Result = { orderId: string; moved?: boolean; refusedReason?: string };

  async function signIn(page: Page, user: string, team: string) {
    await login(page, user, PASSWORD);
    await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), team);
  }

  // The order as the server keeps it, read in `team` (the warehouse by default).
  async function orderOf(page: Page, orderId: string, team = ground.warehouse): Promise<OrderRecord> {
    return (await api(page, "selling.v1.OrderService/OrderDetail", { teamId: team, orderId })).order as OrderRecord;
  }
  // The order's Packed history rows — `forced` as stored (proto3 JSON leaves a false out).
  const packedRows = (o: OrderRecord) => (o.timelineLogs ?? []).filter((l) => l.status === "ORDER_STATUS_PACKED");
  const forcedMarks = (o: OrderRecord) => packedRows(o).map((l) => l.forced ?? false);

  // Every status change the page sends, as it sent it.
  function watchMoves(page: Page): Sent[] {
    const sent: Sent[] = [];
    page.on("request", (req) => {
      if (req.url().endsWith(MOVE_URL)) sent.push(JSON.parse(req.postData() ?? "{}") as Sent);
    });
    return sent;
  }
  const answered = (page: Page) => page.waitForResponse((res) => res.url().endsWith(MOVE_URL));

  // THE SCANNER'S EAR (order_warehouse_wants_to_pick.spec.ts's): lib/beep.ts plays its two tones on the browser's
  // AudioContext; a stand-in records each tone's pitch and length and plays nothing. Installed before the app loads.
  type Tone = { type: string; hz: number; seconds: number };
  async function installEar(page: Page) {
    await page.addInitScript(() => {
      const heard: { type: string; hz: number; seconds: number }[] = [];
      (window as unknown as { __heard: typeof heard }).__heard = heard;
      class Ear {
        currentTime = 0;
        destination = {};
        createGain() {
          return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
        }
        createOscillator() {
          const osc: {
            type: string;
            frequency: { value: number };
            at: number;
            connect(): void;
            start(at: number): void;
            stop(at: number): void;
          } = {
            type: "sine",
            frequency: { value: 0 },
            at: 0,
            connect() {},
            start(at: number) {
              osc.at = at;
            },
            stop(at: number) {
              heard.push({ type: osc.type, hz: osc.frequency.value, seconds: at - osc.at });
            },
          };
          return osc;
        }
      }
      Object.defineProperty(window, "AudioContext", { value: Ear, configurable: true, writable: true });
    });
  }
  async function heard(page: Page): Promise<Tone[]> {
    return page.evaluate(() => (window as unknown as { __heard?: Tone[] }).__heard ?? []);
  }
  // One scan into a scan field — the station's label field or its item field — and the ONE tone it made.
  async function scanAndHear(page: Page, code: string, field = "pick-scan-input"): Promise<Tone> {
    const before = (await heard(page)).length;
    const input = page.getByTestId(field);
    await input.fill(code);
    await input.press("Enter");
    await expect.poll(async () => (await heard(page)).length).toBe(before + 1);
    return (await heard(page))[before]!;
  }
  // The wrong sound: the low, longer buzz — told apart from a good scan's tone the same page made.
  function expectWrongSound(tone: Tone, good: Tone) {
    expect.soft(tone.hz, "the wrong sound is lower than the good one").toBeLessThan(good.hz);
    expect.soft(tone.seconds, "the wrong sound is longer than the good one").toBeGreaterThan(good.seconds);
  }

  // A scan with no ear: the code, then Enter.
  async function scan(page: Page, field: string, code: string) {
    const input = page.getByTestId(field);
    await input.fill(code);
    await input.press("Enter");
  }

  // Orders › Kemas Pesanan, open and waiting for a label.
  async function openStation(page: Page) {
    await page.getByTestId("warehouse-orders-pick-station").click();
    await expect(page.getByTestId("pick-station")).toBeVisible();
    await expect(page.getByTestId("pick-station-label")).toBeVisible();
  }

  // A label scanned in the station and its order open inside, the item field waiting.
  async function openInside(page: Page, key: string) {
    await scan(page, "pick-station-label", labelOf(key));
    await expect(page.getByTestId("pick-station-order")).toHaveAttribute("data-order-id", ground.orders[key]!);
    await expect(page.getByTestId("pick-scan-input")).toBeVisible();
  }

  // A good tone first — the probe order's label (Dikonfirmasi: it opens inside) — then Lewati, which moves nothing.
  async function goodToneThenSkip(page: Page): Promise<Tone> {
    const good = await scanAndHear(page, labelOf("probe"), "pick-station-label");
    await expect(page.getByTestId("pick-station-order")).toHaveAttribute("data-order-id", ground.orders.probe!);
    await page.getByTestId("pick-station-skip").click();
    await expect(page.getByTestId("pick-station-label")).toBeVisible();
    return good;
  }

  // An item line of the order inside, by its product code.
  const lineOf = (page: Page, code: string) => page.locator(`[data-testid^='pick-scan-line-'][data-code='${code}']`);

  // The warehouse list narrowed to one order on a step's tab, and its row.
  async function rowOn(page: Page, step: string, key: string) {
    await page.goto(`/warehouse-orders?step=${step}&q=${refOf(key)}`);
    const row = page.getByTestId(`pick-queue-row-${ground.orders[key]}`);
    await expect(row).toBeVisible({ timeout: 15_000 });
    return row;
  }

  const forceConfirm = (page: Page) => page.getByRole("alertdialog", { name: "Force Packed without a scan?" });
  const toast = (page: Page, text: string) => page.locator('[data-scope="toast"][data-part="root"]').filter({ hasText: text });

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000);
    const page = await browser.newPage();
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);

    const team = async (name: string, teamCode: string, type: string) =>
      String((await api(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
    ground.seller = await team(`E2E Stn Seller ${SUFFIX}`, SELLER_CODE, "TEAM_TYPE_SELLING");
    ground.warehouse = await team(`E2E Stn Warehouse ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
    // The monitor's seat: an admin team's owner, a member of no warehouse (the-admin-team-monitors-read-only).
    const admin = await team(`E2E Stn Admin ${SUFFIX}`, ADMIN_CODE, "TEAM_TYPE_ADMIN");

    ground.rack = String(
      (await api(page, "inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: RACK, name: "E2E stn shelf A" })).rack.id,
    );
    await api(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 10, minFee: 0 });
    await api(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
      teamId: ground.seller,
      warehouseId: ground.warehouse,
    });

    await api(page, "user.v1.UserService/CreateUser", {
      teamId: ground.warehouse,
      username: OWNER,
      password: PASSWORD,
      name: OWNER_NAME,
      role: "ROLE_WAREHOUSE_OWNER",
    });
    await api(page, "user.v1.UserService/CreateUser", {
      teamId: admin,
      username: MONITOR,
      password: PASSWORD,
      name: `Stn monitor ${SUFFIX}`,
      role: "ROLE_ADMIN_OWNER",
    });
    const sellerOwner = String(
      (
        await api(page, "user.v1.UserService/CreateUser", {
          teamId: ground.seller,
          username: SELLER_OWNER,
          password: PASSWORD,
          name: `Stn selling owner ${SUFFIX}`,
          role: "ROLE_SELLING_OWNER",
        })
      ).user.id,
    );

    // Products ONE and TWO, restocked onto the rack (paid from the seller's own operational account).
    const category = await api(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Stn Cat ${SUFFIX}` });
    const product = async (part: string) =>
      (
        await api(page, "product.v1.ProductService/ProductCreate", {
          teamId: ground.seller,
          productCodePart: part,
          name: `E2E Stn ${part}`,
          categoryId: category.category.id,
        })
      ).product as { id: string; productCode: string };
    const one = await product(PART_ONE);
    const two = await product(PART_TWO);
    ground.one = String(one.id);
    ground.two = String(two.id);
    ground.codeOne = one.productCode;
    ground.codeTwo = two.productCode;

    const supplier = String(
      (await api(page, "supplier.v1.SupplierService/SupplierCreate", { teamId: ground.seller, name: `E2E Stn Supplier ${SUFFIX}` }))
        .supplier.id,
    );
    const account = String(
      (
        await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId: ground.seller,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E Stn BCA ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `E2E-UQ-${SUFFIX}`,
          openingBalance: 10_000_000,
          openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
        })
      ).account.id,
    );
    await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
      teamId: ground.seller,
      accountId: account,
      operational: true,
    });
    const stock = [
      { product: one, count: ONE_STOCK },
      { product: two, count: TWO_STOCK },
    ];
    const raised = await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: ground.seller,
      warehouseId: ground.warehouse,
      financeAccountId: account,
      items: stock.map((s) => ({
        productId: s.product.id,
        productCode: s.product.productCode,
        name: `E2E Stn ${s.product.productCode}`,
        count: s.count,
        total: UNIT_COST * s.count,
        supplierId: supplier,
      })),
    });
    await api(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: ground.warehouse,
      requestId: raised.request.id,
      lines: (raised.request.items as { id: string; productId: string }[]).map((item) => {
        const count = stock.find((s) => String(s.product.id) === String(item.productId))!.count;
        return { itemId: item.id, receivedCount: count, placements: [{ placementId: ground.rack, quantity: count }] };
      }),
    });

    const shop = String(
      (await api(page, "selling.v1.ShopService/ShopCreate", { teamId: ground.seller, name: SHOP_NAME, shopCode: SHOP_CODE, marketplace: "MARKETPLACE_SHOPEE" }))
        .shop.id,
    );
    await api(page, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.seller, shopId: shop, userId: sellerOwner });

    // The orders, placed by root, then walked to where each check starts.
    for (const [key, o] of Object.entries(ORDERS)) {
      const items = [{ productId: ground.one, productCode: ground.codeOne, name: `E2E Stn ${ground.codeOne}`, quantity: o.one }];
      if (o.two) items.push({ productId: ground.two, productCode: ground.codeTwo, name: `E2E Stn ${ground.codeTwo}`, quantity: o.two });
      const placed = await api(page, "selling.v1.OrderService/OrderCreate", {
        idempotencyKey: `e2e-stn-${SUFFIX}-${key}`,
        shipmentChannelId: "1",
        teamId: ground.seller,
        shopId: shop,
        warehouseId: ground.warehouse,
        customerName: buyerOf(key),
        platformTotal: 100_000,
        platformCreatedAtUnix: Math.floor(Date.now() / 1000),
        orderExternalRefId: refOf(key),
        receiptCode: o.label ?? labelOf(key),
        items,
      });
      ground.orders[key] = String(placed.order.id);
    }
    const walkTo = async (to: string, keys: string[]) => {
      const res = await api(page, MOVE, { teamId: ground.warehouse, orderIds: keys.map((k) => ground.orders[k]), to });
      for (const x of res.results as Result[]) {
        if (!x.moved) throw new Error(`${to} #${x.orderId}: ${x.refusedReason}`);
      }
    };
    const keysPast = (walks: Walk[]) => Object.keys(ORDERS).filter((k) => walks.includes(ORDERS[k]!.walk));
    await walkTo("ORDER_STATUS_PROCESSED", keysPast(["processed", "packed", "shipping"]));
    await walkTo("ORDER_STATUS_PACKED", keysPast(["packed", "shipping"]));
    await walkTo("ORDER_STATUS_SHIPPING", keysPast(["shipping"]));

    await page.close();
  });

  // ── the station ──────────────────────────────────────────────────────────────────────────────────────────────────────

  test("warehouse:owner packs at the station — every line exact moves the order to Packed by itself, counted and listed", async ({
    page,
  }) => {
    await installEar(page);
    await signIn(page, OWNER, ground.warehouse);
    const id = ground.orders.auto!;
    const sent = watchMoves(page);
    await page.goto("/warehouse-orders");

    await test.step("a writer's header door is Pack Orders, in Scan Label's place; the session starts at 0", async () => {
      await expect(page.getByTestId("warehouse-orders-pick-station")).toContainText("Pack Orders");
      await expect(page.getByTestId("warehouse-orders-scan-label")).toHaveCount(0);
      await openStation(page);
      await expect.soft(page.getByTestId("pick-station")).toContainText("Pack Orders");
      await expect(page.getByTestId("pick-station-count")).toHaveAttribute("data-count", "0");
      await expect.soft(page.getByTestId("pick-station-recent-empty")).toBeVisible();
    });

    const good = await scanAndHear(page, labelOf("auto"), "pick-station-label");

    await test.step("the label opens the order inside — its facts and ONE table: product, qty, rack, scanned", async () => {
      await expect(page.getByTestId("pick-station-order")).toHaveAttribute("data-order-id", id);
      await expect.soft(page.getByTestId("pick-station-label-locked")).toHaveValue(labelOf("auto"));
      await expect.soft(page.getByTestId("pick-station-order-ref")).toHaveText(refOf("auto"));
      await expect.soft(page.getByTestId("pick-station-order-who")).toContainText(SHOP_NAME);
      await expect.soft(page.getByTestId("pick-station-order-who")).toContainText(buyerOf("auto"));
      await expect(page.getByTestId("pick-scan-input")).toBeVisible();
      await expect.soft(page.locator("[data-testid^='pick-scan-line-']")).toHaveCount(2);
      await expect.soft(lineOf(page, ground.codeOne)).toHaveAttribute("data-quantity", "2");
      await expect.soft(lineOf(page, ground.codeTwo)).toHaveAttribute("data-quantity", "1");
      // Each line's rack, in the same table: the rack the take drew from, with how many to take from it.
      const rackOne = page.getByTestId(`pick-station-racks-${ground.one}-${ground.rack}`);
      await expect.soft(rackOne).toHaveAttribute("data-rack-code", RACK);
      await expect.soft(rackOne).toHaveAttribute("data-quantity", "2");
      await expect.soft(page.getByTestId(`pick-station-racks-${ground.two}-${ground.rack}`)).toHaveAttribute("data-quantity", "1");
      await expect.soft(page.getByTestId("pick-station-auto-note")).toBeVisible();
      await expect.soft(page.getByTestId("pick-station-set")).toBeDisabled();
    });

    await test.step("a wrong item and one too many are refused with the wrong sound; nothing moves", async () => {
      const wrong = await scanAndHear(page, `NOT-${SUFFIX}`);
      expectWrongSound(wrong, good);
      await expect.soft(page.getByTestId("pick-scan-problem")).toContainText("Not on this order");
      const one = lineOf(page, ground.codeOne);
      await scanAndHear(page, ground.codeOne);
      await scanAndHear(page, ground.codeOne);
      await expect(one).toHaveAttribute("data-exact", "true");
      const extra = await scanAndHear(page, ground.codeOne);
      expectWrongSound(extra, good);
      await expect.soft(page.getByTestId("pick-scan-problem")).toContainText("more than ordered");
      await expect.soft(one).toContainText("2 / 2");
      await expect.soft(page.getByTestId("pick-station-set")).toBeDisabled();
      expect.soft(sent, "nothing moved while a line is short").toHaveLength(0);
    });

    await test.step("every line exact → Packed by itself: one move, the green line, the count +1, the label field ready", async () => {
      const answer = answered(page);
      await scanAndHear(page, ground.codeTwo);
      expect.soft((await answer).status()).toBe(200);
      expect(sent).toHaveLength(1);
      expect.soft(sent[0]!.orderIds).toEqual([id]);
      expect.soft(sent[0]!.to).toBe("ORDER_STATUS_PACKED");
      expect.soft(sent[0]!.forced ?? false, "the scan's move is not forced").toBe(false);

      const done = page.getByTestId("pick-station-done");
      await expect(done).toBeVisible();
      await expect.soft(done).toContainText(`${refOf("auto")} packed — every item matches (3 of 3)`);
      await expect.soft(done).not.toHaveAttribute("data-forced", "true");
      await expect.soft(page.getByTestId("pick-station-order")).toHaveCount(0);
      await expect.soft(page.getByTestId("pick-station-count")).toHaveAttribute("data-count", "1");
      await expect.soft(page.getByTestId("pick-station-count")).toContainText("1 packed this session");
      await expect.soft(page.getByTestId("pick-station-label")).toBeFocused();
      const recent = page.getByTestId(`pick-station-recent-${id}`);
      await expect.soft(recent).toContainText(refOf("auto"));
      await expect.soft(recent).toContainText(SHOP_NAME);
      await expect.soft(page.getByTestId(`pick-station-recent-forced-${id}`)).toHaveCount(0);

      const record = await orderOf(page, id);
      expect.soft(record.status).toBe("ORDER_STATUS_PACKED");
      expect.soft(forcedMarks(record), "one Packed row, not forced").toEqual([false]);
    });

    await test.step("the count and the list are the browser tab's: a reload keeps them", async () => {
      await page.reload();
      await openStation(page);
      await expect.soft(page.getByTestId("pick-station-count")).toHaveAttribute("data-count", "1");
      await expect.soft(page.getByTestId(`pick-station-recent-${id}`)).toContainText(refOf("auto"));
      await expect.soft(page.getByTestId("pick-station-recent-empty")).toHaveCount(0);
    });

    await test.step("Open on the list's line opens the order's pick page", async () => {
      await page.getByTestId(`pick-station-recent-open-${id}`).click();
      await expect(page).toHaveURL(new RegExp(`/warehouse-orders/${id}$`));
      await expect.soft(page.getByTestId("order-status-5").first()).toBeVisible();
    });
  });

  test("warehouse:owner forces an order to Packed in the station — one confirm, the forced mark on both sides' history", async ({
    page,
    browser,
  }) => {
    await signIn(page, OWNER, ground.warehouse);
    const id = ground.orders.force!;
    const sent = watchMoves(page);
    await page.goto("/warehouse-orders");
    await openStation(page);
    await openInside(page, "force");
    // One unit of two scanned — not exact; forced anyway.
    await scan(page, "pick-scan-input", ground.codeOne);
    await expect(lineOf(page, ground.codeOne)).toContainText("1 / 2");
    const confirm = forceConfirm(page);

    await test.step("Force Packed asks one confirm naming the order and who; Cancel moves nothing", async () => {
      await page.getByTestId("pick-station-force").click();
      await expect(confirm).toBeVisible();
      await expect.soft(confirm).toContainText(`${refOf("force")} becomes Packed without its items scanned`);
      await expect.soft(confirm).toContainText(`forced, no scan by ${OWNER}`);
      await confirm.getByTestId("confirm-dismiss").click();
      await expect(confirm).toBeHidden();
      await expect.soft(page.getByTestId("pick-station-order")).toHaveAttribute("data-order-id", id);
      expect.soft(sent, "a cancelled confirm sends nothing").toHaveLength(0);
    });

    await test.step("confirmed: the move is sent forced — Packed, marked forced on the station's list", async () => {
      await page.getByTestId("pick-station-force").click();
      await expect(confirm).toBeVisible();
      const answer = answered(page);
      await confirm.getByTestId("confirm-action").click();
      expect.soft((await answer).status()).toBe(200);
      expect(sent).toHaveLength(1);
      expect.soft(sent[0]).toMatchObject({ orderIds: [id], to: "ORDER_STATUS_PACKED", forced: true });

      const done = page.getByTestId("pick-station-done");
      await expect(done).toHaveAttribute("data-forced", "true");
      await expect.soft(done).toContainText(`${refOf("force")} packed — forced, no scan.`);
      await expect.soft(page.getByTestId("pick-station-count")).toHaveAttribute("data-count", "1");
      await expect.soft(page.getByTestId(`pick-station-recent-forced-${id}`)).toHaveText("forced, no scan");
      await expect.soft(page.getByTestId("pick-station-label")).toBeVisible();

      const record = await orderOf(page, id);
      expect.soft(record.status).toBe("ORDER_STATUS_PACKED");
      expect.soft(forcedMarks(record), "its Packed row stored forced").toEqual([true]);
    });

    await test.step("the warehouse's order detail: Packed · forced, no scan · by <who>", async () => {
      await page.goto(`/orders/${id}`);
      await expect(page.getByTestId("order-detail-page")).toBeVisible();
      await page.getByTestId("order-detail-tab-timeline").click();
      await expect(page.getByTestId("order-detail-timeline")).toBeVisible();
      await expect(page.getByTestId("order-timeline-packed")).toHaveCount(1);
      await expect.soft(page.getByTestId("order-timeline-packed")).toContainText(`Packed · forced, no scan · by ${OWNER_NAME}`);
      await expect.soft(page.getByTestId("order-timeline-packed-forced")).toContainText(`forced, no scan · by ${OWNER_NAME}`);
    });

    await test.step("the seller's order detail: the same line", async () => {
      const seller = await browser.newPage();
      await signIn(seller, SELLER_OWNER, ground.seller);
      await seller.goto(`/orders/${id}`);
      await expect(seller.getByTestId("order-detail-page")).toBeVisible();
      const history = seller.getByTestId("section-timeline");
      await expect.soft(history.getByTestId("order-timeline-packed")).toContainText(`Packed · forced, no scan · by ${OWNER_NAME}`);
      await expect.soft(history.getByTestId("order-timeline-packed-forced")).toContainText(`forced, no scan · by ${OWNER_NAME}`);
      await seller.close();
    });
  });

  test("warehouse:owner skips an order in the station — Skip clears it unchanged, the label field ready", async ({ page }) => {
    await signIn(page, OWNER, ground.warehouse);
    const id = ground.orders.skip!;
    const sent = watchMoves(page);
    await page.goto("/warehouse-orders");
    await openStation(page);
    await openInside(page, "skip");
    await scan(page, "pick-scan-input", ground.codeOne);
    await expect(lineOf(page, ground.codeOne)).toContainText("1 / 2");

    await page.getByTestId("pick-station-skip").click();

    await expect(page.getByTestId("pick-station-order")).toHaveCount(0);
    await expect(page.getByTestId("pick-station-label")).toBeEditable();
    await expect.soft(page.getByTestId("pick-station-label-locked")).toHaveCount(0);
    await expect.soft(page.getByTestId("pick-station-result")).toHaveCount(0);
    await expect.soft(page.getByTestId("pick-station-count")).toHaveAttribute("data-count", "0");
    await expect.soft(page.getByTestId("pick-station-recent-empty")).toBeVisible();
    expect.soft(sent, "Skip moves nothing").toHaveLength(0);
    expect.soft((await orderOf(page, id)).status).toBe("ORDER_STATUS_PROCESSED");

    // Scanned again, it opens afresh: the scan Skip dropped is not kept.
    await openInside(page, "skip");
    await expect.soft(lineOf(page, ground.codeOne)).toContainText("0 / 2");
  });

  test("warehouse:owner scans a label two live orders carry — each listed with Open, none opened", async ({ page }) => {
    await installEar(page);
    await signIn(page, OWNER, ground.warehouse);
    const twins = [ground.orders.twinA!, ground.orders.twinB!];
    await page.goto("/warehouse-orders");
    await openStation(page);
    const good = await goodToneThenSkip(page);

    const tone = await scanAndHear(page, TWIN_LABEL, "pick-station-label");

    expectWrongSound(tone, good);
    await expect(page.getByTestId("pick-station-result")).toHaveAttribute("data-state", "several");
    await expect.soft(page.getByTestId("pick-station-several")).toContainText(`Several orders carry ${TWIN_LABEL}`);
    for (const [id, key] of [
      [twins[0]!, "twinA"],
      [twins[1]!, "twinB"],
    ] as const) {
      const match = page.getByTestId(`pick-station-match-${id}`);
      await expect.soft(match).toContainText(refOf(key));
      await expect.soft(match.getByTestId("order-status-2")).toBeVisible();
      await expect.soft(page.getByTestId(`pick-station-match-open-${id}`)).toBeVisible();
    }
    await expect.soft(page.getByTestId("pick-station-order")).toHaveCount(0);
    await expect.soft(page.getByTestId("pick-scan-input")).toHaveCount(0);
    for (const id of twins) expect.soft((await orderOf(page, id)).status).toBe("ORDER_STATUS_PROCESSED");

    // The crew picks one: its Open is that order's pick page.
    await page.getByTestId(`pick-station-match-open-${twins[0]}`).click();
    await expect(page).toHaveURL(new RegExp(`/warehouse-orders/${twins[0]}$`));
  });

  test("warehouse:owner scans the label of an order not Confirmed — its status and Open, nothing to scan", async ({ page }) => {
    await installEar(page);
    await signIn(page, OWNER, ground.warehouse);
    const id = ground.orders.pending!;
    await page.goto("/warehouse-orders");
    await openStation(page);
    const good = await goodToneThenSkip(page);

    const tone = await scanAndHear(page, labelOf("pending"), "pick-station-label");

    expectWrongSound(tone, good);
    await expect(page.getByTestId("pick-station-result")).toHaveAttribute("data-state", "elsewhere");
    const found = page.getByTestId("pick-station-elsewhere");
    await expect.soft(found).toHaveAttribute("data-status", "1");
    await expect.soft(found).toContainText(refOf("pending"));
    await expect.soft(found).toContainText(SHOP_NAME);
    await expect.soft(found).toContainText("Nothing to pack here: only a Confirmed order is packed in the station.");
    await expect.soft(found.getByTestId("order-status-1")).toBeVisible();
    await expect.soft(page.getByTestId("pick-station-order")).toHaveCount(0);
    await expect.soft(page.getByTestId("pick-scan-input")).toHaveCount(0);

    await page.getByTestId("pick-station-elsewhere-open").click();
    await expect(page).toHaveURL(new RegExp(`/warehouse-orders/${id}$`));
    await expect.soft(page.getByTestId("order-status-1").first()).toBeVisible();
    expect.soft((await orderOf(page, id)).status).toBe("ORDER_STATUS_PENDING");
  });

  test("warehouse:owner scans a label no order carries — the wrong sound and a sentence", async ({ page }) => {
    await installEar(page);
    await signIn(page, OWNER, ground.warehouse);
    await page.goto("/warehouse-orders");
    await openStation(page);
    const good = await goodToneThenSkip(page);

    const tone = await scanAndHear(page, NO_LABEL, "pick-station-label");

    expectWrongSound(tone, good);
    const result = page.getByTestId("pick-station-result");
    await expect(result).toHaveAttribute("data-state", "none");
    await expect.soft(result).toContainText(`No order of this warehouse carries ${NO_LABEL}.`);
    await expect.soft(page.getByTestId("pick-station-order")).toHaveCount(0);
    await expect.soft(page.getByTestId("pick-station-elsewhere")).toHaveCount(0);
    await expect.soft(page.locator("[data-testid^='pick-station-match-']")).toHaveCount(0);
    await expect.soft(page).toHaveURL(/\/warehouse-orders$/);
    await expect.soft(page.getByTestId("pick-station-label")).toBeEditable();
  });

  // ── the row's status popup ───────────────────────────────────────────────────────────────────────────────────────────

  test("warehouse:owner moves a Confirmed order back from its status popup — the move back asks its note", async ({ page }) => {
    await signIn(page, OWNER, ground.warehouse);
    const id = ground.orders.back!;
    const sent = watchMoves(page);
    await rowOn(page, "confirm", "back");

    const badge = page.getByTestId(`pick-queue-status-${id}`);
    await expect(badge).toHaveAttribute("data-status", "2");
    await badge.click();
    const popup = page.getByTestId(`pick-queue-status-popup-${id}`);
    await expect(popup).toBeVisible();

    await test.step("a Confirmed order's popup: Pack with scan, Force Packed, and its one move — back", async () => {
      await expect.soft(popup).toContainText(`Change status · ${refOf("back")}`);
      await expect.soft(page.getByTestId(`pick-queue-status-scan-${id}`)).toContainText("Pack with scan");
      await expect.soft(page.getByTestId(`pick-queue-status-force-${id}`)).toContainText("Force Packed");
      await expect.soft(page.getByTestId(`pick-queue-status-move-${id}-toConfirm`)).toBeVisible();
      await expect.soft(page.locator(`[data-testid^='pick-queue-status-move-${id}-']`)).toHaveCount(1);
    });

    await test.step("the move back asks its note — off until one is written, then the order goes back with it", async () => {
      await page.getByTestId(`pick-queue-status-move-${id}-toConfirm`).click();
      await expect(page.getByTestId(`pick-queue-status-back-${id}`)).toContainText("The order goes back to the queue");
      const go = page.getByTestId(`pick-queue-status-back-confirm-${id}`);
      await expect(go).toBeDisabled();
      await page.getByTestId(`pick-queue-status-reason-${id}`).fill(REASON);
      await expect(go).toBeEnabled();
      const answer = answered(page);
      await go.click();
      expect.soft((await answer).status()).toBe(200);
      expect(sent).toHaveLength(1);
      expect.soft(sent[0]).toMatchObject({ orderIds: [id], to: "ORDER_STATUS_PENDING", note: REASON });
      expect.soft(sent[0]!.forced ?? false).toBe(false);

      const record = await orderOf(page, id);
      expect.soft(record.status).toBe("ORDER_STATUS_PENDING");
      expect
        .soft((record.timelineLogs ?? []).filter((l) => l.status === "ORDER_STATUS_PENDING" && l.note === REASON).length, "the move back kept its note")
        .toBe(1);
      // The list re-reads: the order has left Confirmed.
      await expect.soft(page.getByTestId(`pick-queue-row-${id}`)).toHaveCount(0);
    });
  });

  test("warehouse:owner moves a Packed order on from its popup; a handed-over order keeps the plain badge", async ({ page }) => {
    await signIn(page, OWNER, ground.warehouse);
    const id = ground.orders.onward!;
    const sent = watchMoves(page);
    await rowOn(page, "packed", "onward");

    await page.getByTestId(`pick-queue-status-${id}`).click();
    await expect(page.getByTestId(`pick-queue-status-popup-${id}`)).toBeVisible();
    // A Packed order's moves: on to Handed over, or back — no scan, no force (those are a Confirmed order's).
    await expect.soft(page.getByTestId(`pick-queue-status-move-${id}-handover`)).toContainText("Handed over");
    await expect.soft(page.getByTestId(`pick-queue-status-move-${id}-toConfirm`)).toBeVisible();
    await expect.soft(page.getByTestId(`pick-queue-status-scan-${id}`)).toHaveCount(0);
    await expect.soft(page.getByTestId(`pick-queue-status-force-${id}`)).toHaveCount(0);

    const answer = answered(page);
    await page.getByTestId(`pick-queue-status-move-${id}-handover`).click();
    expect.soft((await answer).status()).toBe(200);
    expect.soft(sent[0]).toMatchObject({ orderIds: [id], to: "ORDER_STATUS_SHIPPING" });
    expect.soft((await orderOf(page, id)).status).toBe("ORDER_STATUS_SHIPPING");
    await expect.soft(page.getByTestId(`pick-queue-row-${id}`)).toHaveCount(0);

    // An order with no move left here (handed over): the plain badge, no popup.
    const shipped = ground.orders.shipped!;
    const row = await rowOn(page, "handover", "shipped");
    await expect(row.getByTestId("order-status-6")).toBeVisible();
    await expect.soft(page.getByTestId(`pick-queue-status-${shipped}`)).toHaveCount(0);
  });

  test("warehouse:owner packs a row with scan from its popup — the station opens with that order inside", async ({ page }) => {
    await signIn(page, OWNER, ground.warehouse);
    const id = ground.orders.popScan!;
    const sent = watchMoves(page);
    await rowOn(page, "confirm", "popScan");

    await page.getByTestId(`pick-queue-status-${id}`).click();
    await page.getByTestId(`pick-queue-status-scan-${id}`).click();

    await expect(page.getByTestId("pick-station")).toBeVisible();
    await expect(page.getByTestId("pick-station-order")).toHaveAttribute("data-order-id", id);
    await expect.soft(page.getByTestId("pick-station-label-locked")).toHaveValue(refOf("popScan"));
    await expect.soft(page.getByTestId("pick-station-order-ref")).toHaveText(refOf("popScan"));
    await expect(page.getByTestId("pick-scan-input")).toBeVisible();
    await expect.soft(page.getByTestId("pick-scan-input")).toBeFocused();

    await scan(page, "pick-scan-input", ground.codeOne);
    const answer = answered(page);
    await scan(page, "pick-scan-input", ground.codeOne);
    expect.soft((await answer).status()).toBe(200);
    expect.soft(sent).toHaveLength(1);
    expect.soft(sent[0]!.forced ?? false, "packed with the scan, not forced").toBe(false);
    await expect.soft(page.getByTestId("pick-station-done")).toContainText(`${refOf("popScan")} packed — every item matches (2 of 2)`);
    await expect.soft(page.getByTestId("pick-station-count")).toHaveAttribute("data-count", "1");
    await expect.soft(page.getByTestId(`pick-station-recent-${id}`)).toBeVisible();
    const record = await orderOf(page, id);
    expect.soft(record.status).toBe("ORDER_STATUS_PACKED");
    expect.soft(forcedMarks(record)).toEqual([false]);

    // Closed, the list has re-read: the order has left Confirmed.
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("pick-station")).toBeHidden();
    await expect.soft(page.getByTestId(`pick-queue-row-${id}`)).toHaveCount(0);
  });

  test("warehouse:owner forces a row to Packed from its popup — one confirm, the move sent forced", async ({ page }) => {
    await signIn(page, OWNER, ground.warehouse);
    const id = ground.orders.popForce!;
    const sent = watchMoves(page);
    await rowOn(page, "confirm", "popForce");

    await page.getByTestId(`pick-queue-status-${id}`).click();
    await page.getByTestId(`pick-queue-status-force-${id}`).click();
    const confirm = forceConfirm(page);
    await expect(confirm).toBeVisible();
    await expect.soft(confirm).toContainText(`${refOf("popForce")} becomes Packed without its items scanned`);
    await expect.soft(confirm).toContainText(`forced, no scan by ${OWNER}`);
    expect.soft(sent, "nothing sent before the confirm").toHaveLength(0);

    const answer = answered(page);
    await confirm.getByTestId("confirm-action").click();
    expect.soft((await answer).status()).toBe(200);
    expect(sent).toHaveLength(1);
    expect.soft(sent[0]).toMatchObject({ orderIds: [id], to: "ORDER_STATUS_PACKED", forced: true });
    await expect.soft(toast(page, `${refOf("popForce")} packed — forced, no scan.`)).toBeVisible();
    const record = await orderOf(page, id);
    expect.soft(record.status).toBe("ORDER_STATUS_PACKED");
    expect.soft(forcedMarks(record), "its Packed row stored forced").toEqual([true]);
    await expect.soft(page.getByTestId(`pick-queue-row-${id}`)).toHaveCount(0);
  });

  // ── Ubah Langkah (bulk) ──────────────────────────────────────────────────────────────────────────────────────────────

  test("warehouse:owner forces the ticked Confirmed orders to Packed with Change Step — one confirm, one call", async ({ page }) => {
    await signIn(page, OWNER, ground.warehouse);
    const [a, b, p] = [ground.orders.bulkA!, ground.orders.bulkB!, ground.orders.bulkP!];
    const sent = watchMoves(page);
    await page.goto(`/warehouse-orders?step=all&q=UQR${SUFFIX}BULK`);
    for (const id of [a, b, p]) await expect(page.getByTestId(`pick-queue-row-${id}`)).toBeVisible({ timeout: 15_000 });

    await test.step("a pending order ticked: Change Step offers its own move, never Force Packed", async () => {
      await page.getByTestId(`pick-queue-select-${p}`).click();
      await page.getByTestId("pick-queue-bulk-move").click();
      await expect(page.getByTestId("pick-queue-bulk-move-confirm")).toBeVisible();
      await expect.soft(page.getByTestId("pick-queue-bulk-force")).toHaveCount(0);
      await page.keyboard.press("Escape");
      // With a Confirmed one ticked beside it, the two share no move and Force Packed is not for both: nothing to offer.
      await page.getByTestId(`pick-queue-select-${a}`).click();
      await expect(page.getByTestId("pick-queue-bulk-count")).toHaveText("2 selected");
      await expect.soft(page.getByTestId("pick-queue-bulk-move")).toBeDisabled();
      await page.getByTestId(`pick-queue-select-${p}`).click();
    });

    await test.step("every ticked order Confirmed: Force Packed — one confirm with how many and who, one forced call", async () => {
      await page.getByTestId(`pick-queue-select-${b}`).click();
      await expect(page.getByTestId("pick-queue-bulk-count")).toHaveText("2 selected");
      await page.getByTestId("pick-queue-bulk-move").click();
      await expect.soft(page.getByTestId("pick-queue-bulk-move-toConfirm")).toBeVisible();
      await page.getByTestId("pick-queue-bulk-force").click();
      const confirm = forceConfirm(page);
      await expect(confirm).toBeVisible();
      await expect.soft(confirm).toContainText("2 orders become Packed without their items scanned");
      await expect.soft(confirm).toContainText(`forced, no scan by ${OWNER}`);
      const answer = answered(page);
      await confirm.getByTestId("confirm-action").click();
      const res = await answer;
      expect.soft(res.status()).toBe(200);
      expect(sent, "ONE call for both").toHaveLength(1);
      expect.soft([...(sent[0]!.orderIds ?? [])].sort()).toEqual([a, b].sort());
      expect.soft(sent[0]!.to).toBe("ORDER_STATUS_PACKED");
      expect.soft(sent[0]!.forced).toBe(true);
      const results = ((await res.json()) as { results: Result[] }).results;
      for (const x of results) expect.soft(x.moved, `#${x.orderId}: ${x.refusedReason}`).toBe(true);

      for (const id of [a, b]) {
        const record = await orderOf(page, id);
        expect.soft(record.status).toBe("ORDER_STATUS_PACKED");
        expect.soft(forcedMarks(record), `#${id}'s Packed row stored forced`).toEqual([true]);
      }
      expect.soft((await orderOf(page, p)).status, "the unticked pending order stays").toBe("ORDER_STATUS_PENDING");
    });
  });

  // ── a monitoring team ────────────────────────────────────────────────────────────────────────────────────────────────

  test("admin:owner monitoring the warehouse keeps Scan Label and a plain status badge — no station, no popup", async ({ page }) => {
    await signIn(page, MONITOR, ground.warehouse);
    const id = ground.orders.mon!;
    const row = await rowOn(page, "confirm", "mon");

    await expect(page.getByTestId("warehouse-orders-scan-label")).toBeVisible();
    await expect(page.getByTestId("warehouse-orders-pick-station")).toHaveCount(0);
    await expect(row.getByTestId("order-status-2")).toBeVisible();
    await expect(page.getByTestId(`pick-queue-status-${id}`)).toHaveCount(0);
    await expect.soft(page.getByTestId("pick-queue-bulk-move")).toHaveCount(0);

    // The monitor's Scan Label opens the order's pick page, to read.
    await page.getByTestId("warehouse-orders-scan-label").click();
    await scan(page, "scan-label-input", labelOf("mon"));
    await expect(page).toHaveURL(new RegExp(`/warehouse-orders/${id}$`));
    await expect.soft(page.getByTestId("pick-scan")).toHaveCount(0);
    await expect.soft(page.getByTestId("pick-order-set-packed")).toHaveCount(0);
    expect.soft((await orderOf(page, id)).status).toBe("ORDER_STATUS_PROCESSED");
  });

  // ── the server ───────────────────────────────────────────────────────────────────────────────────────────────────────

  test("the server takes forced only on a warehouse's processed → packed — any other move or side is refused in words", async ({
    page,
    browser,
  }) => {
    await signIn(page, OWNER, ground.warehouse);
    const move = async (p: Page, team: string, key: string, to: string, extra: Record<string, unknown> = {}) =>
      ((await api(p, MOVE, { teamId: team, orderIds: [ground.orders[key]], to, ...extra })).results as Result[])[0]!;

    await test.step("the warehouse: forced on pending → processed is refused; the same move unforced lands", async () => {
      const refused = await move(page, ground.warehouse, "refuseW", "ORDER_STATUS_PROCESSED", { forced: true });
      expect.soft(refused.moved ?? false).toBe(false);
      expect.soft(refused.refusedReason ?? "").toContain("only a processed order moving to packed can be forced, not pending to processed");
      expect.soft((await orderOf(page, ground.orders.refuseW!)).status).toBe("ORDER_STATUS_PENDING");
      // The flag alone was refused: the plain move is the warehouse's to make.
      const plain = await move(page, ground.warehouse, "refuseW", "ORDER_STATUS_PROCESSED");
      expect.soft(plain.moved, plain.refusedReason).toBe(true);
    });

    await test.step("the warehouse: forced on a move back (processed → pending, with its note) is refused", async () => {
      const refused = await move(page, ground.warehouse, "refuseW", "ORDER_STATUS_PENDING", { forced: true, note: REASON });
      expect.soft(refused.moved ?? false).toBe(false);
      expect.soft(refused.refusedReason ?? "").toContain("only a processed order moving to packed can be forced, not processed to pending");
      const record = await orderOf(page, ground.orders.refuseW!);
      expect.soft(record.status).toBe("ORDER_STATUS_PROCESSED");
      expect.soft((record.timelineLogs ?? []).filter((l) => l.forced).length, "no forced row stored").toBe(0);
    });

    const seller = await browser.newPage();
    await signIn(seller, SELLER_OWNER, ground.seller);
    try {
      await test.step("the selling side: forced processed → packed is refused — the move is the warehouse's", async () => {
        const refused = await move(seller, ground.seller, "refuseS", "ORDER_STATUS_PACKED", { forced: true });
        expect.soft(refused.moved ?? false).toBe(false);
        expect.soft(refused.refusedReason ?? "").toContain("only the warehouse moves processed to packed");
        expect.soft((await orderOf(seller, ground.orders.refuseS!, ground.seller)).status).toBe("ORDER_STATUS_PROCESSED");
      });

      await test.step("the selling side: forced on its own move (shipping → shipped) is refused", async () => {
        const refused = await move(seller, ground.seller, "refuseH", "ORDER_STATUS_SHIPPED", { forced: true });
        expect.soft(refused.moved ?? false).toBe(false);
        expect.soft(refused.refusedReason ?? "").toContain("only a processed order moving to packed can be forced, not shipping to shipped");
        expect.soft((await orderOf(seller, ground.orders.refuseH!, ground.seller)).status).toBe("ORDER_STATUS_SHIPPING");
      });
    } finally {
      await seller.close();
    }
  });
});
