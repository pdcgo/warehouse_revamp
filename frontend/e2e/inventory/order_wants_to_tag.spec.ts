import { expect, test } from "@playwright/test";
import type { Browser, Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { SUFFIX, api, login } from "../shared/restock_helpers";
import { readXlsx } from "../shared/xlsx";

// ORDER TAGS — end to end, on the real server and Postgres (backlog #100). A REGRESSION spec: no acceptance row names
// order tags yet, so its checks are plain tests. The rules (read from the business docs, not from the code):
//
//   orders-have-their-own-tag-list (docs/business/order/context_decision.md) — orders keep a tag list of their OWN, one
//     list for every team, a name unique within it (any case, spaces folded): a name that exists answers that tag, never
//     a twin;
//   its 🔄 "A" — the restock tags' rules on that list: a tag is SYSTEM or CUSTOM; a custom tag made and put on / taken off
//     by anyone who may write on the order — the selling team AND the warehouse that ships it, in every status, NOT a
//     monitor; system tags, rename and delete for Root / the Administrator only; the order lists filter by tag, ANY of the
//     picked;
//   its 🔄 "A" on app tags — no app-owned order tags, so nothing is locked for an admin;
//   the-order-tags-prototype-is-accepted (docs/technical/frontend/order_list_decision.md) — the seller's list: a Tag
//     column after Toko, the Tag filter (`?tag=1,2`); the warehouse's list: a Tag column right after Status, the Tag
//     filter beside the courier filter; a Tag box on the seller's detail (its own nav item, before Catatan), on the
//     warehouse's detail (Info tab) and on the pick page; the filter narrows the rows, the warehouse's tab counts, the
//     seller's Statistik and Ekspor alike, and the file gains a Tags column after Status (both views); Kelola tag
//     pesanan — a rename to a taken name refused, a delete whose confirm says how many orders it comes off;
//   the restock tags' design it follows (the-restock-tags-prototype-is-accepted): a team's user sees a system tag LOCKED —
//     no × — and finds it only greyed in the add list ("Admin only").
//
// The ground, all the spec's own (root seeds through the API): a selling team S shipping from its warehouse W, a second
// selling team O shipping from W too (its order is ANOTHER TEAM'S to S), an admin team A; S's selling OWNER, W's
// warehouse STAFF and A's owner (a MONITOR). Every order is S's unless named; each test has its own orders. Every tag
// name carries SUFFIX — the orders' list is app-wide.

const PASSWORD = "e2e-order-tags-1";
const OWNER = `e2eotown${SUFFIX}`;
const STAFF = `e2eotstf${SUFFIX}`;
const MONITOR = `e2eotmon${SUFFIX}`;
const RPC = "selling.v1.OrderService";
const SYSTEM = "ORDER_TAG_TYPE_SYSTEM";
const CUSTOM = "ORDER_TAG_TYPE_CUSTOM";

type Tag = { id: string; name: string; type: string; orderCount?: string };

const ORDER_KEYS = ["detail", "wh", "twin", "sys", "plain", "f1", "f2", "f3", "mon", "cx", "mga", "mgb"] as const;

const ground = {
  seller: "",
  warehouse: "",
  other: "",
  admin: "",
  o: {} as Record<string, string>,
  // the filter's two tags (f1 carries FA, f2 FB, f3 none), the monitor's read tag (on `mon`) and a spare one
  fa: "",
  fb: "",
  read: "",
  spare: "",
};

const refOf = (key: string) => `OT${SUFFIX}${key.toUpperCase()}`;
const FA_NAME = `E2E Ord Filter A ${SUFFIX}`;
const FB_NAME = `E2E Ord Filter B ${SUFFIX}`;

// An RPC as the signed-in person — its status and its JSON body (an error's `code` included), never thrown.
async function call(page: Page, method: string, body: unknown) {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const bearer =
        window.sessionStorage.getItem("warehouse_revamp.token") ?? window.localStorage.getItem("warehouse_revamp.token");
      const res = await fetch(`${apiUrl}/warehouse.${m as string}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${bearer}` },
        body: JSON.stringify(b),
      });

      return { status: res.status, body: (await res.json()) as Record<string, unknown> };
    },
    [method, body, API_URL] as const,
  );
}

// A refusal, by its Connect code.
async function refused(page: Page, method: string, body: unknown, code: string) {
  const res = await call(page, method, body);
  expect(res.status, `${method} ${JSON.stringify(body)}: ${JSON.stringify(res.body)}`).not.toBe(200);
  expect(res.body.code, `${method} ${JSON.stringify(body)}`).toBe(code);
}

// The orders' list's tags whose name contains `q` (any case), as `teamId`'s caller reads them.
async function tagsNamed(page: Page, teamId: string, q: string): Promise<Tag[]> {
  const res = await api(page, `${RPC}/OrderTagList`, { teamId, q, page: { page: 1, limit: 200 } });

  return (res.tags ?? []) as Tag[];
}

// The ONE tag carrying exactly this name.
async function tagCalled(page: Page, teamId: string, name: string): Promise<Tag> {
  const hits = (await tagsNamed(page, teamId, name)).filter((t) => t.name.toLowerCase() === name.toLowerCase());
  expect(hits, `order tags named ${name}`).toHaveLength(1);

  return hits[0]!;
}

// An order's tags as `teamId` (one of its sides) reads them on OrderDetail.
async function tagsOn(page: Page, teamId: string, orderId: string): Promise<Tag[]> {
  const res = await api(page, `${RPC}/OrderDetail`, { teamId, orderId });

  return (res.order.tags ?? []) as Tag[];
}

const ids = (tags: Tag[]) => tags.map((t) => t.id).sort();

// `user` signed in, working in `team` (the active team is per tab, in sessionStorage).
async function as(page: Page, user: string, password: string, team: string) {
  await login(page, user, password);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), team);
}

async function pageAs(browser: Browser, user: string, password: string, team: string) {
  const page = await browser.newPage();
  await as(page, user, password, team);

  return page;
}

// The seller's order page — its Tag section drawn.
async function sellerDetail(page: Page, key: string) {
  await page.goto(`/orders/${ground.o[key]}`);
  await expect(page.getByTestId("order-detail-page")).toBeVisible();
  const box = page.getByTestId("section-tags").getByTestId("order-tags-box");
  await expect(box).toBeVisible();

  return box;
}

// The seller's list, searched for one order's marketplace ref — its row.
async function sellerRow(page: Page, key: string) {
  await page.goto(`/orders?q=${encodeURIComponent(refOf(key))}`);
  const row = page.getByTestId(`order-row-${ground.o[key]}`);
  await expect(row).toBeVisible({ timeout: 15_000 });

  return row;
}

// Type into an order page's add box (it opens on the click).
async function typeTag(page: Page, text: string) {
  const input = page.getByTestId("order-tag-add-input");
  await input.click();
  await input.fill(text);
}

// Pick one tag in a list's Tag filter: the list opened, the name typed to narrow it, the option clicked — ticked in the
// list. the-tag-filter-stays-on-one-line: in a list's strip the field hides its picks while the list is open and, shut,
// draws the first pick as a chip and the rest as one `+N` chip whose title names them — so the list is shut (Escape) and
// the pick read on the shut field.
async function pickTag(page: Page, tagId: string, name: string) {
  const input = page.getByTestId("order-tag-filter-input");
  const option = page.getByTestId(`order-tag-filter-option-${tagId}`);
  await input.click();
  await expect(option).toBeVisible();
  await input.fill(name);
  await option.click();
  await expect(option).toHaveAttribute("data-state", "checked");
  await input.press("Escape");
  await expect(option).toBeHidden();
  await expect.poll(() => filterPicks(page)).toContain(name);
}

// The tags a shut Tag filter in a strip names, in order: its chip (the first pick), then those its `+N` chip's title
// names (the-tag-filter-stays-on-one-line).
async function filterPicks(page: Page) {
  const chips = await page.getByTestId("order-tag-filter-picks").locator("[data-tag-type]").allTextContents();
  const more = page.getByTestId("order-tag-filter-more");
  const rest = (await more.count()) > 0 ? ((await more.getAttribute("title")) ?? "").split(", ") : [];

  return [...chips.map((chip) => chip.trim()), ...rest];
}

const tagParam = (page: Page) => new URL(page.url()).searchParams.get("tag");

// A table's header cells, trimmed.
async function headers(page: Page, table: string) {
  return (await page.getByTestId(table).locator("thead th").allInnerTexts()).map((h) => h.trim());
}

