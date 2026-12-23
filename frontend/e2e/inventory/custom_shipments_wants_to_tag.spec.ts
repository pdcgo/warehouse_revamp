import { expect, test } from "@playwright/test";
import type { Browser, Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { SUFFIX, api, login } from "../shared/restock_helpers";

// CUSTOM SHIPMENT (KIRIM PAKET) TAGS — end to end, on the real server and Postgres (backlog #192 the backend, #193 the
// screens). A REGRESSION spec: no acceptance row names parcel tags yet, so its checks are plain tests. The rules:
//
//   custom-shipments-have-their-own-tag-list (docs/business/custom_shipments/context_decision.md) — the parcels keep a tag
//     list of their OWN, one for every team, a name unique within it; `system` or `custom`; a custom tag is made, put on
//     and taken off by anyone who may tag the parcel — its owning selling team (owner, admin, CS) and its warehouse (the
//     one it ships from or, for a supplier's reshipping, comes to: owner, admin, staff) — in every status, never a
//     monitor; a system tag made, put on or taken off, and any tag renamed or deleted (it comes off every parcel), by
//     Root / the Administrator only; another team's parcel is NotFound;
//   its rows *the lists* / *the parcel page* and the ✅ Built (#193) line — both lists (/inventories/custom-shipments: the
//     selling team's and the warehouse's queue) carry a Tag column right before Created (two chips + N, the system's
//     first, locked) and a Tag filter (several tags, ANY of them, `?tag=1,2`, cleared by Hapus Filter); the selling
//     parcel page a Tag box in its parcel card, the warehouse's pick page a Tag card (since #489 the warehouse's parcel
//     page's Tag section — the-warehouses-parcel-page-is-in-sections), an inbound reshipping's page a Tag
//     card; add from the list, Buat tag, × on a tag; Root / the Administrator also Buat tag sistem, × on a system tag and
//     Kelola tag kirim paket (counts, rename — a taken name refused — delete with a count confirm); a monitor reads only;
//   custom-shipment-tags-are-edited-in-the-row-too (#202; since #207/#208 opened from the row's ⋯ → Ubah Tag, a dialog
//     since #230, per
//     docs/technical/frontend/context_decision.md#a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click) —
//     the `from the list row` describe below.
//
// The ground, all the spec's own (root seeds it through the API): a selling team S whose parcels ship from its warehouse
// W, an admin team A, and a second selling team L owned by S's owner (S's parcels are ANOTHER TEAM'S to it); S's OWNER
// and CS, W's STAFF and OWNER (WOWNER) and A's owner (a MONITOR). Stock: one restock of 20 units counted in with 2 broken (18 on the rack),
// so every test has a sample of its own (one unit each) and the broken units come back as a supplier's reshipping — the
// INBOUND parcel. Tags are ONE list for every team: every tag name carries SUFFIX.

const PASSWORD = "e2e-kj-tags-1";
const OWNER = `e2ekjown${SUFFIX}`;
const CS = `e2ekjcs${SUFFIX}`;
const STAFF = `e2ekjstf${SUFFIX}`;
const MONITOR = `e2ekjmon${SUFFIX}`;
const WOWNER = `e2ekjwown${SUFFIX}`;
const SVC = "inventory.v1.CustomShipmentService";
const RESTOCKS = "inventory.v1.RestockRequestService";
const SYSTEM = "CUSTOM_SHIPMENT_TAG_TYPE_SYSTEM";
const CUSTOM = "CUSTOM_SHIPMENT_TAG_TYPE_CUSTOM";

type Tag = { id: string; name: string; type: string; customShipmentCount?: string };

// One sample of one unit per key, each test its own.
const PARCELS = ["both", "f1", "f2", "f3", "sys", "mga", "mgb", "cs", "mon", "row", "rowwh", "rowf"] as const;

const name = (word: string) => `E2E KJ ${word} ${SUFFIX}`;
const FA_NAME = name("Saring A");
const FB_NAME = name("Saring B");
const READ_NAME = name("Dibaca");

const ground = {
  seller: "",
  warehouse: "",
  other: "",
  admin: "",
  p: {} as Record<string, string>,
  inbound: "",
  // the filter's two tags (f1 carries FA, f2 FB, f3 none), the monitor's read tag (on `mon`), a spare custom tag and an
  // admin's system tag nobody may put on but an admin
  fa: "",
  fb: "",
  read: "",
  spare: "",
  locked: "",
};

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
  expect(res.body.code, `${method} ${JSON.stringify(body)}: ${JSON.stringify(res.body)}`).toBe(code);
}

// The parcels' tag list, the tags whose name contains `q` (any case), as `teamId`'s caller reads it.
async function tagsNamed(page: Page, teamId: string, q: string): Promise<Tag[]> {
  const res = await api(page, `${SVC}/CustomShipmentTagList`, { teamId, q, page: { page: 1, limit: 200 } });

  return (res.tags ?? []) as Tag[];
}

// The ONE tag carrying exactly this name.
async function tagCalled(page: Page, teamId: string, tagName: string): Promise<Tag> {
  const hits = (await tagsNamed(page, teamId, tagName)).filter((t) => t.name.toLowerCase() === tagName.toLowerCase());
  expect(hits, `custom shipment tags named ${tagName}`).toHaveLength(1);

  return hits[0]!;
}

