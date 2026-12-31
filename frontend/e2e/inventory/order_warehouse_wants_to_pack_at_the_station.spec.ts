import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api } from "../shared/restock_helpers";

// ── PINDAI UNTUK AMBIL (THE PICK STATION, *Pindai untuk Kemas* until hfrada 61b116a7), THE ROW'S STATUS POPUP AND PAKSA DIKEMAS — backlog #182, end to end
//
// No acceptance row covers the station, the popup or forcing yet (docs/acceptances/inventory/order.md 64–72 are the pick
// page's, order_warehouse_wants_to_pick.spec.ts reads them). So this file is a REGRESSION spec: its describe is named so
// the acceptance marker never matches it.
//
// Business rules:
// - docs/technical/frontend/warehouse_order_list_decision.md#the-pick-station-prototype-is-accepted (+ the-pick-station-
//   design-is-accepted): a WRITER's header door is the pick station (`warehouse-orders-pick-station`) in *Pindai Label*'s
//   place; a MONITORING team keeps *Pindai Label*. …#picked-stands-between-confirmed-and-packed (hfrada 61b116a7): the
//   station gathers orders for ONE pick and is **Pindai untuk Ambil** (en *Scan to Pick*) — valid: any order still to
//   pick (Perlu konfirmasi, Pengambilan, Pengemasan — features/picking/pickable.ts); *Pindai untuk Kemas* is another
//   dialog now. The header: a desktop keeps *Kemas* and *Diserahkan* as buttons, *Ambil* is the header ⋯'s first line.
// - …#a-scanned-code-is-a-row-with-its-answer (it replaced the field of both-scans-listen-with-a-pulse-under-the-manual-
//   field and the station that listed only what it could take): no field — the scanner is heard with none, under the big
//   pulsing ScanHint (`pick-station-scan-hint`, `data-size="stage"`) ONLY while the list is empty; typing is *Input Manual*
//   behind its button (`pick-station-manual`, many lines at once). EVERY code is a row (`pick-station-row-<code>`, newest on
//   top, once — its label again is the same row, the fulfilled sound): #id · resi under its courier · Order ID · status ·
//   Valid / Not valid / Not found (`data-valid`), a ↻ and a ✕ (`pick-station-remove-<code>`: off the list, unmoved), the
//   summary's cards and tabs over the table. *Daftar Ambil n* (en *Pick List n*, `pick-station-pick`, pick-is-one-act) is
//   off while no row is valid and opens the pick OVER THE LIST (…pick_decision.md#ambil-pesanan-is-a-dialog-and-its-page-
//   stays, `order-pick-dialog`) with the valid orders in the order they were scanned. Nothing in the station moves an
//   order. Several live orders on one label → one Not valid row naming them; no order → a Not found row; both the wrong
//   sound (…#each-scan-answers-with-its-own-sound — the warehouse's own files, lib/beep.ts).
// - …#ubah-status-is-boxes-with-their-counts (+ pick-is-one-act): a writer's Status badge (`pick-queue-status-<id>`) opens
//   *Ubah status #<id>* — boxes, two a row, the status each leads to over its act: a Pengambilan order has *Daftar Ambil*
//   (`pick-queue-status-pick-<id>`, the pick at once — was *Kemas dengan scan*), *Validasi*, *Paksa Selesai Dikemas* and
//   *Mundur ke Perlu konfirmasi*; going back is ONE dialog asking a required reason (StepBackDialog, `step-back-*`). A
//   monitor's badge, and an order with no move left, stay plain. …#a-move-confirms-first-and-a-bulk-one-lists-its-orders —
//   a move forward asks MoveConfirm first (one order: its identity card and from → to); Paksa keeps its one ForceConfirm.
//   …#a-bulk-dialog-lists-its-orders-with-a-box-each — a bulk dialog is a table of its orders, each with a box
//   (`pick-queue-force-*`, MoveTable). *Ubah Status* (en *Change Status*) offers every act ONE ticked order allows, each
//   box a pill counting the orders it is about; …#the-empty-bulk-bar-counts-nothing — nothing ticked: the instruction, no
//   count, no buttons.
// - docs/business/inventory/order_decision.md#a-warehouse-may-force-an-order-to-picked-without-scanning (🔄 *Stored as a
//   mark*): `OrderStatusChange.forced` is allowed ONLY for the order's warehouse moving INTO `packed` from an order whose
//   goods were not scanned yet — `pending` or `processed` since #575 (picked-stands-between-confirmed-and-packed: *one not
//   confirmed may be forced too now*); any other move or side sent forced is refused for that order in words. The move's
//   history line reads *Packed · forced, no scan · by <who>* (`order-timeline-packed-forced`) on the warehouse's AND the
//   seller's order detail.
// - #575, docs/technical/frontend/warehouse_order_list_decision.md#picked-stands-between-confirmed-and-packed — the server
//   part: `picked` (ORDER_STATUS_PICKED = 13, the step *Pengemasan*, en *Packing*) stands between processed (*Picking*)
//   and packed; from it packing is a PLAIN move (the goods were scanned already) and the way back asks a reason. *Past the
//   confirm*: a pending order sent into picked or packed gets the confirm written on its history first, by the same
//   person, not forced. *Two people, one order*: a move says the status its screen read each order at (`seen_statuses`);
//   an order somebody moved since is refused (*it is <now> now, not <seen> as when it was opened*) and the screen says
//   where it is now (features/orders/seenStatus.ts, *now <step> — it changed since you opened it*), the rest of the batch
//   goes through.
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

  type Walk = "pending" | "processed" | "picked" | "packed" | "shipping";
  // Each check's order: its lines (product ONE / TWO × quantity), the status it starts from, and its label.
  const ORDERS: Record<string, { one: number; two?: number; walk: Walk; label?: string }> = {
    listA: { one: 2, two: 1, walk: "processed" }, // scanned first into the station's list, then Pick Orders
    listB: { one: 1, walk: "processed" }, // scanned second — on top of the list
    skip: { one: 2, walk: "processed" }, // the ✕ takes it out of the list (was Lewati, then Lepas dari Meja)
    probe: { one: 1, walk: "processed" }, // a good tone to tell the wrong one by (then its ✕ — it never moves)
    twinA: { one: 1, walk: "processed", label: TWIN_LABEL },
    twinB: { one: 1, walk: "processed", label: TWIN_LABEL },
    pending: { one: 1, walk: "pending" }, // not Dikonfirmasi
    back: { one: 1, walk: "processed" }, // the popup's move back with its note
    onward: { one: 1, walk: "packed" }, // the popup's move on
    shipped: { one: 1, walk: "shipping" }, // no move left — the plain badge
    popScan: { one: 2, walk: "processed" }, // the popup's Daftar Ambil (was Kemas dengan scan) — the pick opens with it
    popForce: { one: 1, walk: "processed" }, // the popup's Paksa Dikemas + the forced history line on both sides
    bulkA: { one: 1, walk: "processed" },
    bulkB: { one: 1, walk: "processed" },
    bulkP: { one: 1, walk: "pending" },
    refuseW: { one: 1, walk: "pending" }, // the server: the warehouse's forced on another move
    refuseS: { one: 1, walk: "processed" }, // the server: the selling side's forced processed → packed
    refuseH: { one: 1, walk: "shipping" }, // the server: the selling side's forced on its own move
    mon: { one: 1, walk: "processed" }, // the monitor reads it
    // #575 — the Pengemasan status's server part.
    pengOn: { one: 1, walk: "picked" }, // the Packing tab lists it; its popup moves it on to Packed, plain
    pengBack: { one: 1, walk: "picked" }, // its popup's move back, with its note
    pendForce: { one: 1, walk: "pending" }, // the popup's Force Packed on a To confirm order — confirmed on the way
    seenRow: { one: 1, walk: "processed" }, // the popup's Force Packed on an order somebody moved since the list was read
    apiForceP: { one: 1, walk: "pending" }, // the server: forced pending → packed lands, the confirm written first
    seenA: { one: 1, walk: "processed" }, // the server: a batch whose one order was moved since — seenA goes through …
    seenB: { one: 1, walk: "processed" }, // … seenB, moved to picked meanwhile, is refused, then moves once seen there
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
    owner: "", // the warehouse:owner's user id — the actor on the history rows the owner's moves write
  };

  type Log = { id?: string; status?: string; forced?: boolean; note?: string; actorId?: string };
  type OrderRecord = { status: string; timelineLogs?: Log[] };
  type Sent = { orderIds?: string[]; to?: string; forced?: boolean; note?: string; seenStatuses?: Record<string, string> };
  type Result = { orderId: string; moved?: boolean; refusedReason?: string; status?: string };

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
  // #575 *past the confirm*: a pending order sent on into `into` has ONE confirm on its history, written first, by the same
  // person as the move and never forced — the move's own row after it, forced or not as sent.
  function expectConfirmedOnTheWay(o: OrderRecord, into: string, forced: boolean) {
    const logs = o.timelineLogs ?? [];
    const confirm = logs.filter((l) => l.status === "ORDER_STATUS_PROCESSED");
    const move = logs.filter((l) => l.status === into);
    expect.soft(confirm, "one confirm on the history").toHaveLength(1);
    expect.soft(move, `one ${into} row`).toHaveLength(1);
    if (confirm.length !== 1 || move.length !== 1) return;
    expect.soft(confirm[0]!.actorId, "the confirm is the mover's").toBe(ground.owner);
    expect.soft(move[0]!.actorId, "the move is the owner's").toBe(ground.owner);
    expect.soft(confirm[0]!.forced ?? false, "a confirm is never forced").toBe(false);
    expect.soft(move[0]!.forced ?? false, `the ${into} row forced as sent`).toBe(forced);
    expect.soft(Number(confirm[0]!.id), "the confirm is written first").toBeLessThan(Number(move[0]!.id));
  }

  // Every status change the page sends, as it sent it.
  function watchMoves(page: Page): Sent[] {
    const sent: Sent[] = [];
    page.on("request", (req) => {
      if (req.url().endsWith(MOVE_URL)) sent.push(JSON.parse(req.postData() ?? "{}") as Sent);
    });
    return sent;
  }
  const answered = (page: Page) => page.waitForResponse((res) => res.url().endsWith(MOVE_URL));

  // THE SCANNER'S EAR (each-scan-answers-with-its-own-sound): lib/beep.ts plays the warehouse's own sound files on an
  // audio element (`new Audio(<file>).play()`) — the browser's oscillator tones are gone. A stand-in for the element's
  // play writes down WHICH FILE was asked for and plays nothing (headless has no speaker), the sound over at once so a
  // batch said in turn goes on to its next. Installed before the app loads.
  type Sound = string;
  const SOUNDS = ["belum-selesai-packing", "check-error", "correct", "fulfilled", "on-the-way", "order-return", "wrong"];
  async function installEar(page: Page) {
    await page.addInitScript(() => {
      const heard: string[] = [];
      (window as unknown as { __heard: string[] }).__heard = heard;
      HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
        heard.push(decodeURIComponent((this.currentSrc || this.src).split(/[?#]/)[0]!.split("/").pop() ?? ""));
        setTimeout(() => this.dispatchEvent(new Event("ended")), 0);
        return Promise.resolve();
      };
    });
  }
  // A played file's sound, by its name — `wrong.wav` in dev, `wrong-<hash>.wav` once built.
  const soundOf = (file: string): Sound =>
    SOUNDS.find((name) => new RegExp(`^${name}(-[\\w-]+)?\\.\\w+$`).test(file)) ?? `unknown: ${file}`;
  async function heard(page: Page): Promise<Sound[]> {
    return (await page.evaluate(() => (window as unknown as { __heard?: string[] }).__heard ?? [])).map(soundOf);
  }

  // A scan as a handheld scanner makes it on the station — no field (a-scanned-code-is-a-row-with-its-answer): a burst of
  // keys and Enter, heard from the whole window. Nothing is left focused first: keys typed into a field are that field's,
  // and the scanner's Enter never presses a focused button.
  async function scan(page: Page, code: string) {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.type(code);
    await page.keyboard.press("Enter");
  }
  // One scan and the ONE sound it made.
  async function scanAndHear(page: Page, code: string): Promise<Sound> {
    const before = (await heard(page)).length;
    await scan(page, code);
    await expect.poll(async () => (await heard(page)).length).toBe(before + 1);
    return (await heard(page))[before]!;
  }
  // The wrong sound — `wrong`, told apart from a good scan's `correct` the same page made.
  function expectWrongSound(sound: Sound, good: Sound) {
    expect.soft(good, "a good scan sounds correct").toBe("correct");
    expect.soft(sound, "the wrong sound").toBe("wrong");
  }

  // Orders › ⋯ › Scan to Pick (Pindai untuk Ambil), open and listening: the big pulsing hint, no list yet.
  // picked-stands-between-confirmed-and-packed: a desktop header keeps Kemas and Diserahkan as buttons; Ambil is its ⋯'s
  // first line (Playwright's 1280 is a desktop).
  async function openStation(page: Page) {
    await page.getByTestId("warehouse-orders-actions").click();
    await page.getByTestId("warehouse-orders-pick-station").click();
    await expect(page.getByTestId("pick-station")).toBeVisible();
    await expect(page.getByTestId("pick-station-scan-hint")).toBeVisible();
  }

  // A code's row in the station's list (`pick-station-row-<code>`, scanRows' ScanTable) — every code scanned is one.
  const rowOfCode = (page: Page, code: string) => page.getByTestId(`pick-station-row-${code}`);
  const listed = (page: Page, key: string) => rowOfCode(page, labelOf(key));
  // The listed codes, top to bottom.
  const listedCodes = (page: Page) =>
    page
      .getByTestId(/^pick-station-row-/)
      .evaluateAll((rows) => rows.map((row) => (row.getAttribute("data-testid") ?? "").replace("pick-station-row-", "")));
  // The summary's cards over the list: total · valid · not valid · not found.
  const summaryOf = async (page: Page) => {
    const parts = ["total", "valid", "invalid", "notFound"];
    return Promise.all(parts.map(async (part) => Number((await page.getByTestId(`pick-station-summary-${part}-value`).innerText()).trim())));
  };
  const pickButton = (page: Page) => page.getByTestId("pick-station-pick");

  // A label scanned in the station and its order IN THE LIST, valid.
  async function putInList(page: Page, key: string) {
    await scan(page, labelOf(key));
    await expect(listed(page, key)).toHaveAttribute("data-valid", "valid");
  }

  // A good sound first — the probe order's label (Pengambilan: valid, it goes into the list) — then its ✕, which moves
  // nothing and leaves the list empty.
  async function goodToneThenRemove(page: Page): Promise<Sound> {
    const good = await scanAndHear(page, labelOf("probe"));
    await expect(listed(page, "probe")).toHaveAttribute("data-valid", "valid");
    await page.getByTestId(`pick-station-remove-${labelOf("probe")}`).click();
    await expect(page.getByTestId("pick-station-list")).toHaveCount(0);
    await expect(page.getByTestId("pick-station-scan-hint")).toBeVisible();
    return good;
  }

  // The pick, open over the list (ambil-pesanan-is-a-dialog-and-its-page-stays), and the orders it walks, top to bottom.
  const pickDialog = (page: Page) => page.getByTestId("order-pick-dialog");
  const pickedIds = (page: Page) =>
    pickDialog(page)
      .locator('[data-testid^="pick-order-row-"]')
      .evaluateAll((rows) => rows.map((row) => (row.getAttribute("data-testid") ?? "").replace("pick-order-row-", "")));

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

    ground.owner = String(
      (
        await api(page, "user.v1.UserService/CreateUser", {
          teamId: ground.warehouse,
          username: OWNER,
          password: PASSWORD,
          name: OWNER_NAME,
          role: "ROLE_WAREHOUSE_OWNER",
        })
      ).user.id,
    );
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
    await walkTo("ORDER_STATUS_PROCESSED", keysPast(["processed", "picked", "packed", "shipping"]));
    // #575: Pengemasan (picked) is a status of its own now, between processed and packed.
    await walkTo("ORDER_STATUS_PICKED", keysPast(["picked"]));
    await walkTo("ORDER_STATUS_PACKED", keysPast(["packed", "shipping"]));
    await walkTo("ORDER_STATUS_SHIPPING", keysPast(["shipping"]));

    await page.close();
  });

  // ── the station ──────────────────────────────────────────────────────────────────────────────────────────────────────

  test("warehouse:owner scans labels into the station's list — each Packing order once, newest on top; Pick Orders opens the pick page with them", async ({
    page,
  }) => {
    await installEar(page);
    await signIn(page, OWNER, ground.warehouse);
    const [a, b] = [ground.orders.listA!, ground.orders.listB!];
    const sent = watchMoves(page);
    await page.goto("/warehouse-orders");

    await test.step("a writer's header door is Scan to Pick, the header ⋯'s first line in Scan Label's place; it opens on the pulsing hint, no field", async () => {
      // picked-stands-between-confirmed-and-packed: the gathering scan is Pindai untuk Ambil (en Scan to Pick) — a
      // desktop header keeps Kemas and Diserahkan as its buttons, Ambil is the ⋯'s first line (was a header button,
      // the-two-scans-stay-on-the-desktop-header, as Pindai untuk Kemas).
      await expect.soft(page.getByTestId("warehouse-orders-pack-scan")).toBeVisible();
      await expect.soft(page.getByTestId("warehouse-orders-handover")).toBeVisible();
      await expect(page.getByTestId("warehouse-orders-pick-station")).toBeHidden();
      await page.getByTestId("warehouse-orders-actions").click();
      const door = page.getByTestId("warehouse-orders-pick-station");
      await expect(door).toBeVisible();
      await expect(door).toContainText("Scan to Pick");
      await expect.soft(page.getByRole("menuitem").first()).toHaveAttribute("data-testid", "warehouse-orders-pick-station");
      await expect(page.getByTestId("warehouse-orders-scan-label")).toHaveCount(0);
      await door.click();
      const station = page.getByTestId("pick-station");
      await expect(station).toBeVisible();
      await expect.soft(station).toContainText("Scan to Pick");
      // a-scanned-code-is-a-row-with-its-answer: no field to type into — the scanner heard without one under a big
      // pulsing hint, its words under it, Input Manual behind its button; the list still empty, so the hint shows.
      await expect.soft(station.getByRole("textbox")).toHaveCount(0);
      const hint = page.getByTestId("pick-station-scan-hint");
      await expect(hint).toBeVisible();
      await expect.soft(hint).toHaveAttribute("data-size", "stage");
      await expect.soft(hint).toContainText("its order goes into the list");
      await expect.soft(page.getByTestId("pick-station-scan-hint-pulse")).toHaveCount(1);
      await expect.soft(hint.getByTestId("pick-station-manual")).toContainText("Manual Input");
      await expect.soft(page.getByTestId("pick-station-list")).toHaveCount(0);
      // Pick List (pick-is-one-act: Daftar Ambil, was Ambil Pesanan / Pick Orders) is off while no row is valid.
      await expect(pickButton(page)).toBeDisabled();
      await expect.soft(pickButton(page)).toContainText("Pick List 0");
    });

    await test.step("a label (typed in Input Manual) puts its Picking order into the list — its #id, AWB, Order ID, courier, status, Valid", async () => {
      // a-scanned-code-is-a-row-with-its-answer: typing is Input Manual's, one resi or order ID a line.
      await page.getByTestId("pick-station-manual").click();
      const manual = page.getByTestId("pick-station-manual-dialog");
      await expect(manual).toBeVisible();
      await page.getByTestId("pick-station-manual-dialog-text").fill(labelOf("listA"));
      const before = (await heard(page)).length;
      await page.getByTestId("pick-station-manual-dialog-add").click();
      await expect(manual).toHaveCount(0);
      const row = listed(page, "listA");
      await expect(row).toHaveAttribute("data-valid", "valid");
      await expect.poll(async () => (await heard(page)).slice(before), { message: "a valid order: the correct sound" }).toEqual(["correct"]);
      await expect.soft(row).toContainText(`#${a}`);
      await expect.soft(row).toContainText(labelOf("listA"));
      await expect.soft(row).toContainText(refOf("listA"));
      // Shipment channel 1 — JNE, the courier catalogue's first seed.
      await expect.soft(row).toContainText("JNE");
      // processed reads Pengambilan / Picking (picked-stands-between-confirmed-and-packed).
      await expect.soft(row.getByTestId("order-status-2")).toHaveText("Picking");
      await expect.soft(page.getByTestId(`pick-station-valid-${labelOf("listA")}`)).toHaveText("Valid");
      // The summary's cards (was the list's heading *Scanned orders (1)*): one scanned, one valid.
      await expect.poll(() => summaryOf(page)).toEqual([1, 1, 0, 0]);
      // An order in the list: the pulsing hint gives way to it.
      await expect.soft(page.getByTestId("pick-station-scan-hint")).toHaveCount(0);
      await expect(pickButton(page)).toBeEnabled();
      await expect.soft(pickButton(page)).toContainText("Pick List 1");
    });

    await test.step("its label again lists it once; a second order's label goes on top", async () => {
      // each-scan-answers-with-its-own-sound: the same label again is already there — fulfilled, not a second row.
      expect.soft(await scanAndHear(page, labelOf("listA")), "the same label again").toBe("fulfilled");
      await expect.poll(() => listedCodes(page), { message: "the same label is the same order" }).toEqual([labelOf("listA")]);

      expect.soft(await scanAndHear(page, labelOf("listB")), "a second valid order").toBe("correct");
      await expect(listed(page, "listB")).toHaveAttribute("data-valid", "valid");
      await expect.poll(() => listedCodes(page), { message: "newest on top" }).toEqual([labelOf("listB"), labelOf("listA")]);
      await expect.soft(listed(page, "listB")).toContainText(`#${b}`);
      await expect.soft(listed(page, "listB")).toContainText(refOf("listB"));
      await expect.poll(() => summaryOf(page)).toEqual([2, 2, 0, 0]);
      await expect.soft(pickButton(page)).toContainText("Pick List 2");
    });

    await test.step("nothing moved by the scans — no status change sent, both orders still Picking", async () => {
      expect.soft(sent, "the station sends no move").toHaveLength(0);
      for (const id of [a, b]) expect.soft((await orderOf(page, id)).status).toBe("ORDER_STATUS_PROCESSED");
    });

    await test.step("Pick List 2 opens the pick over the list with the two orders, in the order they were scanned", async () => {
      await pickButton(page).click();
      // ambil-pesanan-is-a-dialog-and-its-page-stays: the pick opens OVER the list (was the page
      // /warehouse-orders/pick?ids=<a>,<b>) — the address stays the list's.
      await expect(pickDialog(page)).toBeVisible();
      await expect.soft(page.getByTestId("pick-station")).toHaveCount(0);
      for (const id of [a, b]) await expect(pickDialog(page).getByTestId(`pick-order-row-${id}`)).toBeVisible({ timeout: 15_000 });
      await expect.poll(() => pickedIds(page), { message: "the orders in the order they were scanned" }).toEqual([a, b]);
      await expect.soft(page).toHaveURL(/\/warehouse-orders(\?[^/]*)?$/);
      expect.soft(sent, "opening the pick moves nothing").toHaveLength(0);
      for (const id of [a, b]) expect.soft((await orderOf(page, id)).status).toBe("ORDER_STATUS_PROCESSED");
      // Its ✕ (was the page's Back) returns to the warehouse list, still the page behind.
      await page.getByTestId("order-pick-dialog-close").click();
      await expect(pickDialog(page)).toHaveCount(0);
      await expect.soft(page.getByTestId("warehouse-orders-page")).toBeVisible();
      await expect.soft(page).toHaveURL(/\/warehouse-orders(\?[^/]*)?$/);
    });
  });

  test("warehouse:owner takes an order out of the station's list with its ✕ — unmoved; the list empty, Pick Orders is off", async ({ page }) => {
    await signIn(page, OWNER, ground.warehouse);
    const id = ground.orders.skip!;
    const sent = watchMoves(page);
    await page.goto("/warehouse-orders");
    await openStation(page);
    await putInList(page, "skip");
    await expect(pickButton(page)).toBeEnabled();

    // The ✕ is the row's *Take off the list* (a-scanned-code-is-a-row-with-its-answer; Hapus dari daftar, Lewati, then
    // Lepas dari Meja before it) — on the code's row.
    const remove = page.getByTestId(`pick-station-remove-${labelOf("skip")}`);
    await expect.soft(remove).toHaveAttribute("aria-label", "Take off the list");
    await remove.click();

    await expect(listed(page, "skip")).toHaveCount(0);
    await expect.soft(page.getByTestId("pick-station-list")).toHaveCount(0);
    await expect(pickButton(page)).toBeDisabled();
    await expect.soft(pickButton(page)).toContainText("Pick List 0");
    // The list empty again: the pulsing hint is back, Input Manual under it for the next label (no field any more).
    await expect.soft(page.getByTestId("pick-station-scan-hint")).toBeVisible();
    await expect(page.getByTestId("pick-station-manual")).toBeEnabled();
    expect.soft(sent, "the ✕ moves nothing").toHaveLength(0);
    expect.soft((await orderOf(page, id)).status).toBe("ORDER_STATUS_PROCESSED");

    // Scanned again, it is listed afresh.
    await putInList(page, "skip");
    await expect.soft(pickButton(page)).toBeEnabled();
  });

  test("warehouse:owner scans a label two live orders carry — one row naming both, not valid, none taken", async ({ page }) => {
    await installEar(page);
    await signIn(page, OWNER, ground.warehouse);
    const twins = [ground.orders.twinA!, ground.orders.twinB!];
    const sent = watchMoves(page);
    await page.goto("/warehouse-orders");
    await openStation(page);
    const good = await goodToneThenRemove(page);

    const sound = await scanAndHear(page, TWIN_LABEL);

    expectWrongSound(sound, good);
    // a-scanned-code-is-a-row-with-its-answer: several orders on one label are ONE Not valid row that names them (was a
    // match per order, each with its Open) — none is taken (two-orders-on-one-label-are-shown-not-chosen).
    const row = rowOfCode(page, TWIN_LABEL);
    await expect(row).toHaveAttribute("data-valid", "invalid");
    await expect.soft(page.getByTestId(`pick-station-valid-${TWIN_LABEL}`)).toHaveText("Not valid");
    for (const id of twins) await expect.soft(row).toContainText(`#${id}`);
    await expect.poll(() => summaryOf(page)).toEqual([1, 0, 1, 0]);
    await expect.poll(() => listedCodes(page)).toEqual([TWIN_LABEL]);
    await expect(pickButton(page)).toBeDisabled();
    await expect.soft(pickButton(page)).toContainText("Pick List 0");
    expect.soft(sent, "the scan moves nothing").toHaveLength(0);
    for (const id of twins) expect.soft((await orderOf(page, id)).status).toBe("ORDER_STATUS_PROCESSED");
    // The match's Open is gone with the matches (a-scanned-code-is-a-row-with-its-answer: a row has its ↻ and ✕): the
    // crew opens one of them from the list by its #id.
  });

  test("warehouse:owner scans the label of an order not Confirmed — valid too: its status shown, listed, nothing moved", async ({ page }) => {
    await installEar(page);
    await signIn(page, OWNER, ground.warehouse);
    const id = ground.orders.pending!;
    const sent = watchMoves(page);
    await page.goto("/warehouse-orders");
    await openStation(page);
    const good = await goodToneThenRemove(page);

    const sound = await scanAndHear(page, labelOf("pending"));

    // picked-stands-between-confirmed-and-packed: Pindai untuk Ambil takes ANY order still to pick — Perlu konfirmasi too,
    // confirmed on the way (features/picking/pickable.ts) — where the old station answered *another step* with its
    // status and Open, nothing listed.
    expect.soft(sound, "a valid order: the correct sound").toBe(good);
    const row = listed(page, "pending");
    await expect(row).toHaveAttribute("data-valid", "valid");
    await expect.soft(row).toContainText(`#${id}`);
    await expect.soft(row).toContainText(refOf("pending"));
    await expect.soft(row.getByTestId("order-status-1")).toHaveText("To confirm");
    await expect.soft(page.getByTestId("pick-station-valid-note")).toContainText(/To confirm\s*Picking\s*Packing/);
    await expect(pickButton(page)).toBeEnabled();
    await expect.soft(pickButton(page)).toContainText("Pick List 1");
    expect.soft(sent, "the scan moves nothing").toHaveLength(0);
    expect.soft((await orderOf(page, id)).status).toBe("ORDER_STATUS_PENDING");
  });

  test("warehouse:owner scans a label no order carries — the wrong sound and a sentence", async ({ page }) => {
    await installEar(page);
    await signIn(page, OWNER, ground.warehouse);
    await page.goto("/warehouse-orders");
    await openStation(page);
    const good = await goodToneThenRemove(page);

    const sound = await scanAndHear(page, NO_LABEL);

    expectWrongSound(sound, good);
    // a-scanned-code-is-a-row-with-its-answer: a code of no order here is a row too (was the sentence *No order of this
    // warehouse carries …*, nothing listed) — its answer Not found, nothing valid, nothing to pick.
    const row = rowOfCode(page, NO_LABEL);
    await expect(row).toHaveAttribute("data-valid", "notFound");
    await expect.soft(page.getByTestId(`pick-station-valid-${NO_LABEL}`)).toHaveText("Not found");
    await expect.soft(row).toContainText(NO_LABEL);
    await expect.poll(() => summaryOf(page)).toEqual([1, 0, 0, 1]);
    // None valid among the first scan: the list opens on All, so what was just scanned is on screen.
    await expect.soft(page.getByTestId("pick-station-tab-all")).toHaveAttribute("aria-pressed", "true");
    await expect(pickButton(page)).toBeDisabled();
    await expect.soft(page).toHaveURL(/\/warehouse-orders$/);
    await expect.soft(page.getByTestId("pick-station-manual")).toBeEnabled();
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

    await test.step("a Picking order's popup: Pick List, Validate, Force Packed, and its one move — back", async () => {
      // ubah-status-is-boxes-with-their-counts: the title is the act and the order's number (was the ref), from its badge.
      await expect.soft(popup).toContainText(`Change status #${id}`);
      await expect.soft(popup.getByTestId("order-status-2")).toHaveText("Picking");
      // pick-is-one-act: Kemas dengan scan / Pack with scan is Daftar Ambil (en Pick List), `pick-queue-status-pick-<id>`.
      await expect.soft(page.getByTestId(`pick-queue-status-pick-${id}`)).toContainText("Pick List");
      // validasi-scans-one-orders-products: Pengambilan has Validasi too.
      await expect.soft(page.getByTestId(`pick-queue-status-validate-${id}`)).toContainText("Validate");
      await expect.soft(page.getByTestId(`pick-queue-status-force-${id}`)).toContainText("Force Packed");
      await expect.soft(page.getByTestId(`pick-queue-status-move-${id}-toConfirm`)).toContainText("Move back to To confirm");
      await expect.soft(page.locator(`[data-testid^='pick-queue-status-move-${id}-']`)).toHaveCount(1);
    });

    await test.step("the move back asks its note — off until one is written, then the order goes back with it", async () => {
      await page.getByTestId(`pick-queue-status-move-${id}-toConfirm`).click();
      // ubah-status-is-boxes-with-their-counts: going back is ONE dialog, Kembalikan ke Perlu Konfirmasi (en Back to To
      // Confirm) — the order's card, from → to, the warning, a required reason; no longer a note inside the popup.
      const back = page.getByTestId("step-back-dialog");
      await expect(back).toBeVisible();
      await expect.soft(back).toContainText("Back to To Confirm");
      await expect(back).toContainText("The order goes back to the queue");
      await expect.soft(back.getByTestId("step-back-order")).toContainText(labelOf("back"));
      await expect.soft(back.getByTestId("step-back-status-from").getByTestId("order-status-2")).toBeVisible();
      await expect.soft(back.getByTestId("step-back-status-to").getByTestId("order-status-1")).toBeVisible();
      const go = page.getByTestId("step-back-confirm");
      await expect(go).toBeDisabled();
      expect.soft(sent, "nothing sent before the reason and its yes").toHaveLength(0);
      await page.getByTestId("step-back-reason").fill(REASON);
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
    // A Packed order's moves: on to Handed over, or back — no pick, no Validasi, no force (those are a Picking order's).
    await expect.soft(page.getByTestId(`pick-queue-status-move-${id}-handover`)).toContainText("Move forward to Handed over");
    await expect.soft(page.getByTestId(`pick-queue-status-move-${id}-toConfirm`)).toBeVisible();
    await expect.soft(page.getByTestId(`pick-queue-status-pick-${id}`)).toHaveCount(0);
    await expect.soft(page.getByTestId(`pick-queue-status-validate-${id}`)).toHaveCount(0);
    await expect.soft(page.getByTestId(`pick-queue-status-force-${id}`)).toHaveCount(0);

    // The move asks first (a-move-confirms-first-and-a-bulk-one-lists-its-orders): the confirm names the order and its
    // statuses as badges, from → to; nothing is sent before its yes. a-bulk-dialog-lists-its-orders-with-a-box-each: one
    // order alone keeps the small dialog — its identity card (its resi; was the sentence *Order <ref> at …*) and
    // *Status changes* from → to.
    await page.getByTestId(`pick-queue-status-move-${id}-handover`).click();
    const confirm = page.getByRole("alertdialog", { name: "Move forward to Handed over" });
    await expect(confirm).toBeVisible();
    await expect.soft(confirm.getByTestId("pick-queue-move-confirm-order")).toContainText(labelOf("onward"));
    const change = confirm.getByTestId("pick-queue-move-confirm-status");
    await expect.soft(change.getByTestId("pick-queue-move-confirm-status-from").getByTestId("order-status-5")).toBeVisible();
    await expect.soft(change.getByTestId("pick-queue-move-confirm-status-to").getByTestId("order-status-6")).toBeVisible();
    await expect.soft(confirm.getByTestId("pick-queue-move-confirm-orders")).toHaveCount(0);
    expect.soft(sent, "nothing sent before the confirm").toHaveLength(0);

    const answer = answered(page);
    await confirm.getByTestId("confirm-action").click();
    expect.soft((await answer).status()).toBe(200);
    expect.soft(sent).toHaveLength(1);
    expect.soft(sent[0]).toMatchObject({ orderIds: [id], to: "ORDER_STATUS_SHIPPING" });
    expect.soft((await orderOf(page, id)).status).toBe("ORDER_STATUS_SHIPPING");
    await expect.soft(page.getByTestId(`pick-queue-row-${id}`)).toHaveCount(0);

    // An order with no move left here (handed over): the plain badge, no popup.
    const shipped = ground.orders.shipped!;
    const row = await rowOn(page, "handover", "shipped");
    await expect(row.getByTestId("order-status-6")).toBeVisible();
    await expect.soft(page.getByTestId(`pick-queue-status-${shipped}`)).toHaveCount(0);
  });

  test("warehouse:owner opens Pick List from a row's popup — the pick opens over the list with that order, nothing moved", async ({
    page,
  }) => {
    await signIn(page, OWNER, ground.warehouse);
    const id = ground.orders.popScan!;
    const sent = watchMoves(page);
    await rowOn(page, "confirm", "popScan");

    // pick-is-one-act: the popup's *Kemas dengan scan* (en Pack with scan) is Daftar Ambil (en Pick List), and
    // ubah-status-is-boxes-with-their-counts: it opens the pick AT ONCE (ambil-pesanan-is-a-dialog-and-its-page-stays) —
    // no station listing it first, no *Pick Orders 1* between.
    await page.getByTestId(`pick-queue-status-${id}`).click();
    await expect.soft(page.getByTestId(`pick-queue-status-pick-${id}`)).toContainText("Pick List");
    await page.getByTestId(`pick-queue-status-pick-${id}`).click();

    await expect(pickDialog(page)).toBeVisible();
    await expect.soft(page.getByTestId("pick-station")).toHaveCount(0);
    // That order alone, to pick — its box drawn, its goods to scan there; the list still the page behind.
    await expect(pickDialog(page).getByTestId(`pick-order-row-${id}`)).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => pickedIds(page)).toEqual([id]);
    await expect.soft(pickDialog(page).getByTestId(`pick-order-check-${id}`)).toBeVisible();
    await expect.soft(pickDialog(page).getByTestId(`pick-order-left-out-${id}`)).toHaveCount(0);
    await expect.soft(page).toHaveURL(/\/warehouse-orders\?/);
    expect.soft(sent, "nothing moved on the way").toHaveLength(0);
    expect.soft((await orderOf(page, id)).status).toBe("ORDER_STATUS_PROCESSED");
  });

  test("warehouse:owner forces a row to Packed from its popup — one confirm, the move sent forced, the forced mark on both sides' history", async ({
    page,
    browser,
  }) => {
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

    // The history line (a-warehouse-may-force-an-order-to-picked-without-scanning, *Stored as a mark*) — the station's
    // force is gone, so the mark is read here, after the popup's.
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
      try {
        await signIn(seller, SELLER_OWNER, ground.seller);
        await seller.goto(`/orders/${id}`);
        await expect(seller.getByTestId("order-detail-page")).toBeVisible();
        const history = seller.getByTestId("section-timeline");
        await expect.soft(history.getByTestId("order-timeline-packed")).toContainText(`Packed · forced, no scan · by ${OWNER_NAME}`);
        await expect.soft(history.getByTestId("order-timeline-packed-forced")).toContainText(`forced, no scan · by ${OWNER_NAME}`);
      } finally {
        await seller.close();
      }
    });
  });

  // ── Pengemasan (#575 — the status's server part, picked-stands-between-confirmed-and-packed) ─────────────────────────────

  test("warehouse:owner moves a Packing (picked) order on to Packed from its popup — the Packing tab lists it, the move is plain (#575)", async ({
    page,
  }) => {
    await signIn(page, OWNER, ground.warehouse);
    const id = ground.orders.pengOn!;
    const sent = watchMoves(page);
    // The step *Pengemasan* (en Packing) is a tab of its own — `step=picked` (pages/pick-queue/tabs.ts).
    const row = await rowOn(page, "picked", "pengOn");
    await expect.soft(page.getByTestId("pick-tab-picked")).toHaveAttribute("aria-selected", "true");
    const badge = page.getByTestId(`pick-queue-status-${id}`);
    await expect(badge).toHaveAttribute("data-status", "13");
    await expect.soft(row.getByTestId("order-status-13")).toHaveText("Packing");

    await badge.click();
    await expect(page.getByTestId(`pick-queue-status-popup-${id}`)).toBeVisible();

    await test.step("a Packing order's popup: its move on to Packed, Validate, Pick List and the way back — no Force", async () => {
      // pick-is-one-act's table: Pengemasan — Maju ke Selesai dikemas · Validasi · Daftar Ambil · Mundur ke Perlu konfirmasi.
      // Its goods were scanned already, so packing is a plain move; Paksa is for goods not scanned yet.
      await expect.soft(page.getByTestId(`pick-queue-status-move-${id}-packed`)).toContainText("Move forward to Packed");
      await expect.soft(page.getByTestId(`pick-queue-status-validate-${id}`)).toContainText("Validate");
      await expect.soft(page.getByTestId(`pick-queue-status-pick-${id}`)).toContainText("Pick List");
      await expect.soft(page.getByTestId(`pick-queue-status-move-${id}-toConfirm`)).toContainText("Move back to To confirm");
      await expect.soft(page.getByTestId(`pick-queue-status-force-${id}`)).toHaveCount(0);
      await expect.soft(page.locator(`[data-testid^='pick-queue-status-move-${id}-']`)).toHaveCount(2);
    });

    await test.step("Move forward to Packed: one confirm from Packing to Packed, then one plain move saying it saw Packing", async () => {
      await page.getByTestId(`pick-queue-status-move-${id}-packed`).click();
      const confirm = page.getByRole("alertdialog", { name: "Move forward to Packed" });
      await expect(confirm).toBeVisible();
      await expect.soft(confirm.getByTestId("pick-queue-move-confirm-order")).toContainText(labelOf("pengOn"));
      const change = confirm.getByTestId("pick-queue-move-confirm-status");
      await expect.soft(change.getByTestId("pick-queue-move-confirm-status-from").getByTestId("order-status-13")).toBeVisible();
      await expect.soft(change.getByTestId("pick-queue-move-confirm-status-to").getByTestId("order-status-5")).toBeVisible();
      expect.soft(sent, "nothing sent before the confirm").toHaveLength(0);

      const answer = answered(page);
      await confirm.getByTestId("confirm-action").click();
      expect.soft((await answer).status()).toBe(200);
      expect(sent).toHaveLength(1);
      expect.soft(sent[0]).toMatchObject({ orderIds: [id], to: "ORDER_STATUS_PACKED", seenStatuses: { [id]: "ORDER_STATUS_PICKED" } });
      expect.soft(sent[0]!.forced ?? false).toBe(false);

      const record = await orderOf(page, id);
      expect.soft(record.status).toBe("ORDER_STATUS_PACKED");
      expect.soft(forcedMarks(record), "one Packed row, not forced").toEqual([false]);
      expect
        .soft((record.timelineLogs ?? []).filter((l) => l.status === "ORDER_STATUS_PICKED").length, "its Packing row stays on the history")
        .toBe(1);
      await expect.soft(page.getByTestId(`pick-queue-row-${id}`)).toHaveCount(0);
    });
  });

  test("warehouse:owner moves a Packing (picked) order back to To confirm from its popup — with its note (#575)", async ({ page }) => {
    await signIn(page, OWNER, ground.warehouse);
    const id = ground.orders.pengBack!;
    const sent = watchMoves(page);
    await rowOn(page, "picked", "pengBack");

    await page.getByTestId(`pick-queue-status-${id}`).click();
    await page.getByTestId(`pick-queue-status-move-${id}-toConfirm`).click();
    // The goods go back to the racks: ONE dialog asking a required reason (StepBackDialog), from Packing to To confirm.
    const back = page.getByTestId("step-back-dialog");
    await expect(back).toBeVisible();
    await expect.soft(back.getByTestId("step-back-status-from").getByTestId("order-status-13")).toBeVisible();
    await expect.soft(back.getByTestId("step-back-status-to").getByTestId("order-status-1")).toBeVisible();
    const go = page.getByTestId("step-back-confirm");
    await expect(go).toBeDisabled();
    expect.soft(sent, "nothing sent before the reason and its yes").toHaveLength(0);
    await page.getByTestId("step-back-reason").fill(REASON);
    await expect(go).toBeEnabled();

    const answer = answered(page);
    await go.click();
    expect.soft((await answer).status()).toBe(200);
    expect(sent).toHaveLength(1);
    expect.soft(sent[0]).toMatchObject({ orderIds: [id], to: "ORDER_STATUS_PENDING", note: REASON });
    const record = await orderOf(page, id);
    expect.soft(record.status).toBe("ORDER_STATUS_PENDING");
    expect
      .soft((record.timelineLogs ?? []).filter((l) => l.status === "ORDER_STATUS_PENDING" && l.note === REASON).length, "the move back kept its note")
      .toBe(1);
    await expect.soft(page.getByTestId(`pick-queue-row-${id}`)).toHaveCount(0);
  });

  test("warehouse:owner forces a To confirm order to Packed from its popup — the confirm is written first on its history, by the same person (#575)", async ({
    page,
  }) => {
    await signIn(page, OWNER, ground.warehouse);
    const id = ground.orders.pendForce!;
    const sent = watchMoves(page);
    await rowOn(page, "toConfirm", "pendForce");

    await page.getByTestId(`pick-queue-status-${id}`).click();
    await expect(page.getByTestId(`pick-queue-status-popup-${id}`)).toBeVisible();
    // pick-is-one-act's table: Perlu konfirmasi — Maju ke Pengambilan · Daftar Ambil · Paksa Selesai Dikemas.
    await expect.soft(page.getByTestId(`pick-queue-status-move-${id}-confirm`)).toContainText("Move forward to Picking");
    await expect.soft(page.getByTestId(`pick-queue-status-pick-${id}`)).toContainText("Pick List");
    await page.getByTestId(`pick-queue-status-force-${id}`).click();
    const confirm = forceConfirm(page);
    await expect(confirm).toBeVisible();
    expect.soft(sent, "nothing sent before the confirm").toHaveLength(0);

    const answer = answered(page);
    await confirm.getByTestId("confirm-action").click();
    const res = await answer;
    expect.soft(res.status()).toBe(200);
    const result = ((await res.json()) as { results: Result[] }).results[0];
    expect.soft(result?.moved, result?.refusedReason).toBe(true);
    expect(sent).toHaveLength(1);
    expect.soft(sent[0]).toMatchObject({ orderIds: [id], to: "ORDER_STATUS_PACKED", forced: true, seenStatuses: { [id]: "ORDER_STATUS_PENDING" } });
    await expect.soft(toast(page, `${refOf("pendForce")} packed — forced, no scan.`)).toBeVisible();

    // Past the confirm: who confirmed an order is who is in charge of it, so that name is never missing.
    const record = await orderOf(page, id);
    expect.soft(record.status).toBe("ORDER_STATUS_PACKED");
    expectConfirmedOnTheWay(record, "ORDER_STATUS_PACKED", true);
    await expect.soft(page.getByTestId(`pick-queue-row-${id}`)).toHaveCount(0);
  });

  test("warehouse:owner forces an order somebody moved since the list was read — refused, the screen says where it is now, nothing stored (#575)", async ({
    page,
    browser,
  }) => {
    await signIn(page, OWNER, ground.warehouse);
    const id = ground.orders.seenRow!;
    const sent = watchMoves(page);
    await rowOn(page, "confirm", "seenRow");
    const badge = page.getByTestId(`pick-queue-status-${id}`);
    await expect(badge).toHaveAttribute("data-status", "2");

    // GIVEN another person of the warehouse picks it meanwhile (root, the warehouse's owner, on a page of its own): it is
    // Packing now, while the owner's list still reads it at Picking — nothing re-reads the list on its own.
    const other = await browser.newPage();
    try {
      await login(other, ROOT_USERNAME, ROOT_PASSWORD);
      const first = ((await api(other, MOVE, { teamId: ground.warehouse, orderIds: [id], to: "ORDER_STATUS_PICKED" })).results as Result[])[0];
      expect(first?.moved, `the other person's pick: ${first?.refusedReason}`).toBe(true);
    } finally {
      await other.close();
    }
    await expect(badge, "the owner's screen still reads Picking").toHaveAttribute("data-status", "2");

    // WHEN the owner forces it to Packed from what the screen shows.
    await badge.click();
    await page.getByTestId(`pick-queue-status-force-${id}`).click();
    const confirm = forceConfirm(page);
    await expect(confirm).toBeVisible();
    const answer = answered(page);
    await confirm.getByTestId("confirm-action").click();
    const res = await answer;
    expect.soft(res.status()).toBe(200);
    expect(sent).toHaveLength(1);
    expect.soft(sent[0]).toMatchObject({ orderIds: [id], to: "ORDER_STATUS_PACKED", forced: true, seenStatuses: { [id]: "ORDER_STATUS_PROCESSED" } });

    const result = ((await res.json()) as { results: Result[] }).results[0];
    expect.soft(result?.moved ?? false, "refused").toBe(false);
    expect.soft(result?.status, "the answer says where it is now").toBe("ORDER_STATUS_PICKED");
    expect.soft(result?.refusedReason ?? "").toContain("it is picked now, not processed as when it was opened");
    // The screen says where it is now, in the warehouse's step words (features/orders/seenStatus.ts `refusalOf`).
    await expect.soft(toast(page, "now Packing — it changed since you opened it")).toBeVisible();
    const record = await orderOf(page, id);
    expect.soft(record.status, "it stays where the other person left it").toBe("ORDER_STATUS_PICKED");
    expect.soft(packedRows(record), "no Packed row, forced or not").toHaveLength(0);
  });

  // ── Ubah Status (bulk; Ubah Langkah until 642c852c) ──────────────────────────────────────────────────────────────────

  test("warehouse:owner forces the ticked Confirmed orders to Packed with Change Step — one confirm, one call", async ({ page }) => {
    await signIn(page, OWNER, ground.warehouse);
    const [a, b, p] = [ground.orders.bulkA!, ground.orders.bulkB!, ground.orders.bulkP!];
    const sent = watchMoves(page);
    await page.goto(`/warehouse-orders?step=all&q=UQR${SUFFIX}BULK`);
    for (const id of [a, b, p]) await expect(page.getByTestId(`pick-queue-row-${id}`)).toBeVisible({ timeout: 15_000 });

    await test.step("a pending order ticked: Change Status offers its own move, and Force Packed too", async () => {
      // Nothing ticked: the card's instruction only — no count, no buttons (the-bulk-bar-instructs-until-a-tick,
      // the-empty-bulk-bar-counts-nothing).
      await expect.soft(page.getByTestId("pick-queue-bulk-hint")).toBeVisible();
      await expect.soft(page.getByTestId("pick-queue-bulk-count")).toHaveCount(0);
      await expect.soft(page.getByTestId("pick-queue-bulk-move")).toHaveCount(0);

      await page.getByTestId(`pick-queue-select-${p}`).click();
      await expect.soft(page.getByTestId("pick-queue-bulk-move")).toContainText("Change Status");
      await page.getByTestId("pick-queue-bulk-move").click();
      await expect(page.getByTestId("pick-queue-bulk-popup")).toBeVisible();
      await expect(page.getByTestId("pick-queue-bulk-move-confirm")).toBeVisible();
      await expect.soft(page.getByTestId("pick-queue-bulk-move-confirm")).toContainText("Move forward to Picking");
      // picked-stands-between-confirmed-and-packed (+ pick-is-one-act's table): Perlu konfirmasi has *Paksa Selesai
      // Dikemas* too now — an order not confirmed may be forced (was: never for a pending one). The server takes it since
      // #575 (confirmed on the way); pressed on a To confirm order's popup in its own test above, only read here.
      await expect.soft(page.getByTestId("pick-queue-bulk-force")).toBeVisible();
      await expect.soft(page.getByTestId("pick-queue-bulk-force-count")).toHaveText("1");
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("pick-queue-bulk-popup")).toBeHidden();
      // With a Picking one ticked beside it the popup is every act ONE ticked order allows (a-bulk-action-counts-the-
      // orders-it-takes) — ubah-status-is-boxes-with-their-counts: each box a pill counting the ticked orders it is about.
      await page.getByTestId(`pick-queue-select-${a}`).click();
      await expect(page.getByTestId("pick-queue-bulk-count")).toHaveText("2 selected");
      await expect.soft(page.getByTestId("pick-queue-bulk-move-count")).toHaveCount(0);
      await page.getByTestId("pick-queue-bulk-move").click();
      await expect(page.getByTestId("pick-queue-bulk-force")).toBeVisible();
      // Force Packed now takes both (a pending order too, picked-stands-between-confirmed-and-packed); the move forward
      // only the pending one, the move back only the Picking one.
      await expect.soft(page.getByTestId("pick-queue-bulk-force-count")).toHaveText("2");
      await expect.soft(page.getByTestId("pick-queue-bulk-move-confirm-count")).toHaveText("1");
      await expect.soft(page.getByTestId("pick-queue-bulk-move-toConfirm-count")).toHaveText("1");
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("pick-queue-bulk-force")).toBeHidden();
      await page.getByTestId(`pick-queue-select-${p}`).click();
      expect.soft(sent, "opening the menu moves nothing").toHaveLength(0);
    });

    await test.step("every ticked order Confirmed: Force Packed — one confirm listing them, one forced call", async () => {
      await page.getByTestId(`pick-queue-select-${b}`).click();
      await expect(page.getByTestId("pick-queue-bulk-count")).toHaveText("2 selected");
      await page.getByTestId("pick-queue-bulk-move").click();
      await expect.soft(page.getByTestId("pick-queue-bulk-move-toConfirm")).toBeVisible();
      // It takes every ticked order: its pill counts both (ubah-status-is-boxes-with-their-counts — every box has its
      // pill; was no number when it took them all).
      await expect.soft(page.getByTestId("pick-queue-bulk-force-count")).toHaveText("2");
      await page.getByTestId("pick-queue-bulk-force").click();
      const confirm = forceConfirm(page);
      await expect(confirm).toBeVisible();
      // a-bulk-dialog-lists-its-orders-with-a-box-each: the sentence (*2 orders become Packed without their items scanned.
      // Each order's history records forced, no scan by <who>*) gave way to the table — the statuses with their counts,
      // how many are taken and the status they get, each order with its box, all ticked. The forced mark and who made
      // it are read on the stored history below and on both sides' order pages (the popup's force test).
      await expect.soft(confirm.getByTestId("pick-queue-force-from-2")).toHaveText("2");
      await expect.soft(confirm.getByTestId("pick-queue-force-count")).toContainText("2 selected");
      await expect.soft(confirm.getByTestId("pick-queue-force-count")).toContainText("of 2 orders");
      await expect.soft(confirm.getByTestId("pick-queue-force-to")).toContainText("Packed");
      // From the bar it lists its orders.
      await expect.soft(confirm.getByTestId("pick-queue-force-orders")).toBeVisible();
      for (const [id, key] of [
        [a, "bulkA"],
        [b, "bulkB"],
      ] as const) {
        await expect.soft(confirm.getByTestId(`pick-queue-force-order-${id}`)).toContainText(refOf(key));
        await expect.soft(confirm.getByTestId(`pick-queue-force-take-${id}`)).toHaveAttribute("data-state", "checked");
      }
      await expect.soft(confirm.getByTestId(`pick-queue-force-order-${p}`)).toHaveCount(0);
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

    // The monitor's Scan Label opens the order's pick, to read: the walk (since #238 hfrada's one pick page —
    // warehouse_order_pick_decision.md › the-pick-page-takes-any-number-of-orders: *a monitor reads the walk; no
    // progress, no − + Penuhi, no box, no button*). ambil-pesanan-is-a-dialog-and-its-page-stays: *Pindai Resi — a
    // monitor's scan* opens it OVER the list (was the page /warehouse-orders/<id>).
    await page.getByTestId("warehouse-orders-scan-label").click();
    const input = page.getByTestId("scan-label-input");
    await input.fill(labelOf("mon"));
    await input.press("Enter");
    const pick = pickDialog(page);
    await expect(pick).toBeVisible();
    await expect.soft(page.getByTestId("scan-label-dialog")).toHaveCount(0);
    await expect.soft(page).toHaveURL(/\/warehouse-orders\?/);
    await expect(pick.getByTestId(`pick-order-row-${id}`)).toBeVisible();
    await expect.soft(pick.getByTestId("pick-list-table")).toBeVisible();
    await expect.soft(page.getByTestId("pick-progress")).toHaveCount(0);
    await expect.soft(page.getByTestId(`pick-order-check-${id}`)).toHaveCount(0);
    await expect.soft(page.getByTestId("pick-order-set-packed")).toHaveCount(0);
    await expect.soft(page.getByTestId("pick-order-set-picked")).toHaveCount(0);
    expect.soft((await orderOf(page, id)).status).toBe("ORDER_STATUS_PROCESSED");
  });

  // ── the server ───────────────────────────────────────────────────────────────────────────────────────────────────────

  // #575 (picked-stands-between-confirmed-and-packed): forced is a move INTO packed from pending or processed — the goods not
  // scanned yet; a pending one is confirmed on the way. And a move says what its screen saw (`seen_statuses`).
  test("the server takes forced only on a warehouse's move into packed from pending or processed — any other move or side is refused in words; an order moved since its read is refused, the rest go through", async ({
    page,
    browser,
  }) => {
    await signIn(page, OWNER, ground.warehouse);
    const move = async (p: Page, team: string, key: string, to: string, extra: Record<string, unknown> = {}) =>
      ((await api(p, MOVE, { teamId: team, orderIds: [ground.orders[key]], to, ...extra })).results as Result[])[0]!;

    await test.step("the warehouse: forced on pending → processed is refused; the same move unforced lands", async () => {
      const refused = await move(page, ground.warehouse, "refuseW", "ORDER_STATUS_PROCESSED", { forced: true });
      expect.soft(refused.moved ?? false).toBe(false);
      expect.soft(refused.refusedReason ?? "").toContain("only a pending or processed order moving to packed can be forced, not pending to processed");
      expect.soft((await orderOf(page, ground.orders.refuseW!)).status).toBe("ORDER_STATUS_PENDING");
      // The flag alone was refused: the plain move is the warehouse's to make.
      const plain = await move(page, ground.warehouse, "refuseW", "ORDER_STATUS_PROCESSED");
      expect.soft(plain.moved, plain.refusedReason).toBe(true);
    });

    await test.step("the warehouse: forced on a move back (processed → pending, with its note) is refused", async () => {
      const refused = await move(page, ground.warehouse, "refuseW", "ORDER_STATUS_PENDING", { forced: true, note: REASON });
      expect.soft(refused.moved ?? false).toBe(false);
      expect.soft(refused.refusedReason ?? "").toContain("only a pending or processed order moving to packed can be forced, not processed to pending");
      const record = await orderOf(page, ground.orders.refuseW!);
      expect.soft(record.status).toBe("ORDER_STATUS_PROCESSED");
      expect.soft((record.timelineLogs ?? []).filter((l) => l.forced).length, "no forced row stored").toBe(0);
    });

    await test.step("the warehouse: forced pending → packed lands — the confirm written first, by the same person, not forced (#575)", async () => {
      const forced = await move(page, ground.warehouse, "apiForceP", "ORDER_STATUS_PACKED", { forced: true });
      expect.soft(forced.moved, forced.refusedReason).toBe(true);
      const record = await orderOf(page, ground.orders.apiForceP!);
      expect.soft(record.status).toBe("ORDER_STATUS_PACKED");
      expectConfirmedOnTheWay(record, "ORDER_STATUS_PACKED", true);
    });

    await test.step("a move says what it saw: the order moved since is refused with where it is now, the rest of the batch goes through (#575)", async () => {
      const [a, b] = [ground.orders.seenA!, ground.orders.seenB!];
      // Somebody else picks B first.
      expect.soft((await move(page, ground.warehouse, "seenB", "ORDER_STATUS_PICKED")).moved).toBe(true);

      // Both were read at Picking (processed); both sent on to Packed.
      const res = await api(page, MOVE, {
        teamId: ground.warehouse,
        orderIds: [a, b],
        to: "ORDER_STATUS_PACKED",
        seenStatuses: { [a]: "ORDER_STATUS_PROCESSED", [b]: "ORDER_STATUS_PROCESSED" },
      });
      const results = res.results as Result[];
      const of = (id: string) => results.find((r) => String(r.orderId) === id);
      expect.soft(of(a)?.moved, `A goes through: ${of(a)?.refusedReason}`).toBe(true);
      expect.soft(of(b)?.moved ?? false, "B, moved since, is refused").toBe(false);
      expect.soft(of(b)?.status, "B's answer says where it is now").toBe("ORDER_STATUS_PICKED");
      expect.soft(of(b)?.refusedReason ?? "").toContain("it is picked now, not processed as when it was opened");
      expect.soft((await orderOf(page, a)).status).toBe("ORDER_STATUS_PACKED");
      const bRecord = await orderOf(page, b);
      expect.soft(bRecord.status, "B stays where the other person left it").toBe("ORDER_STATUS_PICKED");
      expect.soft(packedRows(bRecord), "no Packed row for B").toHaveLength(0);

      // Seen where it is now, the same move goes through (OrderPick: ticked and marked again, knowing that).
      const again = await move(page, ground.warehouse, "seenB", "ORDER_STATUS_PACKED", { seenStatuses: { [b]: "ORDER_STATUS_PICKED" } });
      expect.soft(again.moved, again.refusedReason).toBe(true);
      expect.soft((await orderOf(page, b)).status).toBe("ORDER_STATUS_PACKED");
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
        expect.soft(refused.refusedReason ?? "").toContain("only a pending or processed order moving to packed can be forced, not shipping to shipped");
        expect.soft((await orderOf(seller, ground.orders.refuseH!, ground.seller)).status).toBe("ORDER_STATUS_SHIPPING");
      });
    } finally {
      await seller.close();
    }
  });
});