// The downloaded order file: its header, its rows, a column's index by name.
async function fileOf(download: import("@playwright/test").Download) {
  expect(download.suggestedFilename()).toMatch(/^orders-.*\.xlsx$/);
  const [rows = []] = [...readXlsx(await download.path()).values()];
  const [header = [], ...body] = rows;
  const col = (name: string) => header.indexOf(name);
  expect(col("Order ID"), `the header: ${JSON.stringify(header)}`).toBeGreaterThanOrEqual(0);

  return { header, body, col, ids: body.map((r) => r[col("Order ID")] ?? "") };
}

test.describe("order tags", () => {
  test.describe.configure({ timeout: 120_000 });

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    const page = await browser.newPage();
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);

    const team = async (name: string, teamCode: string, type: string) =>
      String((await api(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
    ground.seller = await team(`E2E OrdTag Seller ${SUFFIX}`, `OTS${SUFFIX}`, "TEAM_TYPE_SELLING");
    ground.warehouse = await team(`E2E OrdTag WH ${SUFFIX}`, `OTW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
    ground.other = await team(`E2E OrdTag Other ${SUFFIX}`, `OTO${SUFFIX}`, "TEAM_TYPE_SELLING");
    ground.admin = await team(`E2E OrdTag Admin ${SUFFIX}`, `OTA${SUFFIX}`, "TEAM_TYPE_ADMIN");

    // W takes orders (a fee) and both sellers return to it.
    await api(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 1, minFee: 0 });
    for (const teamId of [ground.seller, ground.other]) {
      await api(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", { teamId, warehouseId: ground.warehouse });
    }

    for (const [teamId, username, name, role] of [
      [ground.seller, OWNER, `Owner OrdTag ${SUFFIX}`, "ROLE_SELLING_OWNER"],
      [ground.warehouse, STAFF, `Staff OrdTag ${SUFFIX}`, "ROLE_WAREHOUSE_STAFF"],
      [ground.admin, MONITOR, `Monitor OrdTag ${SUFFIX}`, "ROLE_ADMIN_OWNER"],
    ] as const) {
      await api(page, "user.v1.UserService/CreateUser", { teamId, username, password: PASSWORD, name, role });
    }

    const rack = String(
      (await api(page, "inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `ot-${SUFFIX}`, name: "E2E order tags" }))
        .rack.id,
    );
    const category = (await api(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E OrdTag Cat ${SUFFIX}` })).category.id;

    // A selling team's shop, product and 20 units of it on W's rack.
    const sellerKit = async (teamId: string, code: string) => {
      const shop = String(
        (
          await api(page, "selling.v1.ShopService/ShopCreate", {
            teamId,
            name: `E2E OrdTag Shop ${code}`,
            shopCode: code,
            marketplace: "MARKETPLACE_SHOPEE",
          })
        ).shop.id,
      );
      await api(page, "selling.v1.ShopService/ShopUserAdd", { teamId, shopId: shop, userId: ROOT_USER_ID });
      const product = (
        await api(page, "product.v1.ProductService/ProductCreate", { teamId, productCodePart: code, name: `E2E ${code}`, categoryId: category })
      ).product;
      const account = String(
        (
          await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
            teamId,
            type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
            provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
            name: `E2E OrdTag BCA ${code}`,
            holderName: "E2E",
            accountNumber: `E2E-OT-${code}`,
            openingBalance: 0,
            openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
          })
        ).account.id,
      );
      const restock = await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
        teamId,
        warehouseId: ground.warehouse,
        financeAccountId: account,
        items: [{ productId: product.id, productCode: product.productCode, name: `E2E ${code}`, count: 20, total: 200_000 }],
      });
      await api(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
        teamId: ground.warehouse,
        requestId: restock.request.id,
        lines: [{ itemId: restock.request.items[0].id, receivedCount: 20, placements: [{ placementId: rack, quantity: 20 }] }],
      });

      return { shop, product };
    };
    const kits = { [ground.seller]: await sellerKit(ground.seller, `OTP${SUFFIX}`), [ground.other]: await sellerKit(ground.other, `OTQ${SUFFIX}`) };

    // One order of 1 unit, placed by root.
    let n = 0;
    const place = async (key: string, teamId = ground.seller) => {
      n++;
      const kit = kits[teamId]!;
      const placed = await api(page, `${RPC}/OrderCreate`, {
        idempotencyKey: `e2e-order-tags-${SUFFIX}-${key}`,
        shipmentChannelId: "1",
        teamId,
        shopId: kit.shop,
        warehouseId: ground.warehouse,
        customerName: `E2E OrdTag Buyer ${key} ${SUFFIX}`,
        platformTotal: 100_000 + n * 1_000,
        platformCreatedAtUnix: Math.floor(Date.now() / 1000),
        orderExternalRefId: refOf(key),
        receiptCode: `JOT${SUFFIX}R${n}`,
        items: [{ productId: kit.product.id, productCode: kit.product.productCode, name: `E2E ${kit.product.productCode}`, quantity: 1 }],
      });
      ground.o[key] = String(placed.order.id);
    };
    for (const key of ORDER_KEYS) await place(key);
    await place("other", ground.other);
    // #223's three-tag row (placed after the rest, so every earlier order keeps its ref, receipt and total), then
    // #231's — Order Gudang's three-tag row, left pending (To Confirm: its step is Konfirmasi).
    await place("three");
    await place("gudang");
    // #233's row-menu orders (placed last, for the same reason): Pesanan's, Order Gudang's, the tag-filtered list's and
    // an ended one (cancelled below).
    for (const key of ["rowtag", "pqtag", "filt", "ended"]) await place(key);

    // W confirms two (the pick page's order and one of the filter's); S cancels one.
    const moved = await api(page, `${RPC}/OrderStatusChange`, {
      teamId: ground.warehouse,
      orderIds: [ground.o.wh, ground.o.f2],
      to: "ORDER_STATUS_PROCESSED",
    });
    expect((moved.results as { moved?: boolean }[]).every((r) => r.moved), JSON.stringify(moved)).toBe(true);
    await api(page, `${RPC}/OrderCancel`, { teamId: ground.seller, orderId: ground.o.cx });
    await api(page, `${RPC}/OrderCancel`, { teamId: ground.seller, orderId: ground.o.ended });

    // The filter's ground: FA on f1, FB on f2, none on f3. The monitor's: a tag on `mon`, and a spare one.
    const make = async (name: string) => String((await api(page, `${RPC}/OrderTagCreate`, { teamId: ground.seller, name })).tag.id);
    ground.fa = await make(FA_NAME);
    ground.fb = await make(FB_NAME);
    ground.read = await make(`E2E Ord Dibaca ${SUFFIX}`);
    ground.spare = await make(`E2E Ord Cadangan ${SUFFIX}`);
    for (const [key, tagId] of [
      ["f1", ground.fa],
      ["f2", ground.fb],
      ["mon", ground.read],
    ] as const) {
      await api(page, `${RPC}/OrderTagAdd`, { teamId: ground.seller, orderId: ground.o[key], tagId });
    }

    await page.close();
  });

  test("a selling owner tags its order on the detail — a new tag typed, an existing one picked — seen on the list row, and × takes one off", async ({
    page,
  }) => {
    const fresh = `E2E Ord Kemasan ${SUFFIX}`;
    const existing = `E2E Ord Sudah Ada ${SUFFIX}`;
    const id = ground.o.detail!;

    await as(page, OWNER, PASSWORD, ground.seller);
    const made = await api(page, `${RPC}/OrderTagCreate`, { teamId: ground.seller, name: existing });
    const existingId = String(made.tag.id);

    const box = await sellerDetail(page, "detail");
    await expect(box.getByTestId("order-tags")).toHaveCount(0);
    // The Tag box has its own nav item, before Catatan.
    const nav = (await page.locator('[data-testid^="section-nav-"]').evaluateAll((els) => els.map((el) => el.getAttribute("data-testid"))))
      .filter((t) => t !== "section-nav" && t !== "section-nav-strip");
    expect(nav).toContain("section-nav-tags");
    expect(nav.indexOf("section-nav-tags")).toBeLessThan(nav.indexOf("section-nav-notes"));

    // Typed, a name nobody has: Create tag — a custom one only, the owner is no admin.
    await typeTag(page, fresh);
    await expect(page.getByTestId("order-tag-add-create-custom")).toBeVisible();
    await expect(page.getByTestId("order-tag-add-create-system")).toHaveCount(0);
    await page.getByTestId("order-tag-add-create-custom").click();
    await expect(box.getByTestId("order-tags")).toContainText(fresh);
    const tag = await tagCalled(page, ground.seller, fresh);
    expect(tag.type).toBe(CUSTOM);
    const chip = box.getByTestId(`order-tag-${tag.id}`);
    await expect(chip).toHaveText(fresh);
    await expect(chip).toHaveAttribute("data-tag-type", "custom");

    // A part of an existing tag's name offers it; picked, it goes on.
    await typeTag(page, `Sudah Ada ${SUFFIX}`);
    await page.getByTestId(`order-tag-add-option-${existingId}`).click();
    await expect(box.getByTestId(`order-tag-${existingId}`)).toHaveText(existing);
    expect(ids(await tagsOn(page, ground.seller, id))).toEqual([tag.id, existingId].sort());

    // The list: the Tag column after the shop's. Pesanan's Tag column is narrow (#223): the FIRST chip — by name,
    // Kemasan before Sudah Ada — and a +1 whose hover names the other.
    const row = await sellerRow(page, "detail");
    const head = await headers(page, "orders-table");
    expect(head[head.indexOf("Tags") - 1], JSON.stringify(head)).toMatch(/^(Shop|Team)/);
    const cell = row.getByTestId(`order-tags-cell-${id}`);
    await expect(cell.getByTestId(`order-tags-${id}-${tag.id}`)).toHaveText(fresh);
    await expect(cell.getByTestId(`order-tags-${id}-${existingId}`)).toHaveCount(0);
    await expect(cell.getByTestId(`order-tags-${id}-more`)).toHaveText("+1");
    await expect(cell.getByTestId(`order-tags-${id}-more`)).toHaveAttribute("title", existing);

    // Its × takes it off the order — the tag stays on the orders' list.
    await sellerDetail(page, "detail");
    await box.getByTestId(`order-tag-${tag.id}-remove`).click();
    await expect(box.getByTestId(`order-tag-${tag.id}`)).toHaveCount(0);
    await expect(box.getByTestId(`order-tag-${existingId}`)).toBeVisible();
    expect(ids(await tagsOn(page, ground.seller, id))).toEqual([existingId]);
    expect((await tagsNamed(page, ground.seller, fresh)).map((t) => t.id)).toEqual([tag.id]);
  });

  test("the shipping warehouse tags the order on its order detail and its pick page; the seller reads those tags and may take one off", async ({
    page,
  }) => {
    const onDetail = `E2E Ord Rak Retur ${SUFFIX}`;
    const onPick = `E2E Ord Pecah Belah ${SUFFIX}`;
    const id = ground.o.wh!;

    // The warehouse's order page, Info tab (where it opens): a confirmed order, tagged by the staff.
    await as(page, STAFF, PASSWORD, ground.warehouse);
    await page.goto(`/orders/${id}`);
    await expect(page.getByTestId("order-detail-tab-info")).toHaveAttribute("aria-selected", "true");
    const detailBox = page.getByTestId("order-detail-tags").getByTestId("order-tags-box");
    await expect(detailBox).toBeVisible();
    await typeTag(page, onDetail);
    await page.getByTestId("order-tag-add-create-custom").click();
    await expect(detailBox.getByTestId("order-tags")).toContainText(onDetail);
    const first = await tagCalled(page, ground.warehouse, onDetail);
    expect(first.type).toBe(CUSTOM);

    // The order's own page shows it too, and tags from there — /warehouse-orders/<id>/detail, its Tag section (since
    // hfrada's pages, #238, the pick page has no Tag box: the-pick-page-drops-the-tag-box-the-tags-decision-put-there;
    // the box is on the order's page, which every order's number opens).
    await page.goto(`/warehouse-orders/${id}/detail`);
    const pickBox = page.getByTestId("warehouse-order-tags-panel").getByTestId("order-tags-box");
    await expect(pickBox.getByTestId(`order-tag-${first.id}`)).toHaveText(onDetail);
    await typeTag(page, onPick);
    await page.getByTestId("order-tag-add-create-custom").click();
    await expect(pickBox.getByTestId("order-tags")).toContainText(onPick);
    const second = await tagCalled(page, ground.warehouse, onPick);
    expect(ids(await tagsOn(page, ground.warehouse, id))).toEqual([first.id, second.id].sort());

    // The warehouse's list: the Tag column right after Status. Order Gudang's Tag column is narrow (#231): the FIRST
    // chip — the system's first, then by name: Pecah Belah before Rak Retur — and a +1 whose hover names the other.
    await page.goto("/warehouse-orders?step=confirm");
    const whRow = page.getByTestId(`pick-queue-row-${id}`);
    await expect(whRow).toBeVisible({ timeout: 15_000 });
    const head = await headers(page, "pick-queue-table");
    expect(head.indexOf("Tags"), JSON.stringify(head)).toBe(head.indexOf("Status") + 1);
    const whCell = whRow.getByTestId(`order-tags-cell-${id}`);
    await expect(whCell.getByTestId(`order-tags-${id}-${second.id}`)).toHaveText(onPick);
    await expect(whCell.getByTestId(`order-tags-${id}-${first.id}`)).toHaveCount(0);
    await expect(whCell.getByTestId(`order-tags-${id}-more`)).toHaveText("+1");
    await expect(whCell.getByTestId(`order-tags-${id}-more`)).toHaveAttribute("title", onDetail);

    // The seller reads the same two — one tag list per order, both sides — and takes one off, whoever put it on.
    const owner = await pageAs(page.context().browser()!, OWNER, PASSWORD, ground.seller);
    const box = await sellerDetail(owner, "wh");
    await expect(box.getByTestId(`order-tag-${first.id}`)).toHaveText(onDetail);
    await expect(box.getByTestId(`order-tag-${second.id}`)).toHaveText(onPick);
    const row = await sellerRow(owner, "wh");
    // Pesanan's narrow Tag column (#223): the first by name (Pecah Belah) as a chip, Rak Retur behind a +1.
    await expect(row.getByTestId(`order-tags-${id}-${second.id}`)).toHaveText(onPick);
    await expect(row.getByTestId(`order-tags-${id}-${first.id}`)).toHaveCount(0);
    await expect(row.getByTestId(`order-tags-${id}-more`)).toHaveAttribute("title", onDetail);
    await sellerDetail(owner, "wh");
    await box.getByTestId(`order-tag-${second.id}-remove`).click();
    await expect(box.getByTestId(`order-tag-${second.id}`)).toHaveCount(0);
    await owner.close();

    expect(ids(await tagsOn(page, ground.warehouse, id))).toEqual([first.id]);
  });

  test("every status: a cancelled order is tagged by the seller and untagged by the warehouse", async ({ page }) => {
    const id = ground.o.cx!;

    await as(page, OWNER, PASSWORD, ground.seller);
    const detail = await api(page, `${RPC}/OrderDetail`, { teamId: ground.seller, orderId: id });
    expect(detail.order.status).toBe("ORDER_STATUS_CANCEL");
    const on = await api(page, `${RPC}/OrderTagAdd`, { teamId: ground.seller, orderId: id, tagId: ground.spare });
    expect(ids(on.tags as Tag[])).toEqual([ground.spare]);

    const staff = await pageAs(page.context().browser()!, STAFF, PASSWORD, ground.warehouse);
    expect(ids(await tagsOn(staff, ground.warehouse, id))).toEqual([ground.spare]);
    const off = await api(staff, `${RPC}/OrderTagRemove`, { teamId: ground.warehouse, orderId: id, tagId: ground.spare });
    expect(off.tags ?? []).toEqual([]);
    await staff.close();

    expect(await tagsOn(page, ground.seller, id)).toEqual([]);
  });

  test("one name, one tag: ' Urgent ' and 'URGENT' answer the 'urgent' that exists — never a twin", async ({ page }) => {
    const name = `e2e urgent ${SUFFIX}`;
    const id = ground.o.twin!;

    await as(page, OWNER, PASSWORD, ground.seller);
    const made = await api(page, `${RPC}/OrderTagCreate`, { teamId: ground.seller, name });
    expect(made.created).toBe(true);
    const tagId = String(made.tag.id);

    // Loose spaces and another case — from either side: the list is one for every team. The name stays as first typed.
    const spaced = await api(page, `${RPC}/OrderTagCreate`, { teamId: ground.seller, name: `  E2E   Urgent ${SUFFIX} ` });
    expect(spaced.created ?? false).toBe(false);
    expect(String(spaced.tag.id)).toBe(tagId);
    expect(spaced.tag.name).toBe(name);
    const staff = await pageAs(page.context().browser()!, STAFF, PASSWORD, ground.warehouse);
    const shouted = await api(staff, `${RPC}/OrderTagCreate`, { teamId: ground.warehouse, name: `E2E URGENT ${SUFFIX}` });
    expect(shouted.created ?? false).toBe(false);
    expect(String(shouted.tag.id)).toBe(tagId);
    await staff.close();
    expect((await tagsNamed(page, ground.seller, `urgent ${SUFFIX}`)).map((t) => t.id)).toEqual([tagId]);

    // On the screen: typed in upper case with loose spaces, the add box offers THAT tag and no Create.
    const box = await sellerDetail(page, "twin");
    await typeTag(page, ` E2E  URGENT ${SUFFIX} `);
    await expect(page.getByTestId(`order-tag-add-option-${tagId}`)).toBeVisible();
    await expect(page.getByTestId("order-tag-add-create-custom")).toHaveCount(0);
    await page.getByTestId(`order-tag-add-option-${tagId}`).click();
    await expect(box.getByTestId(`order-tag-${tagId}`)).toHaveText(name);

    // Typed once more, it is said to be on already — still no Create.
    await typeTag(page, `E2E Urgent ${SUFFIX}`);
    await expect(page.getByTestId(`order-tag-add-on-${tagId}`)).toBeVisible();
    await expect(page.getByTestId("order-tag-add-create-custom")).toHaveCount(0);
    await page.keyboard.press("Escape");

    expect(ids(await tagsOn(page, ground.seller, id))).toEqual([tagId]);
    expect((await tagsNamed(page, ground.seller, `urgent ${SUFFIX}`)).map((t) => t.id)).toEqual([tagId]);
  });

  test("the seller's Tag filter takes two tags: the list, Statistik and Ekspor hold the orders carrying ANY of them, kept as ?tag=", async ({
    page,
  }) => {
    const [f1, f2, f3] = [ground.o.f1!, ground.o.f2!, ground.o.f3!];
    const { fa, fb } = ground;

    await as(page, OWNER, PASSWORD, ground.seller);
    await page.goto("/orders");
    await expect(page.getByTestId(`order-row-${f3}`)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("orders-tag-filter").getByTestId("order-tag-filter-select")).toBeVisible();

    await pickTag(page, fa, FA_NAME);
    await pickTag(page, fb, FB_NAME);
    await page.keyboard.press("Escape");

    // Kept in the address; the rows are the two tagged orders, not the untagged one.
    await expect.poll(() => tagParam(page)).toBe(`${fa},${fb}`);
    const rows = page.locator('[data-testid^="order-row-"]');
    await expect(rows).toHaveCount(2);
    await expect(page.getByTestId(`order-row-${f1}`)).toBeVisible();
    await expect(page.getByTestId(`order-row-${f2}`)).toBeVisible();
    await expect(page.getByTestId(`order-row-${f3}`)).toHaveCount(0);

    // Statistik reads the same filter: two orders.
    const statRead = page.waitForRequest((r) => r.url().endsWith(`${RPC}/OrderStat`));
    await page.getByTestId("order-summary-toggle").click();
    const sent = JSON.parse((await statRead).postData() ?? "{}") as { filter?: { tagIds?: string[] } };
    expect([...(sent.filter?.tagIds ?? [])].sort()).toEqual([fa, fb].sort());
    await expect(page.getByTestId("order-summary-total")).toContainText("2 tx");

    // Ekspor writes the same two, each with its tag in the Tags column right after Status.
    const [download, request] = await Promise.all([
      page.waitForEvent("download", { timeout: 60_000 }),
      page.waitForRequest((r) => r.url().endsWith("/OrderExport")),
      page.getByTestId("orders-export").click(),
    ]);
    expect(request.postData() ?? "").toContain(fa);
    const file = await fileOf(download);
    const tagCol = file.col("Tags");
    expect(tagCol, JSON.stringify(file.header)).toBe(file.col("Status") + 1);
    expect([...file.ids].sort()).toEqual([f1, f2].sort());
    const tagsOf = Object.fromEntries(file.body.map((r) => [r[file.col("Order ID")] ?? "", r[tagCol] ?? ""]));
    expect(tagsOf).toEqual({ [f1]: FA_NAME, [f2]: FB_NAME });

    // The address alone brings the filter back — the-tag-filter-stays-on-one-line: FA the shut field's chip, FB its +1,
    // named by its title.
    await page.reload();
    await expect(page.getByTestId(`order-tag-filter-pick-${fa}`)).toBeVisible();
    const more = page.getByTestId("order-tag-filter-more");
    await expect(more).toHaveText("+1");
    await expect(more).toHaveAttribute("title", FB_NAME);
    await expect(rows).toHaveCount(2);

    // × takes every pick back: the untagged order is there again, its Tag cell drawn empty.
    await page.getByTestId("order-tag-filter-clear").click();
    await expect.poll(() => tagParam(page) ?? "").toBe("");
    await expect(page.getByTestId(`order-row-${f3}`)).toBeVisible();
    await expect(page.getByTestId(`order-tags-cell-${f3}`)).toBeAttached();
    await expect(page.getByTestId(`order-tags-${f3}`)).toHaveCount(0);
  });

  test("the warehouse's Tag filter narrows its rows, its tab counts and its Ekspor (Tags right after Status)", async ({ page }) => {
    const [f1, f2] = [ground.o.f1!, ground.o.f2!];
    const { fa, fb } = ground;

    await as(page, STAFF, PASSWORD, ground.warehouse);
    // Unfiltered, the building holds more than the two (every order of S and O ships from it). The tabs carry no numbers
    // any more (the-warehouse-list-is-laid-out-as-the-restock-list: *its tabs carry no numbers any more*; the cards follow
    // the Team filter alone), so the rows Semua draws are counted instead.
    const rows = page.locator('[data-testid^="pick-queue-row-"]');
    await page.goto("/warehouse-orders?step=all");
    await expect(page.getByTestId(`pick-queue-row-${ground.o.f3}`)).toBeVisible({ timeout: 15_000 });
    await expect.poll(async () => rows.count()).toBeGreaterThan(2);

    // On a desktop the Tag filter is a group of chips in the Filter panel (hfrada's 642c852c,
    // the-warehouse-filters-fold-behind-one-button): FA and FB picked there are a draft — the list and the address stay —
    // until Terapkan applies them; then each is a chip under the strip (active-filters-are-a-line-of-chips-under-the-strip).
    const bar = "warehouse-orders-filters";
    await page.getByTestId(`${bar}-open`).click();
    const panel = page.getByTestId(`${bar}-sheet`);
    await expect(panel.getByTestId("warehouse-orders-tag-filter")).toBeVisible();
    await panel.getByTestId(`warehouse-orders-tag-chip-${fa}`).click();
    await panel.getByTestId(`warehouse-orders-tag-chip-${fb}`).click();
    await expect(panel.getByTestId(`warehouse-orders-tag-chip-${fa}`)).toHaveAttribute("aria-pressed", "true");
    await expect(panel.getByTestId(`warehouse-orders-tag-chip-${fb}`)).toHaveAttribute("aria-pressed", "true");
    expect(tagParam(page), "nothing applied before Terapkan").toBeNull();
    await panel.getByTestId(`${bar}-apply`).click();
    await expect(panel).toBeHidden();

    // FA or FB — f1 pending (To Confirm), f2 confirmed; kept in the address, which alone brings it back.
    await expect.poll(() => tagParam(page)).toBe(`${fa},${fb}`);
    await page.reload();
    await expect(page.getByTestId(`${bar}-applied-tag-${fa}`)).toContainText(FA_NAME);
    await expect(page.getByTestId(`${bar}-applied-tag-${fb}`)).toContainText(FB_NAME);
    await expect(page.getByTestId(`${bar}-count`)).toHaveText("1");
    await expect(rows).toHaveCount(2, { timeout: 15_000 });
    await expect(page.getByTestId(`pick-queue-row-${f1}`)).toBeVisible();
    await expect(page.getByTestId(`pick-queue-row-${f2}`)).toBeVisible();
    // Each carries one tag: its chip alone, no +N (Order Gudang's narrow Tag column, #231).
    await expect(page.getByTestId(`order-tags-${f1}-${fa}`)).toHaveText(FA_NAME);
    await expect(page.getByTestId(`order-tags-${f1}-more`)).toHaveCount(0);
    await expect(page.getByTestId(`order-tags-${f2}-${fb}`)).toHaveText(FB_NAME);
    // The tab counts (Semua 2, To confirm 1, Picking 1, Packed 0) are gone with the tabs' numbers
    // (the-warehouse-list-is-laid-out-as-the-restock-list): the same figures are read below as each tab's rows.

    // Ekspor, nothing ticked — every row the filters show, the Tags column right after Status. A writer's desktop header
    // holds four actions, so Ekspor is behind its ⋯ (export-is-a-header-action, a-desktop-header-shows-three-actions).
    await page.getByTestId("warehouse-orders-actions").click();
    const [download, request] = await Promise.all([
      page.waitForEvent("download", { timeout: 60_000 }),
      page.waitForRequest((r) => r.url().endsWith("/OrderExport")),
      page.getByTestId("pick-queue-bulk-export").click(),
    ]);
    expect(request.postData() ?? "").toContain(fb);
    const file = await fileOf(download);
    const tagCol = file.col("Tags");
    expect(tagCol, JSON.stringify(file.header)).toBe(file.col("Status") + 1);
    expect([...file.ids].sort()).toEqual([f1, f2].sort());
    const tagsOf = Object.fromEntries(file.body.map((r) => [r[file.col("Order ID")] ?? "", r[tagCol] ?? ""]));
    expect(tagsOf).toEqual({ [f1]: FA_NAME, [f2]: FB_NAME });

    // A tab narrows within it: To Confirm is f1 alone, Picking f2 alone, Packed none (the old tab counts 1 · 1 · 0).
    await page.getByTestId("pick-tab-toConfirm").click();
    await expect(rows).toHaveCount(1);
    await expect(page.getByTestId(`pick-queue-row-${f1}`)).toBeVisible();
    await page.getByTestId("pick-tab-confirm").click();
    await expect(page.getByTestId("pick-tab-confirm")).toHaveAttribute("aria-selected", "true");
    await expect(rows).toHaveCount(1);
    await expect(page.getByTestId(`pick-queue-row-${f2}`)).toBeVisible();
    await page.getByTestId("pick-tab-packed").click();
    await expect(page.getByTestId("pick-tab-packed")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("pick-queue-empty")).toBeVisible();
    await expect(rows).toHaveCount(0);
  });

  test("root makes a system tag and puts it on; a selling owner cannot put it on or take it off — locked, Admin only, refused", async ({
    page,
  }) => {
    const name = `E2E Ord Audit Admin ${SUFFIX}`;
    const id = ground.o.sys!;
    const plain = ground.o.plain!;
    const browser = page.context().browser()!;

    // Root, on the seller's order page: Create system tag.
    await as(page, ROOT_USERNAME, ROOT_PASSWORD, ground.seller);
    const box = await sellerDetail(page, "sys");
    await typeTag(page, name);
    await expect(page.getByTestId("order-tag-add-create-custom")).toBeVisible();
    await page.getByTestId("order-tag-add-create-system").click();
    await expect(box.getByTestId("order-tags")).toContainText(name);
    const tag = await tagCalled(page, ground.seller, name);
    expect(tag.type).toBe(SYSTEM);
    const chip = box.getByTestId(`order-tag-${tag.id}`);
    await expect(chip).toHaveAttribute("data-tag-type", "system");
    await expect(chip.getByTestId(`order-tag-${tag.id}-lock`)).toBeVisible();
    // No app-owned order tags — nothing is locked for an admin: root keeps its ×.
    await expect(chip.getByTestId(`order-tag-${tag.id}-remove`)).toBeVisible();
    expect(ids(await tagsOn(page, ground.seller, id))).toEqual([tag.id]);

    // The owner: no put on, no take off, no system create, no rename, no delete — by any RPC.
    const owner = await pageAs(browser, OWNER, PASSWORD, ground.seller);
    const on = { teamId: ground.seller, orderId: plain, tagId: tag.id };
    const off = { teamId: ground.seller, orderId: id, tagId: tag.id };
    await refused(owner, `${RPC}/OrderSystemTagAdd`, on, "permission_denied");
    await refused(owner, `${RPC}/OrderTagAdd`, on, "permission_denied");
    await refused(owner, `${RPC}/OrderSystemTagRemove`, off, "permission_denied");
    await refused(owner, `${RPC}/OrderTagRemove`, off, "permission_denied");
    await refused(owner, `${RPC}/OrderTagSystemCreate`, { name: `E2E Ord Owner Sys ${SUFFIX}` }, "permission_denied");
    await refused(owner, `${RPC}/OrderTagRename`, { tagId: tag.id, name: `E2E Ord Owner ${SUFFIX}` }, "permission_denied");
    await refused(owner, `${RPC}/OrderTagDelete`, { tagId: tag.id }, "permission_denied");
    expect(ids(await tagsOn(owner, ground.seller, id))).toEqual([tag.id]);
    expect(await tagsOn(owner, ground.seller, plain)).toEqual([]);
    expect(await tagsNamed(owner, ground.seller, `Owner Sys ${SUFFIX}`)).toEqual([]);

    // …and on the owner's screen: the chip locked with no ×, the hint says why, no Kelola tag.
    const ownerBox = await sellerDetail(owner, "sys");
    await expect(ownerBox.getByTestId(`order-tag-${tag.id}-lock`)).toBeVisible();
    await expect(ownerBox.getByTestId(`order-tag-${tag.id}-remove`)).toHaveCount(0);
    await expect(ownerBox.getByTestId("order-tags-hint")).toContainText("A system tag (with a lock) is put on by an admin");
    await expect(owner.getByTestId("order-tag-manage")).toHaveCount(0);

    // On another order, typed, the system tag is offered greyed — Admin only — and no Create (the name exists).
    await sellerDetail(owner, "plain");
    await typeTag(owner, name);
    const option = owner.getByTestId(`order-tag-add-option-${tag.id}`);
    await expect(option).toBeVisible();
    await expect(option).toHaveAttribute("data-disabled", /.*/);
    await expect(option).toContainText("Admin only");
    await expect(owner.getByTestId("order-tag-add-create-custom")).toHaveCount(0);
    await expect(owner.getByTestId("order-tag-add-create-system")).toHaveCount(0);
    await owner.keyboard.press("Escape");
    expect(await tagsOn(owner, ground.seller, plain)).toEqual([]);
    await owner.close();
  });

  test("Kelola tag pesanan (root): a rename to a taken name is refused; the delete's confirm counts the orders and takes it off them", async ({
    page,
  }) => {
    const name = `E2E Ord Diperiksa ${SUFFIX}`;
    const taken = `E2E Ord Dipakai ${SUFFIX}`;
    const renamed = `E2E Ord Diperiksa Admin ${SUFFIX}`;
    const [a, b] = [ground.o.mga!, ground.o.mgb!];

    // Root makes a system tag (OrderTagSystemCreate) and puts it on two orders; a custom tag holds the other name.
    await as(page, ROOT_USERNAME, ROOT_PASSWORD, ground.seller);
    const made = await api(page, `${RPC}/OrderTagSystemCreate`, { name });
    expect(made.created).toBe(true);
    expect(made.tag.type).toBe(SYSTEM);
    const tagId = String(made.tag.id);
    for (const orderId of [a, b]) await api(page, `${RPC}/OrderSystemTagAdd`, { teamId: ground.seller, orderId, tagId });
    await api(page, `${RPC}/OrderTagCreate`, { teamId: ground.seller, name: taken });

    const box = await sellerDetail(page, "mga");
    await expect(box.getByTestId(`order-tag-${tagId}`)).toHaveText(name);
    await page.getByTestId("order-tag-manage").click();
    const dialog = page.getByTestId("order-tag-manage-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId(`order-tag-manage-usage-${tagId}`)).toHaveText("2 orders");

    // Renamed to a name another order tag carries, in another case: refused, said in the row.
    await dialog.getByTestId(`order-tag-manage-rename-${tagId}`).click();
    await dialog.getByTestId("order-tag-manage-name-input").fill(taken.toUpperCase());
    await dialog.getByTestId("order-tag-manage-save").click();
    await expect(dialog.getByTestId("order-tag-manage-taken")).toBeVisible();
    await refused(page, `${RPC}/OrderTagRename`, { tagId, name: taken.toLowerCase() }, "already_exists");
    expect((await tagCalled(page, ground.seller, name)).id).toBe(tagId);

    // A free name: renamed.
    await dialog.getByTestId("order-tag-manage-name-input").fill(renamed);
    await dialog.getByTestId("order-tag-manage-save").click();
    await expect(dialog.getByTestId("order-tag-manage-name-input")).toHaveCount(0);
    await expect(dialog.getByTestId(`order-tag-manage-row-${tagId}`)).toContainText(renamed);
    expect((await tagCalled(page, ground.seller, renamed)).id).toBe(tagId);

    // The delete asks first, naming how many orders it comes off — then it is off both, and off the list.
    await dialog.getByTestId(`order-tag-manage-delete-${tagId}`).click();
    await expect(page.getByRole("alertdialog")).toContainText("2 orders");
    await page.getByTestId("confirm-action").click();
    await expect(dialog.getByTestId(`order-tag-manage-row-${tagId}`)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(box.getByTestId(`order-tag-${tagId}`)).toHaveCount(0);
    expect(await tagsOn(page, ground.seller, a)).toEqual([]);
    expect(await tagsOn(page, ground.seller, b)).toEqual([]);
    expect(await tagsNamed(page, ground.seller, renamed)).toEqual([]);
  });

  test("a monitor reads an order's tags but cannot add, take off or make one", async ({ page }) => {
    const id = ground.o.mon!;

    await as(page, MONITOR, PASSWORD, ground.seller);
    expect(ids(await tagsOn(page, ground.seller, id))).toEqual([ground.read]);
    expect((await tagsNamed(page, ground.seller, `Dibaca ${SUFFIX}`)).map((t) => t.id)).toEqual([ground.read]);

    // The screen: the chip, read-only — no add box, no ×, no Kelola tag.
    const box = await sellerDetail(page, "mon");
    await expect(box.getByTestId(`order-tag-${ground.read}`)).toHaveText(`E2E Ord Dibaca ${SUFFIX}`);
    await expect(box.getByTestId(`order-tag-${ground.read}-remove`)).toHaveCount(0);
    await expect(page.getByTestId("order-tag-add")).toHaveCount(0);
    await expect(page.getByTestId("order-tag-add-input")).toHaveCount(0);
    await expect(page.getByTestId("order-tag-manage")).toHaveCount(0);

    // The API refuses every write.
    await refused(page, `${RPC}/OrderTagAdd`, { teamId: ground.seller, orderId: id, tagId: ground.spare }, "permission_denied");
    await refused(page, `${RPC}/OrderTagRemove`, { teamId: ground.seller, orderId: id, tagId: ground.read }, "permission_denied");
    await refused(page, `${RPC}/OrderTagCreate`, { teamId: ground.seller, name: `E2E Ord Monitor ${SUFFIX}` }, "permission_denied");
    expect(ids(await tagsOn(page, ground.seller, id))).toEqual([ground.read]);
    expect(await tagsNamed(page, ground.seller, `Ord Monitor ${SUFFIX}`)).toEqual([]);
  });

  test("another team's order is NotFound to a tag put on or taken off — from the seller, and from root's own team", async ({ page }) => {
    const other = ground.o.other!;

    await as(page, OWNER, PASSWORD, ground.seller);
    await refused(page, `${RPC}/OrderTagAdd`, { teamId: ground.seller, orderId: other, tagId: ground.spare }, "not_found");
    await refused(page, `${RPC}/OrderTagRemove`, { teamId: ground.seller, orderId: other, tagId: ground.spare }, "not_found");

    // The root team is neither side of the order.
    const root = await pageAs(page.context().browser()!, ROOT_USERNAME, ROOT_PASSWORD, "1");
    await refused(root, `${RPC}/OrderTagAdd`, { teamId: "1", orderId: other, tagId: ground.spare }, "not_found");

    // Nothing went on it: its own team reads none.
    expect(await tagsOn(root, ground.other, other)).toEqual([]);
    await root.close();
  });

  // #223 (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click, 🔄 2026-12-02): Pesanan's Tag column is
  // narrow at a desktop width — a row's FIRST chip and a +N on one line, the +N's hover naming the rest — so the Toko,
  // by-line and margin cells keep their width at 1440 beside the sidebar.
  test("Pesanan at 1440: a row with three tags shows one chip and +2 whose hover names the other two, on one line", async ({ browser }) => {
    const names = ["A", "B", "C"].map((k) => `E2E Ord Tiga ${k} ${SUFFIX}`);
    const id = ground.o.three!;

    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await as(page, OWNER, PASSWORD, ground.seller);
    for (const name of names) {
      const tagId = String((await api(page, `${RPC}/OrderTagCreate`, { teamId: ground.seller, name })).tag.id);
      await api(page, `${RPC}/OrderTagAdd`, { teamId: ground.seller, orderId: id, tagId });
    }
    expect((await tagsOn(page, ground.seller, id)).map((t) => t.name).sort()).toEqual(names);

    // WHEN — the seller's order list, searched for that order.
    const row = await sellerRow(page, "three");

    // One chip — the first by name — and +2, whose hover names the other two.
    const chips = row.getByTestId(`order-tags-${id}`).locator("[data-tag-type]");
    await expect(chips).toHaveText([names[0]!]);
    const more = row.getByTestId(`order-tags-${id}-more`);
    await expect(more).toHaveText("+2");
    await expect(more).toHaveAttribute("title", `${names[1]}, ${names[2]}`);
    // On one line: the chip and the +2 side by side.
    const [chipBox, moreBox] = [await chips.first().boundingBox(), await more.boundingBox()];
    expect(chipBox && moreBox, "chip and +2 drawn").toBeTruthy();
    expect(Math.abs(chipBox!.y + chipBox!.height / 2 - (moreBox!.y + moreBox!.height / 2)), "chip and +2 on one line").toBeLessThan(4);
    expect(moreBox!.x, "the +2 after the chip").toBeGreaterThan(chipBox!.x);
    await page.close();
  });

  // #231 (the same decision, 🔄 2026-12-02 "Order Gudang too"; the-order-tags-prototype-is-accepted): Order Gudang's Tag
  // column is narrow as Pesanan's — a row's FIRST chip and a +N on one line, the +N's hover naming the rest — and the
  // row's end never wraps: on one line at 1440 beside the sidebar, in Indonesian. Since hfrada 61b116a7 the row has no
  // step button at any width (a-rows-acts-are-all-in-its-menu-by-status): its end is the ⋯ alone, and the order, moved to
  // Pengambilan, has its *Daftar Ambil* there (pick-is-one-act).
  test("Order Gudang at 1440: a row with three tags shows one chip and +2 whose hover names the other two, and its ⋯ alone on one line", async ({
    browser,
  }) => {
    const names = ["A", "B", "C"].map((k) => `E2E Ord Gudang Tiga ${k} ${SUFFIX}`);
    const id = ground.o.gudang!;

    // The shipping warehouse's staff tags the pending order three times (the warehouse tags in every status), then
    // moves it to Pengambilan (processed) — its ⋯ then holds Daftar Ambil.
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await as(page, STAFF, PASSWORD, ground.warehouse);
    for (const name of names) {
      const tagId = String((await api(page, `${RPC}/OrderTagCreate`, { teamId: ground.warehouse, name })).tag.id);
      await api(page, `${RPC}/OrderTagAdd`, { teamId: ground.warehouse, orderId: id, tagId });
    }
    expect((await tagsOn(page, ground.warehouse, id)).map((t) => t.name).sort()).toEqual(names);
    const moved = await api(page, `${RPC}/OrderStatusChange`, { teamId: ground.warehouse, orderIds: [id], to: "ORDER_STATUS_PROCESSED" });
    expect((moved.results as { moved?: boolean }[])[0]?.moved, JSON.stringify(moved)).toBe(true);

    // WHEN — Order Gudang, in Indonesian (set after the sign-in, whose form the helper reads in English), its Dikemas
    // step searched for that order.
    await page.evaluate(() => window.localStorage.setItem("warehouse.lang", "id"));
    await page.goto(`/warehouse-orders?step=confirm&q=${encodeURIComponent(refOf("gudang"))}`);
    const row = page.getByTestId(`pick-queue-row-${id}`);
    await expect(row).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("html")).toHaveAttribute("lang", "id");

    // One chip — the first by name — and +2, whose hover names the other two.
    const cell = row.getByTestId(`order-tags-cell-${id}`);
    const chips = cell.getByTestId(`order-tags-${id}`).locator("[data-tag-type]");
    await expect(chips).toHaveText([names[0]!]);
    const more = cell.getByTestId(`order-tags-${id}-more`);
    await expect(more).toHaveText("+2");
    await expect(more).toHaveAttribute("title", `${names[1]}, ${names[2]}`);
    // On one line: the chip and the +2 side by side.
    const [chipBox, moreBox] = [await chips.first().boundingBox(), await more.boundingBox()];
    expect(chipBox && moreBox, "chip and +2 drawn").toBeTruthy();
    expect(Math.abs(chipBox!.y + chipBox!.height / 2 - (moreBox!.y + moreBox!.height / 2)), "chip and +2 on one line").toBeLessThan(4);
    expect(moreBox!.x, "the +2 after the chip").toBeGreaterThan(chipBox!.x);

    // a-rows-acts-are-all-in-its-menu-by-status REPLACES the row's step button (the-rows-button-is-its-steps-main-action,
    // a-rows-button-shows-only-from-1440 — no width has it): at 1440 the row ends with its ⋯ ALONE, on the row's one line,
    // and a Pengambilan order's main act — *Daftar Ambil* (pick-is-one-act; was the button *Ambil*) — is a line of that ⋯.
    await expect(row.getByTestId(`pick-queue-step-${id}`)).toHaveCount(0);
    const dots = row.getByTestId(`pick-queue-actions-${id}`);
    await expect(dots).toBeVisible();
    await expect(row.locator("td").last().locator("button, a"), "only the ⋯ at the row's end").toHaveCount(1);
    const [rowBox, dotsBox] = [await row.boundingBox(), await dots.boundingBox()];
    expect(rowBox && dotsBox, "row and ⋯ drawn").toBeTruthy();
    expect(dotsBox!.y, "the ⋯ inside its row").toBeGreaterThanOrEqual(rowBox!.y - 1);
    expect(dotsBox!.y + dotsBox!.height, "the ⋯ inside its row").toBeLessThanOrEqual(rowBox!.y + rowBox!.height + 1);
    await dots.click();
    await expect(page.getByTestId(`pick-queue-open-${id}`)).toHaveText("Daftar Ambil");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId(`pick-queue-row-menu-${id}`)).toHaveCount(0);
    await page.close();
  });

  // #233 (docs/technical/frontend/context_decision.md#ubah-tag-is-in-every-tagged-lists-row-menu, owner "A",
  // 2026-12-02): Pesanan's and Order Gudang's row ⋯ offer *Ubah Tag* — Pesanan after Ubah Toko, before the moves; Order
  // Gudang after Cetak Resi; every status — to whoever may tag the order (its two sides, never a monitor). It opens the
  // shared row-tag popup (a dialog on a desktop, titled *Tag · <the row's name>*, ×, Selesai; Esc closes it; the focus
  // goes back to the ⋯; a click in it never opens the order) holding the order pages' Tag box, compact. A put-on or a
  // take-off changes the row's chips in place, then the list re-reads — a tag-filtered list drops the row, its popup with it.
  test.describe("Ubah Tag from the order lists' row menu (#233)", () => {
    const onPesanan = /\/orders(\?[^/]*)?$/;
    const onOrderGudang = /\/warehouse-orders(\?[^/]*)?$/;

    // The menu's items, in order, by test id.
    const menuItems = (menu: Locator) =>
      menu.getByRole("menuitem").evaluateAll((els) => els.map((el) => el.getAttribute("data-testid") ?? ""));

    test("Pesanan, the selling owner: ⋯ → Ubah Tag opens 'Tag · <ref>'; a tag taken off and one made show in the row at once and on the order page; Selesai, Esc and × close it and the order never opens", async ({
      page,
    }) => {
      const id = ground.o.rowtag!;
      const ref = refOf("rowtag");
      const oldName = `E2E Ord Baris Lama ${SUFFIX}`;
      const newName = `E2E Ord Baris Baru ${SUFFIX}`;

      // The order carries one tag; the list is read in Indonesian (set after the sign-in).
      await as(page, OWNER, PASSWORD, ground.seller);
      const oldId = String((await api(page, `${RPC}/OrderTagCreate`, { teamId: ground.seller, name: oldName })).tag.id);
      await api(page, `${RPC}/OrderTagAdd`, { teamId: ground.seller, orderId: id, tagId: oldId });
      await page.evaluate(() => window.localStorage.setItem("warehouse.lang", "id"));
      const row = await sellerRow(page, "rowtag");
      await expect(page.locator("html")).toHaveAttribute("lang", "id");
      const cell = row.getByTestId(`order-tags-cell-${id}`);
      await expect(cell.getByTestId(`order-tags-${id}-${oldId}`)).toHaveText(oldName);

      // The row's ⋯: Ubah Tag after Ubah Toko (where offered), before every move.
      const dots = row.getByTestId(`order-actions-${id}`);
      await dots.click();
      const menu = page.getByTestId(`order-menu-${id}`);
      const item = menu.getByTestId(`order-editTags-${id}`);
      await expect(item).toHaveText("Ubah Tag");
      const items = await menuItems(menu);
      expect(items.filter((t) => t !== `order-changeShop-${id}`)[0], JSON.stringify(items)).toBe(`order-editTags-${id}`);
      expect(items.indexOf(`order-changeShop-${id}`), JSON.stringify(items)).toBeLessThan(items.indexOf(`order-editTags-${id}`));

      // The dialog: titled with the row's ref, the order's Tag box without its hint or Kelola tag; the order stays closed.
      await item.click();
      const popup = page.getByTestId(`order-list-tag-popup-${id}`);
      await expect(popup).toBeVisible();
      await expect(popup.getByText(`Tag · ${ref}`, { exact: true })).toBeVisible();
      await expect(popup.getByTestId("order-tags-box")).toBeVisible();
      await expect(popup.getByTestId("order-tags-hint")).toHaveCount(0);
      await expect(page.getByTestId("order-tag-manage")).toHaveCount(0);
      await expect(page).toHaveURL(onPesanan);

      // × takes the old tag off; a new name typed is made and put on — the row's chip follows while the dialog is open.
      await popup.getByTestId(`order-tag-${oldId}-remove`).click();
      await expect(popup.getByTestId(`order-tag-${oldId}`)).toHaveCount(0);
      await expect(cell.getByTestId(`order-tags-${id}-${oldId}`)).toHaveCount(0);
      await typeTag(page, newName);
      await page.getByTestId("order-tag-add-create-custom").click();
      await expect(popup.getByTestId("order-tags")).toContainText(newName);
      const made = await tagCalled(page, ground.seller, newName);
      expect(made.type).toBe(CUSTOM);
      await expect(popup.getByTestId(`order-tag-${made.id}`)).toHaveText(newName);
      await expect(cell.getByTestId(`order-tags-${id}-${made.id}`)).toHaveText(newName);
      await expect(cell.getByTestId(`order-tags-${id}-more`)).toHaveCount(0);

      // Selesai closes it, the focus back on the row's ⋯; the row keeps the new chip after the list's re-read.
      const done = popup.getByTestId(`order-list-tag-done-${id}`);
      await expect(done).toHaveText("Selesai");
      await done.click();
      await expect(popup).toHaveCount(0);
      await expect(dots).toBeFocused();
      await expect(cell.getByTestId(`order-tags-${id}-${made.id}`)).toHaveText(newName);
      await expect(cell.getByTestId(`order-tags-${id}-${oldId}`)).toHaveCount(0);

      // Esc and × close it too, the focus back on the ⋯ each time.
      for (const how of ["Esc", "×"]) {
        await dots.click();
        await menu.getByTestId(`order-editTags-${id}`).click();
        await expect(popup).toBeVisible();
        if (how === "Esc") await page.keyboard.press("Escape");
        else await popup.getByTestId(`order-list-tag-close-${id}`).click();
        await expect(popup, `closed by ${how}`).toHaveCount(0);
        await expect(dots, `the focus after ${how}`).toBeFocused();
      }

      // Nothing of it opened the order.
      await expect(page).toHaveURL(onPesanan);
      await expect(page.getByTestId("order-detail-page")).toHaveCount(0);
      expect(ids(await tagsOn(page, ground.seller, id))).toEqual([made.id]);

      // The order's page shows the new tag, the old one gone.
      const box = await sellerDetail(page, "rowtag");
      await expect(box.getByTestId(`order-tag-${made.id}`)).toHaveText(newName);
      await expect(box.getByTestId(`order-tag-${oldId}`)).toHaveCount(0);
    });

    test("Order Gudang, the shipping warehouse: ⋯ → Edit Tags (after the label item) — a tag taken off and one made show in the row at once and on the pick page; the order never opens", async ({
      page,
    }) => {
      const id = ground.o.pqtag!;
      const oldName = `E2E Ord Gudang Lama ${SUFFIX}`;
      const newName = `E2E Ord Gudang Baru ${SUFFIX}`;

      await as(page, STAFF, PASSWORD, ground.warehouse);
      const oldId = String((await api(page, `${RPC}/OrderTagCreate`, { teamId: ground.warehouse, name: oldName })).tag.id);
      await api(page, `${RPC}/OrderTagAdd`, { teamId: ground.warehouse, orderId: id, tagId: oldId });

      // The pending order's row on To Confirm, searched by its ref.
      await page.goto(`/warehouse-orders?step=toConfirm&q=${encodeURIComponent(refOf("pqtag"))}`);
      const row = page.getByTestId(`pick-queue-row-${id}`);
      await expect(row).toBeVisible({ timeout: 15_000 });
      const cell = row.getByTestId(`order-tags-cell-${id}`);
      await expect(cell.getByTestId(`order-tags-${id}-${oldId}`)).toHaveText(oldName);

      // The ⋯: Edit Tags right after the label item (Cetak Resi).
      const dots = row.getByTestId(`pick-queue-actions-${id}`);
      await dots.click();
      const menu = page.getByTestId(`pick-queue-row-menu-${id}`);
      const item = menu.getByTestId(`pick-queue-tags-${id}`);
      await expect(item).toHaveText("Edit Tags");
      const items = await menuItems(menu);
      expect(items.indexOf(`pick-queue-print-${id}`), JSON.stringify(items)).toBeGreaterThanOrEqual(0);
      expect(items.indexOf(`pick-queue-tags-${id}`), JSON.stringify(items)).toBe(items.indexOf(`pick-queue-print-${id}`) + 1);

      await item.click();
      const popup = page.getByTestId(`order-list-tag-popup-${id}`);
      await expect(popup).toBeVisible();
      await expect(popup.getByText(`Tags · #${id}`, { exact: true })).toBeVisible();
      await expect(popup.getByTestId("order-tags-hint")).toHaveCount(0);
      await expect(page).toHaveURL(onOrderGudang);

      // × takes the old tag off; a new name is made and put on — the row's chip follows while the dialog is open.
      await popup.getByTestId(`order-tag-${oldId}-remove`).click();
      await expect(popup.getByTestId(`order-tag-${oldId}`)).toHaveCount(0);
      await expect(cell.getByTestId(`order-tags-${id}-${oldId}`)).toHaveCount(0);
      await typeTag(page, newName);
      await page.getByTestId("order-tag-add-create-custom").click();
      await expect(popup.getByTestId("order-tags")).toContainText(newName);
      const made = await tagCalled(page, ground.warehouse, newName);
      await expect(cell.getByTestId(`order-tags-${id}-${made.id}`)).toHaveText(newName);

      // Done closes it, the focus back on the ⋯; the row keeps the chip after the re-read; the pick page never opened.
      await popup.getByTestId(`order-list-tag-done-${id}`).click();
      await expect(popup).toHaveCount(0);
      await expect(dots).toBeFocused();
      await expect(cell.getByTestId(`order-tags-${id}-${made.id}`)).toHaveText(newName);
      await expect(cell.getByTestId(`order-tags-${id}-${oldId}`)).toHaveCount(0);
      await expect(page).toHaveURL(onOrderGudang);
      expect(ids(await tagsOn(page, ground.warehouse, id))).toEqual([made.id]);

      // The order's own page (the row's own click since #238 — /warehouse-orders/<id>/detail, its Tag section; the pick
      // page has no Tag box any more) shows the new tag, the old one gone.
      await page.goto(`/warehouse-orders/${id}/detail`);
      const pickBox = page.getByTestId("warehouse-order-tags-panel").getByTestId("order-tags-box");
      await expect(pickBox.getByTestId(`order-tag-${made.id}`)).toHaveText(newName);
      await expect(pickBox.getByTestId(`order-tag-${oldId}`)).toHaveCount(0);
    });

    test("a monitor is offered no Ubah Tag — not in a Pesanan row's ⋯, not in Order Gudang's", async ({ page }) => {
      const id = ground.o.mon!;

      // Pesanan: the row reads its tag; a monitor's row offers no write, so it may draw no ⋯ — where it does, no Ubah Tag.
      await as(page, MONITOR, PASSWORD, ground.seller);
      const row = await sellerRow(page, "mon");
      await expect(row.getByTestId(`order-tags-${id}-${ground.read}`)).toHaveText(`E2E Ord Dibaca ${SUFFIX}`);
      const dots = row.getByTestId(`order-actions-${id}`);
      if ((await dots.count()) > 0) {
        await dots.click();
        await expect(page.getByTestId(`order-menu-${id}`)).toBeVisible();
        await expect(page.getByTestId(`order-editTags-${id}`)).toHaveCount(0);
        await page.keyboard.press("Escape");
      }
      await expect(page.locator('[data-testid^="order-editTags-"]')).toHaveCount(0);

      // Order Gudang, monitoring the warehouse: the ⋯ opens with the label item, and no Edit Tags.
      await page.evaluate((team) => window.sessionStorage.setItem("warehouse_revamp.team", team), ground.warehouse);
      await page.goto(`/warehouse-orders?step=toConfirm&q=${encodeURIComponent(refOf("mon"))}`);
      const whRow = page.getByTestId(`pick-queue-row-${id}`);
      await expect(whRow).toBeVisible({ timeout: 15_000 });
      await whRow.getByTestId(`pick-queue-actions-${id}`).click();
      const menu = page.getByTestId(`pick-queue-row-menu-${id}`);
      await expect(menu.getByTestId(`pick-queue-print-${id}`)).toBeVisible();
      await expect(menu.getByTestId(`pick-queue-tags-${id}`)).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(page.getByTestId(`order-list-tag-popup-${id}`)).toHaveCount(0);
    });

    test("a Tag-filtered Pesanan (?tag=): the filtered tag taken off in the row's popup drops the row, and the popup goes with it", async ({
      page,
    }) => {
      const id = ground.o.filt!;
      const name = `E2E Ord Saring Baris ${SUFFIX}`;

      await as(page, OWNER, PASSWORD, ground.seller);
      const tagId = String((await api(page, `${RPC}/OrderTagCreate`, { teamId: ground.seller, name })).tag.id);
      await api(page, `${RPC}/OrderTagAdd`, { teamId: ground.seller, orderId: id, tagId });

      // The list filtered by that tag: the one order.
      await page.goto(`/orders?tag=${tagId}`);
      const row = page.getByTestId(`order-row-${id}`);
      await expect(row).toBeVisible({ timeout: 15_000 });
      await expect(page.locator('[data-testid^="order-row-"]')).toHaveCount(1);

      await row.getByTestId(`order-actions-${id}`).click();
      await page.getByTestId(`order-menu-${id}`).getByTestId(`order-editTags-${id}`).click();
      const popup = page.getByTestId(`order-list-tag-popup-${id}`);
      await expect(popup.getByTestId(`order-tag-${tagId}`)).toHaveText(name);

      // × on the filtered tag: the row no longer carries it and leaves at the re-read — the popup with it.
      await popup.getByTestId(`order-tag-${tagId}-remove`).click();
      await expect(row).toHaveCount(0);
      await expect(popup).toHaveCount(0);
      await expect.poll(() => tagParam(page)).toBe(tagId);
      expect(await tagsOn(page, ground.seller, id)).toEqual([]);
    });

    test("every status: a cancelled order's ⋯ on Pesanan carries Edit Tags, and a tag goes on from it", async ({ page }) => {
      const id = ground.o.ended!;
      const spare = `E2E Ord Cadangan ${SUFFIX}`;

      await as(page, OWNER, PASSWORD, ground.seller);
      expect((await api(page, `${RPC}/OrderDetail`, { teamId: ground.seller, orderId: id })).order.status).toBe("ORDER_STATUS_CANCEL");

      // Pesanan › Cancelled, the order's row.
      await page.goto(`/orders?status=cancel&q=${encodeURIComponent(refOf("ended"))}`);
      await expect(page.getByTestId("orders-tab-cancel")).toHaveAttribute("aria-selected", "true");
      const row = page.getByTestId(`order-row-${id}`);
      await expect(row).toBeVisible({ timeout: 15_000 });
      await row.getByTestId(`order-actions-${id}`).click();
      const item = page.getByTestId(`order-menu-${id}`).getByTestId(`order-editTags-${id}`);
      await expect(item).toHaveText("Edit Tags");
      await item.click();
      const popup = page.getByTestId(`order-list-tag-popup-${id}`);
      await expect(popup.getByText(`Tags · ${refOf("ended")}`, { exact: true })).toBeVisible();

      // An existing tag picked goes on — in the row at once, and on the order.
      await typeTag(page, `Cadangan ${SUFFIX}`);
      await page.getByTestId(`order-tag-add-option-${ground.spare}`).click();
      await expect(popup.getByTestId(`order-tag-${ground.spare}`)).toHaveText(spare);
      await expect(row.getByTestId(`order-tags-${id}-${ground.spare}`)).toHaveText(spare);
      await popup.getByTestId(`order-list-tag-done-${id}`).click();
      await expect(popup).toHaveCount(0);
      expect(ids(await tagsOn(page, ground.seller, id))).toEqual([ground.spare]);
    });
  });
});