// A parcel's tags as `teamId` (one of its sides) reads them on CustomShipmentDetail — in the server's order.
async function tagsOn(page: Page, teamId: string, id: string): Promise<Tag[]> {
  const res = await api(page, `${SVC}/CustomShipmentDetail`, { teamId, id });

  return (res.customShipment.tags ?? []) as Tag[];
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

// The selling team's parcel page — the Tag box in its parcel card.
async function sellerParcel(page: Page, id: string) {
  await page.goto(`/inventories/custom-shipments/${id}`);
  await expect(page.getByTestId("custom-shipment-detail-page")).toBeVisible();
  const box = page.getByTestId("custom-shipment-detail-tags").getByTestId("custom-shipment-tags-box");
  await expect(box).toBeVisible();

  return box;
}

// The warehouse's page of the parcel — its Tag section. Since #489 the warehouse's `/inventories/custom-shipments/:id`
// is the PARCEL page in sections (docs/technical/frontend/custom_shipment_warehouse_decision.md
// the-warehouses-parcel-page-is-in-sections: Barang, Paket, Info, Tag, Catatan, Riwayat); its pick page is gone — picking
// is the pick list (several-parcels-are-picked-in-one-walk). Where a test's title says "its pick page", this is the
// warehouse's page of the parcel that carries the tags now.
async function pickPage(page: Page, id: string) {
  await page.goto(`/inventories/custom-shipments/${id}`);
  await expect(page.getByTestId("custom-shipment-warehouse-page")).toBeVisible();
  const box = page.getByTestId("custom-shipment-detail-tags").getByTestId("custom-shipment-tags-box");
  await expect(box).toBeVisible();

  return box;
}

// An inbound reshipping's page, on `side` — its Tag section. a-reshippings-page-is-its-readers-own: the page
// (pages/reshipping-detail, the address kept) is the restock's for the warehouse and the parcel's for the selling team,
// the tags a section of each (`inbound-section-tags`) where the old inbound page drew a Tag card.
async function inboundPage(page: Page, id: string, side: "selling" | "warehouse") {
  await page.goto(`/inventories/custom-shipments/in/${id}`);
  await expect(page.getByTestId("inbound-detail-page")).toHaveAttribute("data-side", side);
  const box = page.getByTestId("inbound-section-tags").getByTestId("custom-shipment-tags-box");
  await expect(box).toBeVisible();

  return box;
}

// Type into a parcel page's add box (it opens on the click).
async function typeTag(page: Page, text: string) {
  const input = page.getByTestId("custom-shipment-tag-add-input");
  await input.click();
  await input.fill(text);
}

// The list (either side) — one parcel's row, drawn.
async function listRow(page: Page, id: string, query = "") {
  await page.goto(`/inventories/custom-shipments${query}`);
  const row = page.getByTestId(`custom-shipment-row-${id}`);
  await expect(row).toBeVisible({ timeout: 15_000 });

  return row;
}

// Pick one tag in a list's Tag filter: the list opened, the name typed to narrow it, the option clicked — ticked in the
// list. the-tag-filter-stays-on-one-line: in a list's strip the field hides its picks while the list is open and, shut,
// draws the first pick as a chip and the rest as one `+N` chip whose title names them — so the list is shut (Escape) and
// the pick read on the shut field.
async function pickTag(page: Page, tagId: string, tagName: string) {
  const input = page.getByTestId("custom-shipment-tag-filter-input");
  const option = page.getByTestId(`custom-shipment-tag-filter-option-${tagId}`);
  await input.click();
  await expect(option).toBeVisible();
  await input.fill(tagName);
  await option.click();
  await expect(option).toHaveAttribute("data-state", "checked");
  await input.press("Escape");
  await expect(option).toBeHidden();
  await expect.poll(() => filterPicks(page)).toContain(tagName);
}

// The tags a shut Tag filter in a strip names, in order: its chip (the first pick), then those its `+N` chip's title
// names (the-tag-filter-stays-on-one-line).
async function filterPicks(page: Page) {
  const chips = await page.getByTestId("custom-shipment-tag-filter-picks").locator("[data-tag-type]").allTextContents();
  const more = page.getByTestId("custom-shipment-tag-filter-more");
  const rest = (await more.count()) > 0 ? ((await more.getAttribute("title")) ?? "").split(", ") : [];

  return [...chips.map((chip) => chip.trim()), ...rest];
}

const tagParam = (page: Page) => new URL(page.url()).searchParams.get("tag");
const sortedParam = (page: Page) => (tagParam(page) ?? "").split(",").filter(Boolean).sort().join(",");

// The list table's header cells, trimmed.
async function headers(page: Page) {
  return (await page.getByTestId("custom-shipments-table").locator("thead th").allInnerTexts()).map((h) => h.trim());
}

// The chips inside `scope`, in the order they are drawn — their test ids.
async function chipOrder(scope: Locator) {
  return scope.locator("[data-tag-type]").evaluateAll((els) => els.map((el) => el.getAttribute("data-testid")));
}

const rows = (page: Page) => page.locator('[data-testid^="custom-shipment-row-"]');

test.describe("custom shipment tags", () => {
  test.describe.configure({ timeout: 120_000 });

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    const page = await browser.newPage();
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);

    const team = async (teamName: string, teamCode: string, type: string, ownerUserId = ROOT_USER_ID) =>
      String((await api(page, "team.v1.TeamService/TeamCreate", { name: teamName, teamCode, type, ownerUserId })).team.id);
    const user = async (teamId: string, username: string, role: string) =>
      String((await api(page, "user.v1.UserService/CreateUser", { teamId, username, password: PASSWORD, name: username, role })).user.id);

    ground.seller = await team(`E2E KJ Seller ${SUFFIX}`, `KJP${SUFFIX}`, "TEAM_TYPE_SELLING");
    ground.warehouse = await team(`E2E KJ Gudang ${SUFFIX}`, `KJW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
    ground.admin = await team(`E2E KJ Admin ${SUFFIX}`, `KJM${SUFFIX}`, "TEAM_TYPE_ADMIN");
    const ownerId = await user(ground.seller, OWNER, "ROLE_SELLING_OWNER");
    await user(ground.seller, CS, "ROLE_SELLING_CS");
    await user(ground.warehouse, STAFF, "ROLE_WAREHOUSE_STAFF");
    await user(ground.warehouse, WOWNER, "ROLE_WAREHOUSE_OWNER");
    await user(ground.admin, MONITOR, "ROLE_ADMIN_OWNER");
    // A second selling team of the same owner: S's parcels are another team's to it.
    ground.other = await team(`E2E KJ Lain ${SUFFIX}`, `KJL${SUFFIX}`, "TEAM_TYPE_SELLING", ownerId);

    const rack = String(
      (await api(page, "inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `kj-${SUFFIX}`, name: "E2E KJ shelf" })).rack.id,
    );
    const category = (await api(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E KJ Cat ${SUFFIX}` })).category.id;
    const product = (
      await api(page, "product.v1.ProductService/ProductCreate", {
        teamId: ground.seller,
        productCodePart: `KJR${SUFFIX}`,
        name: `E2E KJ Gelas ${SUFFIX}`,
        categoryId: category,
      })
    ).product;
    const supplier = String(
      (
        await api(page, "supplier.v1.SupplierService/SupplierCreate", {
          teamId: ground.seller,
          name: `E2E KJ Pemasok ${SUFFIX}`,
          contact: "0812-7700-1234",
          address: "Jl. Pemasok Tag No. 5, Bandung",
        })
      ).supplier.id,
    );
    const account = String(
      (
        await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId: ground.seller,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E KJ BCA ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `E2E-KJ-${SUFFIX}`,
          openingBalance: 1_000_000,
          openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
        })
      ).account.id,
    );

    // 20 units from the supplier, counted in with 2 broken: 18 on the rack.
    const restock = (
      await api(page, `${RESTOCKS}/RestockRequestCreate`, {
        teamId: ground.seller,
        warehouseId: ground.warehouse,
        financeAccountId: account,
        receipt: `E2E-KJ-${SUFFIX}`,
        items: [
          { productId: product.id, productCode: product.productCode, name: `E2E KJ Gelas ${SUFFIX}`, count: 20, total: 200_000, supplierId: supplier },
        ],
      })
    ).request;
    await api(page, `${RESTOCKS}/RestockRequestAccept`, {
      teamId: ground.warehouse,
      requestId: restock.id,
      lines: [
        { itemId: restock.items[0].id, receivedCount: 20, brokenCount: 2, brokenNote: "pecah di jalan", placements: [{ placementId: rack, quantity: 18 }] },
      ],
    });

    const channels = await api(page, "shipment.v1.ShipmentChannelService/ShipmentChannelList", {
      dataRequest: ["SHIPMENT_CHANNEL_LIST_DATA_TYPE_CHANNEL"],
      page: { page: 1, limit: 100 },
    });
    const map = (channels.items as { channel?: { mapData: Record<string, { code: string }> } }[]).find((i) => i.channel)?.channel?.mapData;
    const jne = Object.entries(map ?? {}).find(([, c]) => c.code === "jne")?.[0] ?? "";
    expect(jne, "the seeded jne courier").toBeTruthy();

    // A sample of one unit per test, Gudang bayar — asked by S, shipped from W.
    for (const key of PARCELS) {
      const made = await api(page, `${SVC}/CustomShipmentCreate`, {
        teamId: ground.seller,
        kind: "CUSTOM_SHIPMENT_KIND_SAMPLE",
        warehouseId: ground.warehouse,
        lines: [{ productId: product.id, quantity: "1" }],
        recipient: { name: `E2E KJ Penerima ${key} ${SUFFIX}`, phone: "081234567890", address: "Jl. Melati 7, Bandung" },
        shipmentChannelId: jne,
        payer: "CUSTOM_SHIPMENT_PAYER_WAREHOUSE",
        idempotencyKey: `e2e-kj-${key}-${SUFFIX}`,
      });
      ground.p[key] = String(made.customShipment.id);
    }

    // The supplier resends the 2 broken units: the reshipping's INBOUND parcel, coming to W.
    const reship = await api(page, `${RESTOCKS}/RestockResolutionCreate`, {
      teamId: ground.seller,
      restockId: restock.id,
      type: "RESTOCK_RESOLUTION_TYPE_RESHIPPING",
      note: `kirim ulang ${SUFFIX}`,
      reshipping: { shipmentChannelId: jne, lines: [{ productId: product.id, count: "2", priceUnit: 10_000 }] },
      idempotencyKey: `e2e-kj-reship-${SUFFIX}`,
    });
    ground.inbound = String(reship.customShipment.id);

    // The filter's ground (FA on f1, FB on f2, none on f3), the monitor's tag on `mon`, a spare custom tag and an admin's
    // system tag.
    const make = async (tagName: string) => String((await api(page, `${SVC}/CustomShipmentTagCreate`, { teamId: ground.seller, name: tagName })).tag.id);
    ground.fa = await make(FA_NAME);
    ground.fb = await make(FB_NAME);
    ground.read = await make(READ_NAME);
    ground.spare = await make(name("Cadangan"));
    ground.locked = String((await api(page, `${SVC}/CustomShipmentTagSystemCreate`, { name: name("Kunci Admin") })).tag.id);
    for (const [key, tagId] of [
      ["f1", ground.fa],
      ["f2", ground.fb],
      ["mon", ground.read],
    ] as const) {
      await api(page, `${SVC}/CustomShipmentTagAdd`, { teamId: ground.seller, customShipmentId: ground.p[key], tagId });
    }

    await page.close();
  });

  test("both sides tag one parcel: the selling owner makes a tag on its parcel page, the warehouse staff another on its pick page — each chip on the selling list and the warehouse's queue", async ({
    page,
  }) => {
    const bySeller = name("Kemasan Penjual");
    const byWarehouse = name("Rak Gudang");
    const id = ground.p.both!;
    const browser = page.context().browser()!;

    // The owner, on its parcel page (Diminta): Buat tag — a custom one only, the owner is no admin.
    await as(page, OWNER, PASSWORD, ground.seller);
    const box = await sellerParcel(page, id);
    await expect(box.getByTestId("custom-shipment-tags")).toHaveCount(0);
    await expect(page.getByTestId("custom-shipment-tag-manage")).toHaveCount(0);
    await typeTag(page, bySeller);
    await expect(page.getByTestId("custom-shipment-tag-add-create-custom")).toBeVisible();
    await expect(page.getByTestId("custom-shipment-tag-add-create-system")).toHaveCount(0);
    await page.getByTestId("custom-shipment-tag-add-create-custom").click();
    await expect(box.getByTestId("custom-shipment-tags")).toContainText(bySeller);
    const first = await tagCalled(page, ground.seller, bySeller);
    expect(first.type).toBe(CUSTOM);
    const chip = box.getByTestId(`custom-shipment-tag-${first.id}`);
    await expect(chip).toHaveText(bySeller);
    await expect(chip).toHaveAttribute("data-tag-type", "custom");
    expect(ids(await tagsOn(page, ground.seller, id))).toEqual([first.id]);

    // The selling list: a Tag column right before Created, the row carrying the chip.
    const row = await listRow(page, id);
    const head = await headers(page);
    expect(head.indexOf("Tags"), JSON.stringify(head)).toBeGreaterThan(0);
    expect(head.indexOf("Tags") + 1, JSON.stringify(head)).toBe(head.indexOf("Created"));
    await expect(row.getByTestId(`custom-shipment-list-tags-${id}-${first.id}`)).toHaveText(bySeller);

    // The warehouse's queue: the same column, the same chip on the parcel's row.
    const staff = await pageAs(browser, STAFF, PASSWORD, ground.warehouse);
    const whRow = await listRow(staff, id);
    await expect(staff.getByTestId("custom-shipments-warehouse")).toBeVisible();
    const whHead = await headers(staff);
    expect(whHead.indexOf("Tags") + 1, JSON.stringify(whHead)).toBe(whHead.indexOf("Created"));
    await expect(whRow.getByTestId(`custom-shipment-list-tags-${id}-${first.id}`)).toHaveText(bySeller);

    // The staff, on its page of the parcel (the Tag section — the pick page's Tag card before #489): the seller's chip,
    // and Buat tag of its own.
    const pickBox = await pickPage(staff, id);
    await expect(pickBox.getByTestId(`custom-shipment-tag-${first.id}`)).toHaveText(bySeller);
    await typeTag(staff, byWarehouse);
    await expect(staff.getByTestId("custom-shipment-tag-add-create-system")).toHaveCount(0);
    await staff.getByTestId("custom-shipment-tag-add-create-custom").click();
    await expect(pickBox.getByTestId("custom-shipment-tags")).toContainText(byWarehouse);
    const second = await tagCalled(staff, ground.warehouse, byWarehouse);
    expect(second.type).toBe(CUSTOM);
    expect(ids(await tagsOn(staff, ground.warehouse, id))).toEqual([first.id, second.id].sort());
    // The queue's row: since #489 the warehouse's table draws its Tag column NARROW — the first chip and a `+N` whose
    // hover names the rest (custom_shipment_warehouse_decision.md the-warehouses-table-has-no-recipient; the restock
    // lists' narrow Tag column) — so the seller's chip stays drawn and the warehouse's tag is the +1, named by its title.
    const whRowAfter = await listRow(staff, id);
    await expect(whRowAfter.getByTestId(`custom-shipment-list-tags-${id}-${first.id}`)).toHaveText(bySeller);
    const more = whRowAfter.getByTestId(`custom-shipment-list-tags-${id}-more`);
    await expect(more).toHaveText("+1");
    await expect(more).toHaveAttribute("title", byWarehouse);

    // The selling side reads the warehouse's tag — on the list and on its parcel page — and × takes it off, whoever put it on.
    // the-selling-list-keeps-twelve-columns: the selling list's Tag cell is narrow as the queue's — the seller's chip drawn,
    // the warehouse's tag the +1, named by its title.
    const rowAgain = await listRow(page, id);
    await expect(rowAgain.getByTestId(`custom-shipment-list-tags-${id}-${first.id}`)).toHaveText(bySeller);
    const sellerMore = rowAgain.getByTestId(`custom-shipment-list-tags-${id}-more`);
    await expect(sellerMore).toHaveText("+1");
    await expect(sellerMore).toHaveAttribute("title", byWarehouse);
    await sellerParcel(page, id);
    await expect(box.getByTestId(`custom-shipment-tag-${second.id}`)).toHaveText(byWarehouse);
    await box.getByTestId(`custom-shipment-tag-${second.id}-remove`).click();
    await expect(box.getByTestId(`custom-shipment-tag-${second.id}`)).toHaveCount(0);
    await expect(box.getByTestId(`custom-shipment-tag-${first.id}`)).toBeVisible();
    expect(ids(await tagsOn(staff, ground.warehouse, id))).toEqual([first.id]);
    // The tag stays on the parcels' list — only this parcel lost it.
    expect((await tagsNamed(page, ground.seller, byWarehouse)).map((t) => t.id)).toEqual([second.id]);
    await staff.close();
  });

  test("the Tag filter takes two tags on the selling list — ANY of them, kept as ?tag=, cleared by Hapus Filter — and narrows the warehouse's queue alike", async ({
    page,
  }) => {
    const [f1, f2, f3] = [ground.p.f1!, ground.p.f2!, ground.p.f3!];
    const { fa, fb } = ground;
    const both = [fa, fb].sort().join(",");

    await as(page, OWNER, PASSWORD, ground.seller);
    await listRow(page, f3);
    // Unfiltered: every parcel of S, the inbound one too.
    await expect.poll(() => rows(page).count()).toBeGreaterThan(2);
    await expect(page.getByTestId("custom-shipment-tag-filter").getByTestId("custom-shipment-tag-filter-select")).toBeVisible();

    await pickTag(page, fa, FA_NAME);
    await pickTag(page, fb, FB_NAME);
    await page.keyboard.press("Escape");

    // Kept in the address; the rows are the two tagged parcels, not the untagged one.
    await expect.poll(() => sortedParam(page)).toBe(both);
    await expect(rows(page)).toHaveCount(2, { timeout: 15_000 });
    await expect(page.getByTestId(`custom-shipment-row-${f1}`)).toBeVisible();
    await expect(page.getByTestId(`custom-shipment-row-${f2}`)).toBeVisible();
    await expect(page.getByTestId(`custom-shipment-row-${f3}`)).toHaveCount(0);
    await expect(page.getByTestId(`custom-shipment-list-tags-${f1}-${fa}`)).toHaveText(FA_NAME);
    await expect(page.getByTestId(`custom-shipment-list-tags-${f2}-${fb}`)).toHaveText(FB_NAME);

    // The address alone brings the filter back — the-tag-filter-stays-on-one-line: FA the shut field's chip, FB its +1,
    // named by its title.
    await page.reload();
    await expect(page.getByTestId(`custom-shipment-tag-filter-pick-${fa}`)).toBeVisible();
    const more = page.getByTestId("custom-shipment-tag-filter-more");
    await expect(more).toHaveText("+1");
    await expect(more).toHaveAttribute("title", FB_NAME);
    await expect(rows(page)).toHaveCount(2, { timeout: 15_000 });

    // Hapus Filter takes it off: the address loses ?tag=, the untagged parcel is back with its Tag cell drawn empty.
    await page.getByTestId("custom-shipment-filters-clear").click();
    await expect.poll(() => tagParam(page) ?? "").toBe("");
    await expect(page.getByTestId(`custom-shipment-row-${f3}`)).toBeVisible();
    await expect(page.getByTestId(`custom-shipment-list-tags-cell-${f3}`)).toBeAttached();
    await expect(page.getByTestId(`custom-shipment-list-tags-${f3}`)).toHaveCount(0);
    await expect(page.getByTestId(`custom-shipment-tag-filter-pick-${fa}`)).toHaveCount(0);

    // The warehouse's queue, by the address: the same two rows; Hapus Filter clears it there too.
    const staff = await pageAs(page.context().browser()!, STAFF, PASSWORD, ground.warehouse);
    await listRow(staff, f3);
    await expect.poll(() => rows(staff).count()).toBeGreaterThan(2);
    await staff.goto(`/inventories/custom-shipments?tag=${fa},${fb}`);
    await expect(staff.getByTestId("custom-shipments-warehouse")).toBeVisible();
    // the-tag-filter-stays-on-one-line: FA the shut field's chip, FB its +1, named by its title.
    await expect(staff.getByTestId(`custom-shipment-tag-filter-pick-${fa}`)).toBeVisible();
    const staffMore = staff.getByTestId("custom-shipment-tag-filter-more");
    await expect(staffMore).toHaveText("+1");
    await expect(staffMore).toHaveAttribute("title", FB_NAME);
    await expect(rows(staff)).toHaveCount(2, { timeout: 15_000 });
    await expect(staff.getByTestId(`custom-shipment-row-${f1}`)).toBeVisible();
    await expect(staff.getByTestId(`custom-shipment-row-${f2}`)).toBeVisible();
    await expect(staff.getByTestId(`custom-shipment-list-tags-${f1}-${fa}`)).toHaveText(FA_NAME);
    await staff.getByTestId("custom-shipment-filters-clear").click();
    await expect.poll(() => tagParam(staff) ?? "").toBe("");
    await expect(staff.getByTestId(`custom-shipment-row-${f3}`)).toBeVisible();
    await staff.close();
  });

  test("root makes a system tag on the parcel page and puts it on — a locked chip, drawn before the custom ones; the owner sees it locked, with no ×", async ({
    page,
  }) => {
    // Named so a sort by name alone would draw the custom tag first.
    const custom = name("Aa Kustom");
    const system = name("Zz Sistem");
    const id = ground.p.sys!;

    await as(page, ROOT_USERNAME, ROOT_PASSWORD, ground.seller);
    const customId = String((await api(page, `${SVC}/CustomShipmentTagCreate`, { teamId: ground.seller, name: custom })).tag.id);
    await api(page, `${SVC}/CustomShipmentTagAdd`, { teamId: ground.seller, customShipmentId: id, tagId: customId });

    // Root, on the seller's parcel page: both creates offered; Buat tag sistem.
    const box = await sellerParcel(page, id);
    await expect(page.getByTestId("custom-shipment-tag-manage")).toBeVisible();
    await typeTag(page, system);
    await expect(page.getByTestId("custom-shipment-tag-add-create-custom")).toBeVisible();
    await page.getByTestId("custom-shipment-tag-add-create-system").click();
    await expect(box.getByTestId("custom-shipment-tags")).toContainText(system);
    const tag = await tagCalled(page, ground.seller, system);
    expect(tag.type).toBe(SYSTEM);
    const chip = box.getByTestId(`custom-shipment-tag-${tag.id}`);
    await expect(chip).toHaveAttribute("data-tag-type", "system");
    await expect(chip.getByTestId(`custom-shipment-tag-${tag.id}-lock`)).toBeVisible();
    // No app-owned parcel tags: nothing is locked for an admin — root keeps its ×.
    await expect(chip.getByTestId(`custom-shipment-tag-${tag.id}-remove`)).toBeVisible();

    // The system's first — on the page, in the answer and on the list's row.
    expect(await chipOrder(box.getByTestId("custom-shipment-tags"))).toEqual([`custom-shipment-tag-${tag.id}`, `custom-shipment-tag-${customId}`]);
    expect((await tagsOn(page, ground.seller, id)).map((t) => t.id)).toEqual([tag.id, customId]);
    const row = await listRow(page, id);
    const cell = row.getByTestId(`custom-shipment-list-tags-${id}`);
    // the-selling-list-keeps-twelve-columns: the row's Tag cell draws its first chip and a +N naming the rest — the
    // system's chip is that first one, the custom tag the +1.
    expect(await chipOrder(cell)).toEqual([`custom-shipment-list-tags-${id}-${tag.id}`]);
    const more = cell.getByTestId(`custom-shipment-list-tags-${id}-more`);
    await expect(more).toHaveText("+1");
    await expect(more).toHaveAttribute("title", custom);
    await expect(cell.getByTestId(`custom-shipment-list-tags-${id}-${tag.id}-lock`)).toBeVisible();

    // The owner: the system chip locked with no × (its custom one keeps its ×), the hint says why, no Kelola tag.
    const owner = await pageAs(page.context().browser()!, OWNER, PASSWORD, ground.seller);
    const ownerBox = await sellerParcel(owner, id);
    await expect(ownerBox.getByTestId(`custom-shipment-tag-${tag.id}-lock`)).toBeVisible();
    await expect(ownerBox.getByTestId(`custom-shipment-tag-${tag.id}-remove`)).toHaveCount(0);
    await expect(ownerBox.getByTestId(`custom-shipment-tag-${customId}-remove`)).toBeVisible();
    await expect(ownerBox.getByTestId("custom-shipment-tags-hint")).toContainText("A system tag (with a lock) is put on by an admin");
    await expect(owner.getByTestId("custom-shipment-tag-manage")).toHaveCount(0);
    await refused(owner, `${SVC}/CustomShipmentSystemTagRemove`, { teamId: ground.seller, customShipmentId: id, tagId: tag.id }, "permission_denied");
    await refused(owner, `${SVC}/CustomShipmentTagRemove`, { teamId: ground.seller, customShipmentId: id, tagId: tag.id }, "permission_denied");
    expect(ids(await tagsOn(owner, ground.seller, id))).toEqual([tag.id, customId].sort());
    await owner.close();
  });

  test("Kelola tag kirim paket (root): a rename to a taken name is refused; the delete's confirm counts the parcels and takes the chip off them", async ({
    page,
  }) => {
    const original = name("Diperiksa");
    const taken = name("Dipakai");
    const renamed = name("Cek Ulang Admin");
    const [a, b] = [ground.p.mga!, ground.p.mgb!];

    // Root makes a system tag and puts it on two parcels; a custom tag holds the other name.
    await as(page, ROOT_USERNAME, ROOT_PASSWORD, ground.seller);
    const made = await api(page, `${SVC}/CustomShipmentTagSystemCreate`, { name: original });
    expect(made.created).toBe(true);
    expect(made.tag.type).toBe(SYSTEM);
    const tagId = String(made.tag.id);
    for (const customShipmentId of [a, b]) await api(page, `${SVC}/CustomShipmentSystemTagAdd`, { teamId: ground.seller, customShipmentId, tagId });
    await api(page, `${SVC}/CustomShipmentTagCreate`, { teamId: ground.seller, name: taken });

    const box = await sellerParcel(page, a);
    await expect(box.getByTestId(`custom-shipment-tag-${tagId}`)).toHaveText(original);
    await page.getByTestId("custom-shipment-tag-manage").click();
    const dialog = page.getByTestId("custom-shipment-tag-manage-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId(`custom-shipment-tag-manage-usage-${tagId}`)).toHaveText("2 parcels");

    // Renamed to a name another parcel tag carries, in another case: refused, said in the row; the server agrees.
    await dialog.getByTestId(`custom-shipment-tag-manage-rename-${tagId}`).click();
    await dialog.getByTestId("custom-shipment-tag-manage-name-input").fill(taken.toUpperCase());
    await dialog.getByTestId("custom-shipment-tag-manage-save").click();
    await expect(dialog.getByTestId("custom-shipment-tag-manage-taken")).toHaveText("Another custom shipment tag already has this name.");
    await refused(page, `${SVC}/CustomShipmentTagRename`, { tagId, name: taken.toLowerCase() }, "already_exists");
    expect((await tagCalled(page, ground.seller, original)).id).toBe(tagId);

    // A free name: renamed — in the dialog and on the parcel's chip.
    await dialog.getByTestId("custom-shipment-tag-manage-name-input").fill(renamed);
    await dialog.getByTestId("custom-shipment-tag-manage-save").click();
    await expect(dialog.getByTestId("custom-shipment-tag-manage-name-input")).toHaveCount(0);
    await expect(dialog.getByTestId(`custom-shipment-tag-manage-row-${tagId}`)).toContainText(renamed);
    expect((await tagCalled(page, ground.seller, renamed)).id).toBe(tagId);
    await expect(box.getByTestId(`custom-shipment-tag-${tagId}`)).toHaveText(renamed);

    // The delete asks first, naming how many parcels it comes off — then it is off both, and off the list.
    await dialog.getByTestId(`custom-shipment-tag-manage-delete-${tagId}`).click();
    await expect(page.getByRole("alertdialog")).toContainText("2 parcels");
    await page.getByTestId("confirm-action").click();
    await expect(dialog.getByTestId(`custom-shipment-tag-manage-row-${tagId}`)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(box.getByTestId(`custom-shipment-tag-${tagId}`)).toHaveCount(0);
    expect(await tagsOn(page, ground.seller, a)).toEqual([]);
    expect(await tagsOn(page, ground.seller, b)).toEqual([]);
    expect(await tagsNamed(page, ground.seller, renamed)).toEqual([]);
  });

  test("a selling CS puts a custom tag on its parcel from the page, but may not make a system tag nor put one on — refused permission_denied", async ({
    page,
  }) => {
    const fresh = name("Catatan CS");
    const id = ground.p.cs!;

    await as(page, CS, PASSWORD, ground.seller);
    // The server: no system tag made, none put on — by either hand.
    await refused(page, `${SVC}/CustomShipmentTagSystemCreate`, { name: name("CS Sistem") }, "permission_denied");
    const on = { teamId: ground.seller, customShipmentId: id, tagId: ground.locked };
    await refused(page, `${SVC}/CustomShipmentSystemTagAdd`, on, "permission_denied");
    await refused(page, `${SVC}/CustomShipmentTagAdd`, on, "permission_denied");
    expect(await tagsNamed(page, ground.seller, `CS Sistem ${SUFFIX}`)).toEqual([]);
    expect(await tagsOn(page, ground.seller, id)).toEqual([]);

    // The screen: Buat tag only — no system create, no Kelola tag — and the custom tag goes on.
    const box = await sellerParcel(page, id);
    await expect(page.getByTestId("custom-shipment-tag-manage")).toHaveCount(0);
    await typeTag(page, fresh);
    await expect(page.getByTestId("custom-shipment-tag-add-create-custom")).toBeVisible();
    await expect(page.getByTestId("custom-shipment-tag-add-create-system")).toHaveCount(0);
    await page.getByTestId("custom-shipment-tag-add-create-custom").click();
    await expect(box.getByTestId("custom-shipment-tags")).toContainText(fresh);
    const tag = await tagCalled(page, ground.seller, fresh);
    expect(tag.type).toBe(CUSTOM);
    await expect(box.getByTestId(`custom-shipment-tag-${tag.id}-remove`)).toBeVisible();
    expect(ids(await tagsOn(page, ground.seller, id))).toEqual([tag.id]);
  });

  test("a monitor reads a parcel's tags on the parcel page and the list, with no add box, no × and no Kelola tag — every write refused", async ({ page }) => {
    const id = ground.p.mon!;

    await as(page, MONITOR, PASSWORD, ground.seller);
    expect(ids(await tagsOn(page, ground.seller, id))).toEqual([ground.read]);

    // The parcel page: the chip, read-only.
    const box = await sellerParcel(page, id);
    await expect(box.getByTestId(`custom-shipment-tag-${ground.read}`)).toHaveText(READ_NAME);
    await expect(box.getByTestId(`custom-shipment-tag-${ground.read}-remove`)).toHaveCount(0);
    await expect(page.getByTestId("custom-shipment-tag-add")).toHaveCount(0);
    await expect(page.getByTestId("custom-shipment-tag-add-input")).toHaveCount(0);
    await expect(page.getByTestId("custom-shipment-tag-manage")).toHaveCount(0);

    // The list: the chip on the row.
    const row = await listRow(page, id);
    await expect(row.getByTestId(`custom-shipment-list-tags-${id}-${ground.read}`)).toHaveText(READ_NAME);

    // The API refuses every write.
    await refused(page, `${SVC}/CustomShipmentTagAdd`, { teamId: ground.seller, customShipmentId: id, tagId: ground.spare }, "permission_denied");
    await refused(page, `${SVC}/CustomShipmentTagRemove`, { teamId: ground.seller, customShipmentId: id, tagId: ground.read }, "permission_denied");
    await refused(page, `${SVC}/CustomShipmentTagCreate`, { teamId: ground.seller, name: name("Monitor") }, "permission_denied");
    expect(ids(await tagsOn(page, ground.seller, id))).toEqual([ground.read]);
    expect(await tagsNamed(page, ground.seller, `KJ Monitor ${SUFFIX}`)).toEqual([]);
  });

  test("another team's parcel is NotFound to a tag put on or taken off — from the owner's other selling team, and from root's own team", async ({ page }) => {
    const parcel = ground.p.f3!;

    await as(page, OWNER, PASSWORD, ground.other);
    await refused(page, `${SVC}/CustomShipmentTagAdd`, { teamId: ground.other, customShipmentId: parcel, tagId: ground.spare }, "not_found");
    await refused(page, `${SVC}/CustomShipmentTagRemove`, { teamId: ground.other, customShipmentId: parcel, tagId: ground.spare }, "not_found");

    // The root team is neither side of the parcel.
    const root = await pageAs(page.context().browser()!, ROOT_USERNAME, ROOT_PASSWORD, "1");
    await refused(root, `${SVC}/CustomShipmentTagAdd`, { teamId: "1", customShipmentId: parcel, tagId: ground.spare }, "not_found");

    // Nothing went on it: its own team reads none.
    expect(await tagsOn(root, ground.seller, parcel)).toEqual([]);
    await root.close();
  });

  test("the receiving warehouse tags a supplier's inbound reshipping on its page; the seller reads the chip on its list's inbound row and its page, and the Tag filter finds it", async ({
    page,
  }) => {
    const id = ground.inbound;
    const fresh = name("Datang Ulang");

    // The warehouse it comes to, on the inbound parcel's page: Buat tag.
    await as(page, STAFF, PASSWORD, ground.warehouse);
    const box = await inboundPage(page, id, "warehouse");
    await expect(box.getByTestId("custom-shipment-tags")).toHaveCount(0);
    await typeTag(page, fresh);
    await expect(page.getByTestId("custom-shipment-tag-add-create-system")).toHaveCount(0);
    await page.getByTestId("custom-shipment-tag-add-create-custom").click();
    await expect(box.getByTestId("custom-shipment-tags")).toContainText(fresh);
    const tag = await tagCalled(page, ground.warehouse, fresh);
    expect(tag.type).toBe(CUSTOM);
    expect(ids(await tagsOn(page, ground.warehouse, id))).toEqual([tag.id]);

    // The seller: the chip on its list's inbound row, and the Tag filter by the address holds that row alone.
    const owner = await pageAs(page.context().browser()!, OWNER, PASSWORD, ground.seller);
    await owner.goto("/inventories/custom-shipments");
    const row = owner.getByTestId(`custom-shipment-row-in-${id}`);
    await expect(row).toBeVisible({ timeout: 15_000 });
    await expect(row.getByTestId(`custom-shipment-list-tags-${id}-${tag.id}`)).toHaveText(fresh);
    await owner.goto(`/inventories/custom-shipments?tag=${tag.id}`);
    await expect(owner.getByTestId(`custom-shipment-tag-filter-pick-${tag.id}`)).toBeVisible();
    await expect(rows(owner)).toHaveCount(1, { timeout: 15_000 });
    await expect(owner.getByTestId(`custom-shipment-row-in-${id}`)).toBeVisible();

    // …and on its own page of the parcel, where it may take it off.
    const ownerBox = await inboundPage(owner, id, "selling");
    await expect(ownerBox.getByTestId(`custom-shipment-tag-${tag.id}`)).toHaveText(fresh);
    await expect(ownerBox.getByTestId(`custom-shipment-tag-${tag.id}-remove`)).toBeVisible();
    await owner.close();
  });

  // ── TAGGED FROM THE LIST ROW (#202; its ⋯ since #207/#208) ────────────────────────────────────────────────────────────
  // custom-shipment-tags-are-edited-in-the-row-too (docs/business/custom_shipments/context_decision.md) on
  // a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click (docs/technical/frontend/context_decision.md,
  // ✅ Built #208): on both lists a row's ⋯ in its last cell (`custom-shipment-actions-<id>`) offers *Ubah Tag*
  // (`custom-shipment-action-edit-tags-<id>`), opening the parcel page's own tag box. Since #230 (the owner, 2026-12-02:
  // "edit tag use popup, not like tooltip" / "not like popover") that is a DIALOG on a desktop row — the size and place of
  // the same menu's Ubah Ongkir (centred across the screen, near its top, over a backdrop, never under the row's Tag
  // cell), titled *Tag · #<id>* (en *Tags · #<id>*), its content `custom-shipment-list-tag-popover-<id>` (the id kept),
  // its × `-close-<id>` and Selesai `-done-<id>`; Esc, ×, Selesai and a click on the backdrop close it and the focus goes
  // back to the row's ⋯. A write shows on the row at once, then the list re-reads — a Tag-filtered list drops a row that
  // lost the picked tag, its dialog with it. The ⋯, its items and the dialog never open the parcel; a right-click opens
  // nothing of ours; the row's own click still does. One role a list: the selling owner on the team's list, the
  // warehouse owner on its queue.
  test.describe("from the list row", () => {
    // The list itself, never a parcel's page.
    const LIST = /\/inventories\/custom-shipments\/?(\?[^/]*)?$/;

    // The items of an open row menu, in the order drawn — their test ids.
    const itemIds = (menu: Locator) =>
      menu.locator('[data-testid^="custom-shipment-action-"]').evaluateAll((els) => els.map((el) => el.getAttribute("data-testid")));

    // The row's ⋯ → Ubah Tag: its dialog, open, the list still on screen.
    async function openRowTags(page: Page, id: string) {
      await page.getByTestId(`custom-shipment-actions-${id}`).click();
      const item = page.getByTestId(`custom-shipment-action-edit-tags-${id}`);
      await expect(item).toBeVisible();
      await item.click();

      return isTagDialog(page, id);
    }

    // The row's tag editor IS a dialog (#230): the one named *Tag · #<id>* (en *Tags · #<id>*) carries the kept
    // `custom-shipment-list-tag-popover-<id>`, modal, over the page's backdrop; the list still on screen.
    async function isTagDialog(page: Page, id: string) {
      const popover = page.getByTestId(`custom-shipment-list-tag-popover-${id}`);
      await expect(popover).toBeVisible();
      await expect(page.getByRole("dialog", { name: new RegExp(`^Tags? · #${id}$`) })).toHaveAttribute(
        "data-testid",
        `custom-shipment-list-tag-popover-${id}`,
      );
      await expect(popover).toHaveAttribute("aria-modal", "true");
      await expect(backdrop(page)).toBeVisible();
      await expect(page).toHaveURL(LIST);

      return popover;
    }

    // The dialog's backdrop — the page dimmed behind it (Ark's part; it carries no test id of its own).
    const backdrop = (page: Page) => page.locator('[data-scope="dialog"][data-part="backdrop"]');

    // Closed: no dialog, no backdrop, the list still on screen, the focus back on the row's ⋯.
    async function closedToTheDots(page: Page, id: string) {
      await expect(page.getByTestId(`custom-shipment-list-tag-popover-${id}`)).toHaveCount(0);
      await expect(backdrop(page)).toHaveCount(0);
      await expect(page).toHaveURL(LIST);
      await expect(page.getByTestId(`custom-shipment-actions-${id}`)).toBeFocused();
    }

    // An open dialog's box once its opening animation has settled — two reads 100 ms apart agree.
    async function settledBox(el: Locator) {
      let last = "";
      let box = await el.boundingBox();
      await expect
        .poll(
          async () => {
            box = await el.boundingBox();
            const now = box ? [box.x, box.y, box.width, box.height].map(Math.round).join(",") : "";
            const still = now !== "" && now === last;
            last = now;

            return still;
          },
          { intervals: [100] },
        )
        .toBe(true);

      return box!;
    }

    test("the selling owner tags a parcel from its row's ⋯ → Ubah Tag: a dialog as the menu's other popups (centred, near the top, over a backdrop), the chip on the row and on the parcel page, ×, Esc, Selesai and the backdrop close it back to the ⋯, nothing of it opens the parcel, × on the chip takes it off the row", async ({
      page,
    }) => {
      const id = ground.p.row!;
      const tagName = name("Dari Baris");

      await as(page, OWNER, PASSWORD, ground.seller);
      const tagId = String((await api(page, `${SVC}/CustomShipmentTagCreate`, { teamId: ground.seller, name: tagName })).tag.id);
      const row = await listRow(page, id);
      const chip = row.getByTestId(`custom-shipment-list-tags-${id}-${tagId}`);
      await expect(chip).toHaveCount(0);

      // A right-click on the row opens nothing of ours (#208, owner "B").
      await row.getByTestId(`custom-shipment-recipient-${id}`).click({ button: "right" });
      await expect(page.getByTestId(`custom-shipment-row-menu-${id}`)).toHaveCount(0);
      await expect(page).toHaveURL(LIST);

      // The ⋯ (the Aksi column's, its old id back): Ubah Tag first, then Ubah Ongkir, then the team's Batalkan (Diminta).
      // ubah-ongkir-asks-who-pays: Ubah Ongkir is on every open parcel now, this Gudang-bayar one too (who pays is in it).
      await page.getByTestId(`custom-shipment-actions-${id}`).click();
      const menu = page.getByTestId(`custom-shipment-row-menu-${id}`);
      await expect(menu).toBeVisible();
      await expect(page).toHaveURL(LIST);
      expect(await itemIds(menu)).toEqual([
        `custom-shipment-action-edit-tags-${id}`,
        `custom-shipment-action-edit-cost-${id}`,
        `custom-shipment-action-cancel-${id}`,
      ]);

      // The look to match (#230: "as the menu's Ubah Ongkir opens its own"): its Batalkan — the same menu's confirm popup
      // (Ubah Ongkir's ConfirmDialog) — gives the box; dismissed, nothing written.
      await menu.getByTestId(`custom-shipment-action-cancel-${id}`).click();
      const confirm = page.getByRole("alertdialog");
      await expect(confirm).toBeVisible();
      const confirmBox = await settledBox(confirm);
      await page.getByTestId("confirm-dismiss").click();
      await expect(confirm).toHaveCount(0);
      await expect(backdrop(page)).toHaveCount(0);
      await expect(row.getByTestId("custom-shipment-status-requested")).toBeVisible();

      // Ubah Tag: a dialog (role dialog, modal, titled Tag · #<id>, over a backdrop) — centred across the screen AND up and
      // down since hfrada's a-dialog-opens-in-the-middle (#238b — the title's "near the top" predates it), of the confirm's
      // very width and middle: placed by the screen, never hung under the row's Tag cell (which keeps its anchor box).
      const popover = await openRowTags(page, id);
      const viewport = page.viewportSize()!;
      const at = await settledBox(popover);
      expect(Math.abs(at.x + at.width / 2 - viewport.width / 2), `dialog ${JSON.stringify(at)} centred across ${viewport.width}`).toBeLessThanOrEqual(2);
      expect(Math.abs(at.width - confirmBox.width), `dialog ${JSON.stringify(at)} vs confirm ${JSON.stringify(confirmBox)}`).toBeLessThanOrEqual(2);
      expect(Math.abs(at.y + at.height / 2 - (confirmBox.y + confirmBox.height / 2)), `dialog ${JSON.stringify(at)} vs confirm ${JSON.stringify(confirmBox)}`).toBeLessThanOrEqual(2);
      expect(Math.abs(at.y + at.height / 2 - viewport.height / 2), `dialog ${JSON.stringify(at)} in the middle of ${viewport.height}`).toBeLessThanOrEqual(4);
      await expect(row.getByTestId(`custom-shipment-list-tag-anchor-${id}`)).toBeAttached();
      await expect(popover.getByTestId(`custom-shipment-list-tag-close-${id}`)).toBeVisible();
      await expect(popover.getByTestId(`custom-shipment-list-tag-done-${id}`)).toHaveText(/^(Done|Selesai)$/);

      // Picked from the add box: on the parcel (CustomShipmentTagAdd), the chip in the dialog and on the row; a click in
      // the dialog stays on the list.
      const input = popover.getByTestId("custom-shipment-tag-add-input");
      await input.click();
      await input.fill(tagName);
      await page.getByTestId(`custom-shipment-tag-add-option-${tagId}`).click();
      await expect(popover.getByTestId(`custom-shipment-tag-${tagId}`)).toHaveText(tagName);
      await expect(chip).toHaveText(tagName);
      await popover.click({ position: { x: 10, y: 10 } });
      await expect(popover).toBeVisible();
      await expect(page).toHaveURL(LIST);
      await expect.poll(async () => ids(await tagsOn(page, ground.seller, id))).toEqual([tagId]);

      // × closes it, back to the ⋯; the list stays, the chip with it.
      await popover.getByTestId(`custom-shipment-list-tag-close-${id}`).click();
      await closedToTheDots(page, id);
      await expect(chip).toHaveText(tagName);

      // Esc closes it, back to the ⋯.
      await openRowTags(page, id);
      await page.keyboard.press("Escape");
      await closedToTheDots(page, id);

      // Selesai closes it, back to the ⋯.
      await (await openRowTags(page, id)).getByTestId(`custom-shipment-list-tag-done-${id}`).click();
      await closedToTheDots(page, id);

      // A click on the dimmed page (the screen's top-left corner, outside the dialog) closes it, back to the ⋯ — no
      // parcel opened, nothing written.
      const dimmed = await openRowTags(page, id);
      const corner = await settledBox(dimmed);
      expect(corner.x > 8 && corner.y > 8, `dialog ${JSON.stringify(corner)} clear of the corner`).toBe(true);
      await page.mouse.click(8, 8);
      await closedToTheDots(page, id);
      await expect(chip).toHaveText(tagName);
      expect(ids(await tagsOn(page, ground.seller, id))).toEqual([tagId]);

      // The row's own click still opens the parcel — its page carries the tag.
      await row.getByTestId(`custom-shipment-recipient-${id}`).click();
      await expect(page).toHaveURL(new RegExp(`/inventories/custom-shipments/${id}$`));
      const box = page.getByTestId("custom-shipment-detail-tags").getByTestId("custom-shipment-tags-box");
      await expect(box.getByTestId(`custom-shipment-tag-${tagId}`)).toHaveText(tagName);

      // Back on the list: × on the chip in the row's dialog takes it off — gone from the row.
      await listRow(page, id);
      await expect(chip).toHaveText(tagName);
      const again = await openRowTags(page, id);
      await again.getByTestId(`custom-shipment-tag-${tagId}-remove`).click();
      await expect(chip).toHaveCount(0);
      await expect(again.getByTestId(`custom-shipment-tag-${tagId}`)).toHaveCount(0);
      await expect(page).toHaveURL(LIST);
      await expect.poll(async () => ids(await tagsOn(page, ground.seller, id))).toEqual([]);
    });

    test("the warehouse owner tags a parcel from its queue row's ⋯ → Ubah Tag (Buat tag) in the dialog — no seller act in that ⋯ — Selesai closes it back to the ⋯, and its pick page shows the chip", async ({
      page,
    }) => {
      const id = ground.p.rowwh!;
      const tagName = name("Dari Antrean");

      await as(page, WOWNER, PASSWORD, ground.warehouse);
      const row = await listRow(page, id);
      await expect(page.getByTestId("custom-shipments-warehouse")).toBeVisible();
      await page.getByTestId(`custom-shipment-actions-${id}`).click();
      const menu = page.getByTestId(`custom-shipment-row-menu-${id}`);
      await expect(menu).toBeVisible();
      expect(await itemIds(menu)).toEqual([`custom-shipment-action-edit-tags-${id}`]);
      await menu.getByTestId(`custom-shipment-action-edit-tags-${id}`).click();
      const popover = await isTagDialog(page, id);

      // Buat tag in the dialog: made and put on; the chip on the queue's row.
      const input = popover.getByTestId("custom-shipment-tag-add-input");
      await input.click();
      await input.fill(tagName);
      await expect(page.getByTestId("custom-shipment-tag-add-create-system")).toHaveCount(0);
      await page.getByTestId("custom-shipment-tag-add-create-custom").click();
      await expect(popover.getByTestId("custom-shipment-tags")).toContainText(tagName);
      const tag = await tagCalled(page, ground.warehouse, tagName);
      expect(tag.type).toBe(CUSTOM);
      await expect(row.getByTestId(`custom-shipment-list-tags-${id}-${tag.id}`)).toHaveText(tagName);
      await expect(page).toHaveURL(LIST);
      await popover.getByTestId(`custom-shipment-list-tag-done-${id}`).click();
      await closedToTheDots(page, id);
      await expect(row.getByTestId(`custom-shipment-list-tags-${id}-${tag.id}`)).toHaveText(tagName);

      // The warehouse's page of the parcel carries it (its Tag section — the pick page's card before #489).
      const pick = await pickPage(page, id);
      await expect(pick.getByTestId(`custom-shipment-tag-${tag.id}`)).toHaveText(tagName);
      expect(ids(await tagsOn(page, ground.warehouse, id))).toEqual([tag.id]);
    });

    test("on a list filtered by a tag, taking that tag off a row from its ⋯ → Ubah Tag drops the row at the re-read, its dialog (and the backdrop) with it", async ({
      page,
    }) => {
      const id = ground.p.rowf!;
      const tagName = name("Saring Baris");

      await as(page, OWNER, PASSWORD, ground.seller);
      const tagId = String((await api(page, `${SVC}/CustomShipmentTagCreate`, { teamId: ground.seller, name: tagName })).tag.id);
      await api(page, `${SVC}/CustomShipmentTagAdd`, { teamId: ground.seller, customShipmentId: id, tagId });

      const row = await listRow(page, id, `?tag=${tagId}`);
      await expect(page.getByTestId(`custom-shipment-tag-filter-pick-${tagId}`)).toBeVisible();
      await expect(rows(page)).toHaveCount(1, { timeout: 15_000 });

      const popover = await openRowTags(page, id);
      await popover.getByTestId(`custom-shipment-tag-${tagId}-remove`).click();
      await expect(row).toHaveCount(0, { timeout: 15_000 });
      await expect(popover).toHaveCount(0);
      await expect(backdrop(page)).toHaveCount(0);
      await expect(page).toHaveURL(LIST);
      expect(tagParam(page)).toBe(tagId);
      expect(await tagsOn(page, ground.seller, id)).toEqual([]);
    });
  });
});
