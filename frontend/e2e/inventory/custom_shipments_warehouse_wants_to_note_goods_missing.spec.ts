import { expect, test } from "@playwright/test";
import type { Browser, Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";

// CUSTOM SHIPMENTS — *BARANG TIDAK KETEMU* (goods missing, backlog #88 P6) and the reship line's *not found* (P6b), end to
// end on the real server. A regression spec: no acceptance rows exist for custom shipments yet. The rules
// (docs/business/custom_shipments/context_decision.md):
//
//   missing-goods-leave-a-note-on-the-custom-shipment — the warehouse records goods missing (what, which rack) as a row
//     on the trail; the parcel stays Diminta; the owning team sees it on its list and detail and decides (cancel, or
//     wait); the warehouse never cancels;
//   the-goods-missing-prototype-is-accepted (*as drawn*) — the control on the warehouse's pick page only, only while
//     Diminta, for the roles that pick; the dialog one row per rack the sample's take used, prefilled, each its own
//     maximum, a reship's rows name no rack, an optional note ≤ 200; after recording nothing moves (no status, no stock
//     write, nothing posts) and the scan still works; the trail row its own kind, never a cost edit; the team's badge
//     and notice only while Diminta, Batalkan stays, a cancel removes the notice and the trail keeps the row;
//     *(the prototype's default)* the warehouse may record again while Diminta;
//   the-goods-missing-badge-is-on-both-lists — the team's list and the warehouse's queue;
//   missing-reship-units-are-not-offered-again — a cancelled reship's units a note named are not offered again; its other
//     units are free as before;
//   the-reship-line-counts-the-units-not-found — "{left} left · {broken} broken, {sent} on a parcel, {gone} not found"
//     (the *not found* part only when {gone} > 0; with none on a parcel "{left} left · {broken} broken, {gone} not found"
//     — the build's default, each part only when it holds a unit); #551's the-reship-supplier-is-picked-beside-its-restock
//     (docs/technical/frontend/custom_shipment_selling_decision.md, which records the conflict) draws it as badges — left,
//     broken, not found where there are some — and no longer says what is on another parcel: the counts stay, the words go;
//   a-custom-shipment-is-cancelled-only-while-requested — only the owning team, only while Diminta; a cancelled sample's
//     units go back on the racks they left;
//   the-custom-shipments-prototype-is-accepted — the warehouse sees no seller money on any screen nor in the data it
//     receives.
//
// #489 (hfrada's screens, docs/technical/frontend/custom_shipment_warehouse_decision.md): the "pick page" above is the
// warehouse's PARCEL page now (the-warehouses-parcel-page-is-in-sections) — the control is in its header, and the scan
// is the parcel's pick list's (`/inventories/custom-shipments/pick?ids=…`, several-parcels-are-picked-in-one-walk).
// goods-missing-is-a-dated-line-and-a-count-on-the-row: the warehouse's notice is its title and date, how many a badge
// under the product's quantity, the note and its writer in the trail, whose row no longer says what comes next; the
// dialog's alert tells the team's choice, its rows a rack pill each, no "on another rack" line, the button *Record*.
//
// THE GROUND, all this spec's own (root seeds it through the API): a selling team S (GMS…) whose SELLING_OWNER is Ani,
// and a warehouse W (GMW…) whose WAREHOUSE_STAFF is Wawan (a picking role). Product P (the samples): ONE batch of 5 on two
// racks — 2 on X, 3 on Y — so a sample of 4 has to draw from both racks whichever the system picks first. Product Q (the
// reships): a restock of 10 from S's supplier, accepted with 4 broken (6 on rack Z). S's account (unique number GM88-…).
//
// ⚠ NOT PINNED (no rule says): which roles beyond the picking roles may record (the hand-off: the shipping warehouse's
// owner / admin / staff — the build's default, as CustomShipmentPicked); which rack the take draws first (read off the pick
// page); the RPC's refusal codes (the hand-off's: permission_denied for a selling team, failed_precondition once not Diminta).

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-gm88-pass-1";
const ANI = `e2egmsel${SUFFIX}`;
const ANI_NAME = `Ani GM ${SUFFIX}`;
const WAWAN = `e2egmwh${SUFFIX}`;
const WAWAN_NAME = `Wawan GM ${SUFFIX}`;
const SVC = "inventory.v1.CustomShipmentService";
const REPORT = `/warehouse.${SVC}/CustomShipmentMissingReport`;

const ON_X = 2; // P's one batch: 2 units on rack X…
const ON_Y = 3; // …and 3 on rack Y
const SAMPLE = 4; // more than either rack holds — the take draws from both
const ORDERED = 10; // Q's restock
const BROKEN = 4;
const GOOD = ORDERED - BROKEN;
const SUPPLIER = { name: `E2E GM Pemasok ${SUFFIX}`, contact: "0812-8800-4321", address: "Jl. Pemasok Hilang No. 8, Bandung" };
const NOTE1 = "dicari di rak, tidak ada";
const NOTE2 = "dicek lagi, rak sebelah juga kosong";
const NOTE_RESHIP = "sudah dibuang minggu lalu";

const g = {
  seller: "",
  sellerName: `E2E GM Seller ${SUFFIX}`,
  wh: "",
  whName: `E2E GM Warehouse ${SUFFIX}`,
  rackX: "",
  rackY: "",
  rackZ: "",
  p: "",
  pCode: "",
  q: "",
  qCode: "",
  account: "",
  restock: "",
  restockItem: "",
  jne: "",
};

// An RPC as the signed-in person; a refusal fails here, by name and status.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function api(page: Page, method: string, body: unknown): Promise<any> {
  const res = await call(page, method, body);
  if (res.status !== 200) throw new Error(`${method}: ${res.status} ${JSON.stringify(res.body)}`);

  return res.body;
}

// An RPC that never throws — its status and JSON body (a Connect error's `code` included).
async function call(page: Page, method: string, body: unknown) {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ?? window.localStorage.getItem("warehouse_revamp.token");
      const res = await fetch(`${apiUrl}/warehouse.${m as string}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(b),
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return { status: res.status, body: (await res.json()) as any };
    },
    [method, body, API_URL] as const,
  );
}

// `user` signed in on `page`, working in `team` — the sign-in's own loads settled before the next goto.
async function as(page: Page, user: string, team: string) {
  await signIn(page, user, PASSWORD);
  await page.waitForLoadState("networkidle");
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), team);
}

async function pageAs(browser: Browser, user: string, team: string): Promise<Page> {
  const page = await browser.newPage();
  await as(page, user, team);

  return page;
}

// The seller money a warehouse reader must never receive, wherever it sits in a response — proto3 JSON leaves an unset
// field out, so a key present is a value sent. A *Gudang bayar* parcel's `shippingCost` is the warehouse's own money
// (the-warehouse-sees-the-ongkir-it-paid), so a sample is walked for the other two only.
const SELLER_MONEY = ["total", "shippingCost", "financeAccountId"];
function moneyKeys(value: unknown, keys = SELLER_MONEY, path = ""): string[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => moneyKeys(v, keys, `${path}[${i}]`));
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) => [...(keys.includes(k) ? [`${path}.${k}`] : []), ...moneyKeys(v, keys, `${path}.${k}`)]);
  }

  return [];
}
const SAMPLE_MONEY = ["total", "financeAccountId"];

// What a rack holds of P, read off its own page as the warehouse — an emptied shelf reads its empty state.
async function onRack(wh: Page, rackId: string): Promise<number> {
  await wh.goto(`/inventories/racks/${rackId}`);
  const cell = wh.getByTestId("rack-detail-stock").getByTestId(`rack-stock-onhand-${g.p}`);
  const empty = wh.getByTestId("rack-detail-empty");
  await expect(cell.or(empty)).toBeVisible();
  if (await empty.isVisible()) return 0;

  return Number((await cell.innerText()).replace(/[^0-9]/g, ""));
}

async function racks(wh: Page): Promise<Record<string, number>> {
  return { [g.rackX]: await onRack(wh, g.rackX), [g.rackY]: await onRack(wh, g.rackY) };
}

// The racks the parcel's page names for P — the system's choice, each with its code and count. #489: the warehouse's
// `/inventories/custom-shipments/:id` is the parcel's page (the-warehouses-parcel-page-is-in-sections), its Barang a pill
// per rack (`data-rack-code`, `data-quantity`) where the pick page it replaced wrote "code ×n".
async function pickedRacks(wh: Page, id: string): Promise<Record<string, { qty: number; code: string }>> {
  await wh.goto(`/inventories/custom-shipments/${id}`);
  await expect(wh.getByTestId("custom-shipment-warehouse-page")).toBeVisible();
  const prefix = `custom-shipment-rack-${g.p}-`;
  // The pill itself — its units circle is `<pill>-count`, which the prefix would match too.
  const rows = wh.locator(`[data-testid^="${prefix}"][data-rack-code]`);
  await expect(rows.first()).toBeVisible();

  const out: Record<string, { qty: number; code: string }> = {};
  for (const row of await rows.all()) {
    const rackId = (await row.getAttribute("data-testid"))!.slice(prefix.length);
    out[rackId] = { qty: Number(await row.getAttribute("data-quantity")), code: (await row.getAttribute("data-rack-code"))! };
  }

  return out;
}

// An AMOUNT of money on a warehouse screen — *Rp* and a figure. The parcel's page reads its freight *Rp -* while there is
// none to show (freight-is-the-amount-over-who-pays, #489): a dash, no amount — so "no seller money" is no *Rp <digit>*.
const AN_AMOUNT = /Rp\s*[−-]?\s*\d/;

// The goods-missing notice, #489 (goods-missing-is-a-dated-line-and-a-count-on-the-row): its title and the date it was
// recorded, one line — the lines are a badge on the product's row, the note and its writer in Riwayat. The team's page
// reads the same one line since the-goods-not-found-are-identity-cards-in-the-trail (🔄 the team's longer notice is gone).
const WAREHOUSE_NOTICE_TITLE = /^Goods not found, recorded on \d{1,2} [A-Za-z]+ \d{4} \d{2}:\d{2}$/;

// A goods-missing trail row's product (the-goods-not-found-are-identity-cards-in-the-trail): a card per product — its
// name, its code, how many were not found — and a rack pill for each rack they were looked for on (the pill's own count
// only when there are several), or a badge where a reship's broken units were never on a rack.
async function missingCard(row: Locator, rowTestId: string, product: { id: string; code: string; name: string }, units: number) {
  const card = row.getByTestId(`${rowTestId}-product-${product.id}`);
  await expect(card).toContainText(product.name);
  await expect(card.getByTestId(`${rowTestId}-code-${product.id}`)).toHaveText(product.code);
  await expect(card.getByTestId(`${rowTestId}-count-${product.id}`)).toHaveText(`${units} pcs`);

  return card;
}

// One rack line of a missing card: the rack's pill, read by its code alone (one rack a card: the card's count says how many).
async function missingOnRack(card: Locator, lineTestId: string, rackCode: string) {
  const pill = card.getByTestId(lineTestId);
  await expect(pill).toHaveAttribute("data-rack-code", rackCode);
  await expect(pill).toHaveText(rackCode);
}

// The warehouse list's own read, out of the three it makes (its status cards ask for one row each, #489's
// the-open-parcels-are-counted-and-marked): the answer carrying parcel `id`.
async function listedWith(page: Page, id: string) {
  const [listed] = await Promise.all([
    page.waitForResponse(async (r) => {
      if (!r.url().endsWith(`/warehouse.${SVC}/CustomShipmentList`) || r.status() !== 200) return false;
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return (((await r.json()).customShipments ?? []) as any[]).some((s) => String(s.id) === id);
      } catch {
        return false;
      }
    }),
    page.goto("/inventories/custom-shipments"),
  ]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (((await listed.json()).customShipments ?? []) as any[]).find((s) => String(s.id) === id);
}

// The parcel's pick list still takes a scan (several-parcels-are-picked-in-one-walk, #489 — the scan field the pick page
// had is the pick list's now, heard from the whole window): opened by the parcel page's *Ambil*, the parcel on it to pick,
// one unit of P counted by a scan of its code. Nothing is written until *Picked* is pressed — it is not.
async function scanStillWorks(wh: Page, id: string, need: number) {
  await wh.getByTestId("custom-shipment-pick-open").click();
  await expect(wh).toHaveURL(new RegExp(`/inventories/custom-shipments/pick\\?ids=${id}$`));
  await expect(wh.getByTestId("pick-order-page")).toBeVisible();
  await expect(wh.getByTestId(`pick-order-row-${id}`)).toBeVisible();
  await expect(wh.getByTestId(`pick-order-left-out-${id}`)).toHaveCount(0);
  await expect(wh.getByTestId("pick-scan-hint")).toBeVisible();
  const line = wh.getByTestId(`pick-scan-line-${g.p}`);
  // a-pick-card-shows-asked-and-scanned (hfrada 61b116a7): the count is two figures, Asked and Scanned — read from the
  // line's data-need / data-have (was its text `n / need`).
  await expect(line).toHaveAttribute("data-need", String(need));
  await expect(line).toHaveAttribute("data-have", "0");
  await expect(async () => {
    if ((await line.getAttribute("data-have")) === "1") return;
    await wh.keyboard.type(g.pCode);
    await wh.keyboard.press("Enter");
    await expect(line).toHaveAttribute("data-have", "1", { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
}

const reEscape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// A sample of `quantity` units of P, Gudang bayar, asked by Ani through the contract (the form is custom_shipments_selling_wants_to_send_a_sample.spec.ts's).
async function sampleByApi(ani: Page, key: string, quantity: number): Promise<string> {
  const res = await api(ani, `${SVC}/CustomShipmentCreate`, {
    teamId: g.seller,
    kind: "CUSTOM_SHIPMENT_KIND_SAMPLE",
    warehouseId: g.wh,
    lines: [{ productId: g.p, quantity: String(quantity) }],
    recipient: { name: `Budi GM ${SUFFIX}`, phone: "081234500088", address: "Jl. Melati 88, Bandung" },
    shipmentChannelId: g.jne,
    payer: "CUSTOM_SHIPMENT_PAYER_WAREHOUSE",
    idempotencyKey: `e2e-gm88-${key}-${SUFFIX}`,
  });

  return String(res.customShipment.id);
}

// A reship of `quantity` of Q's broken units, asked by Ani through the contract — no throw: its status and body.
async function reshipCall(ani: Page, key: string, quantity: number, payer: "team" | "warehouse") {
  return call(ani, `${SVC}/CustomShipmentCreate`, {
    teamId: g.seller,
    kind: "CUSTOM_SHIPMENT_KIND_RESTOCK_RESHIP",
    warehouseId: g.wh,
    restockId: g.restock,
    lines: [{ productId: g.q, restockItemId: g.restockItem, quantity: String(quantity) }],
    recipient: { name: SUPPLIER.name, phone: SUPPLIER.contact, address: SUPPLIER.address },
    shipmentChannelId: g.jne,
    ...(payer === "warehouse"
      ? { payer: "CUSTOM_SHIPMENT_PAYER_WAREHOUSE" }
      : { payer: "CUSTOM_SHIPMENT_PAYER_TEAM", financeAccountId: g.account, shippingCost: 10_000 }),
    idempotencyKey: `e2e-gm88-${key}-${SUFFIX}`,
  });
}

// The restock's broken line as the reship choices read it (as Ani) — undefined once the restock is no longer offered.
async function reshipLine(ani: Page): Promise<{ broken: number; alreadySent: number; notFound: number } | undefined> {
  const res = await api(ani, `${SVC}/CustomShipmentReshipOptions`, { teamId: g.seller, page: { page: 1, limit: 50 } });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const option = ((res.options ?? []) as any[]).find((o) => String(o.restockId) === g.restock);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const line = ((option?.lines ?? []) as any[]).find((l) => String(l.restockItemId) === g.restockItem);
  if (!line) return undefined;

  return { broken: Number(line.broken ?? 0), alreadySent: Number(line.alreadySent ?? 0), notFound: Number(line.notFound ?? 0) };
}

// The reship form as Ani: kind *Kirim balik ke supplier*, the restock list open — its option for Q's restock returned.
async function openReshipForm(page: Page): Promise<Locator> {
  await page.goto("/inventories/custom-shipments/new");
  await expect(page.getByTestId("custom-shipment-form")).toBeVisible();
  await page.getByTestId("custom-shipment-form-kind-reship").click();
  await expect(page.getByTestId("custom-shipment-form-reship")).toBeVisible();
  await expect(page.getByTestId("custom-shipment-form-restock-loading")).toHaveCount(0);
  await page.getByTestId("custom-shipment-form-restock").click();
  const option = page.getByTestId(`custom-shipment-form-restock-option-${g.restock}`);
  await expect(option).toBeVisible();

  return option;
}

// the-reship-supplier-is-picked-beside-its-restock: a restock's option reads its number and, as a badge beside it, how many
// broken units it still offers — *n broken*. The one element in the option whose whole text is that.
function brokenBadge(option: Locator): Locator {
  return option.getByText(/^\d+ broken$/);
}

// Q's broken line on the form, as badges in order: *n left* (sisa), *n broken* (rusak), *n not found* only where there are
// some — how many sit on another parcel is no longer said (the-reship-supplier-is-picked-beside-its-restock, which records
// the conflict with the-reship-line-counts-the-units-not-found: the line no longer adds up on screen, the count it allows
// is unchanged).
function leftBadges(page: Page): Locator {
  return page.getByTestId(`custom-shipment-form-broken-left-${g.q}`).locator(":scope > *");
}

// The parcel page's *Barang Tidak Ketemu*: opens the dialog, records `counts` (row id → units) with `note`, and returns the
// MissingReport answer (its request too) — the dialog closed, the page re-read.
async function record(wh: Page, counts: Record<string, number>, note: string) {
  await wh.getByTestId("custom-shipment-goods-missing-open").click();
  const dialog = wh.getByTestId("custom-shipment-goods-missing-dialog");
  await expect(dialog).toBeVisible();
  for (const [rowId, n] of Object.entries(counts)) await wh.getByTestId(`custom-shipment-goods-missing-qty-${rowId}`).fill(String(n));
  await wh.getByTestId("custom-shipment-goods-missing-note").fill(note);
  await expect(wh.getByTestId("custom-shipment-goods-missing-confirm")).toBeEnabled();

  const [res] = await Promise.all([
    wh.waitForResponse((r) => r.url().endsWith(REPORT)),
    wh.getByTestId("custom-shipment-goods-missing-confirm").click(),
  ]);
  expect(res.status(), await res.text()).toBe(200);
  await expect(dialog).toHaveCount(0);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { body: (await res.json()) as any, sent: res.request().postDataJSON() as any };
}

test.describe("custom shipments — goods missing (Barang Tidak Ketemu)", () => {
  test.describe.configure({ timeout: 150_000 });

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    const root = await browser.newPage();
    await signIn(root, ROOT_USERNAME, ROOT_PASSWORD);

    const team = async (name: string, teamCode: string, type: string) =>
      String((await api(root, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
    g.seller = await team(g.sellerName, `GMS${SUFFIX}`, "TEAM_TYPE_SELLING");
    g.wh = await team(g.whName, `GMW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");

    await api(root, "user.v1.UserService/CreateUser", { teamId: g.seller, username: ANI, password: PASSWORD, name: ANI_NAME, role: "ROLE_SELLING_OWNER" });
    await api(root, "user.v1.UserService/CreateUser", { teamId: g.wh, username: WAWAN, password: PASSWORD, name: WAWAN_NAME, role: "ROLE_WAREHOUSE_STAFF" });

    const rack = async (code: string) => String((await api(root, "inventory.v1.RackService/RackCreate", { teamId: g.wh, code, name: code })).rack.id);
    g.rackX = await rack(`gm-x-${SUFFIX}`);
    g.rackY = await rack(`gm-y-${SUFFIX}`);
    g.rackZ = await rack(`gm-z-${SUFFIX}`);

    const category = (await api(root, "category.v1.CategoryService/CategoryCreate", { name: `E2E GM Cat ${SUFFIX}` })).category.id;
    const product = async (part: string, name: string) =>
      (await api(root, "product.v1.ProductService/ProductCreate", { teamId: g.seller, productCodePart: part, name, categoryId: category })).product;
    const p = await product(`GMP${SUFFIX}`, `Gelas Hilang ${SUFFIX}`);
    g.p = String(p.id);
    g.pCode = String(p.productCode || `GMP${SUFFIX}`);
    const q = await product(`GMQ${SUFFIX}`, `Vas Hilang ${SUFFIX}`);
    g.q = String(q.id);
    g.qCode = String(q.productCode || `GMQ${SUFFIX}`);

    const supplier = String((await api(root, "supplier.v1.SupplierService/SupplierCreate", { teamId: g.seller, ...SUPPLIER })).supplier.id);

    g.account = String(
      (
        await api(root, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId: g.seller,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E GM Kas ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `GM88-ACC-${SUFFIX}`,
          openingBalance: 1_000_000,
          openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
        })
      ).account.id,
    );

    const channels = await api(root, "shipment.v1.ShipmentChannelService/ShipmentChannelList", {
      dataRequest: ["SHIPMENT_CHANNEL_LIST_DATA_TYPE_CHANNEL"],
      page: { page: 1, limit: 100 },
    });
    const map = (channels.items as { channel?: { mapData: Record<string, { code: string }> } }[]).find((i) => i.channel)?.channel?.mapData;
    g.jne = Object.entries(map ?? {}).find(([, c]) => c.code === "jne")?.[0] ?? "";
    expect(g.jne, "the seeded jne courier").toBeTruthy();

    // P: one batch of 5, counted onto two racks — 2 on X, 3 on Y.
    const pRestock = (
      await api(root, "inventory.v1.RestockRequestService/RestockRequestCreate", {
        teamId: g.seller,
        warehouseId: g.wh,
        financeAccountId: g.account,
        items: [{ productId: g.p, productCode: g.pCode, name: `Gelas Hilang ${SUFFIX}`, count: ON_X + ON_Y, total: (ON_X + ON_Y) * 10_000 }],
      })
    ).request;
    await api(root, "inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: g.wh,
      requestId: pRestock.id,
      lines: [
        {
          itemId: pRestock.items[0].id,
          receivedCount: ON_X + ON_Y,
          placements: [
            { placementId: g.rackX, quantity: ON_X },
            { placementId: g.rackY, quantity: ON_Y },
          ],
        },
      ],
    });

    // Q: 10 from the supplier, accepted with 4 broken — the reships draw on those.
    const qRestock = (
      await api(root, "inventory.v1.RestockRequestService/RestockRequestCreate", {
        teamId: g.seller,
        warehouseId: g.wh,
        financeAccountId: g.account,
        receipt: `E2E-GM88-${SUFFIX}`,
        items: [{ productId: g.q, productCode: g.qCode, name: `Vas Hilang ${SUFFIX}`, count: ORDERED, total: 0, supplierId: supplier }],
      })
    ).request;
    g.restock = String(qRestock.id);
    g.restockItem = String(qRestock.items[0].id);
    await api(root, "inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: g.wh,
      requestId: g.restock,
      lines: [{ itemId: g.restockItem, receivedCount: ORDERED, brokenCount: BROKEN, brokenNote: "pecah di jalan", placements: [{ placementId: g.rackZ, quantity: GOOD }] }],
    });
    const tags = ((await api(root, "inventory.v1.RestockRequestService/RestockRequestDetail", { teamId: g.seller, requestId: g.restock })).request.tags ?? []) as {
      appTask?: string;
    }[];
    expect(tags.map((t) => t.appTask), JSON.stringify(tags)).toContain("restock.problem.broken");

    await root.close();
  });

  test("missing-goods-leave-a-note-on-the-custom-shipment — the warehouse notes a sample's goods missing on its pick page; it stays Diminta, no stock moves, both lists carry the badge, the team reads the notice and cancels", async ({
    browser,
    page,
  }) => {
    // Wawan (WAREHOUSE_STAFF, a picking role) on `page`; Ani (the selling team's owner) on a page of her own.
    await as(page, WAWAN, g.wh);
    const ani = await pageAs(browser, ANI, g.seller);
    const before = await racks(page);
    expect(before).toEqual({ [g.rackX]: ON_X, [g.rackY]: ON_Y });

    const id = await sampleByApi(ani, "a", SAMPLE);
    const taken = await pickedRacks(page, id);
    const rackIds = Object.keys(taken);
    expect(rackIds.sort(), "the take drew from both racks").toEqual([g.rackX, g.rackY].sort());
    expect(Object.values(taken).reduce((a, b) => a + b.qty, 0)).toBe(SAMPLE);
    const [r1, r2] = [g.rackX, g.rackY] as [string, string];
    const afterCreate = await racks(page);

    // THE CONTROL AND ITS DIALOG — on the parcel's page now (the-warehouses-parcel-page-is-in-sections, #489): one row per
    // rack the take used, each its rack's pill with the units taken from it and its own most
    // (goods-missing-is-a-dated-line-and-a-count-on-the-row: the alert tells the team's choice, the line under it asks for
    // the numbers — no "on another rack" line — a row per rack, its pill and a quantity, the button *Record*).
    await page.goto(`/inventories/custom-shipments/${id}`);
    const parcel = page.getByTestId("custom-shipment-warehouse-page");
    await expect(parcel).toBeVisible();
    await expect(page.getByTestId(`custom-shipment-rack-${g.p}-${r1}`)).toBeVisible();
    await expect(page.getByTestId("custom-shipment-goods-missing-notice")).toHaveCount(0);
    await expect(page.getByTestId(`custom-shipment-missing-${g.p}`)).toHaveCount(0);
    await page.getByTestId("custom-shipment-goods-missing-open").click();
    const dialog = page.getByTestId("custom-shipment-goods-missing-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId("custom-shipment-goods-missing-warning")).toContainText(
      "Tell the team that the goods they asked for were not found; they will decide to cancel, or to wait",
    );
    await expect(dialog.getByTestId("custom-shipment-goods-missing-where")).toHaveText("Enter how many were not found.");
    await expect(dialog).not.toContainText("On another rack?");
    await expect(dialog.locator('[data-testid^="custom-shipment-goods-missing-row-"]')).toHaveCount(2);
    for (const rackId of rackIds) {
      const rowId = `${g.p}-${rackId}`;
      await expect(dialog.getByTestId(`custom-shipment-goods-missing-row-${rowId}`)).toBeVisible();
      const pill = dialog.getByTestId(`custom-shipment-goods-missing-rack-${rowId}`).locator("[data-rack-code]");
      await expect(pill).toHaveAttribute("data-rack-code", taken[rackId]!.code);
      await expect(pill).toHaveAttribute("data-quantity", String(taken[rackId]!.qty));
      await expect(pill).toHaveText(new RegExp(`^${reEscape(taken[rackId]!.code)}\\s*${taken[rackId]!.qty}$`));
      const qty = dialog.getByTestId(`custom-shipment-goods-missing-qty-${rowId}`);
      await expect(qty).toHaveValue("");
      await expect(qty).toHaveAttribute("aria-valuemax", String(taken[rackId]!.qty));
    }
    await expect(dialog.getByTestId("custom-shipment-goods-missing-total")).toHaveText("Type how many are missing");
    await expect(dialog.getByTestId("custom-shipment-goods-missing-confirm")).toHaveText("Record");
    await expect(dialog.getByTestId("custom-shipment-goods-missing-confirm")).toBeDisabled();
    // More than the rack's own most is not recorded…
    await dialog.getByTestId(`custom-shipment-goods-missing-qty-${g.p}-${r1}`).fill(String(taken[r1]!.qty + 1));
    await expect(dialog.getByTestId("custom-shipment-goods-missing-confirm")).toBeDisabled();
    // …one is; the note is optional and counted against its 200.
    await dialog.getByTestId(`custom-shipment-goods-missing-qty-${g.p}-${r1}`).fill("1");
    await expect(dialog.getByTestId("custom-shipment-goods-missing-total")).toHaveText("1 unit missing");
    await dialog.getByTestId("custom-shipment-goods-missing-note").fill(NOTE1);
    await expect(dialog.getByTestId("custom-shipment-goods-missing-note-count")).toHaveText(`${NOTE1.length}/200`);
    await expect(dialog).not.toContainText("Rp");
    await dialog.getByTestId("custom-shipment-goods-missing-dismiss").click();
    await expect(dialog).toHaveCount(0);

    // RECORDED — 1 missing on the first rack, with the note.
    const first = await record(page, { [`${g.p}-${r1}`]: 1 }, NOTE1);
    expect(first.sent.lines.map((l: { rackId: string; quantity: string }) => [String(l.rackId), String(l.quantity)])).toEqual([[r1, "1"]]);
    expect(first.sent.note).toBe(NOTE1);
    expect(first.body.customShipment.status).toBe("CUSTOM_SHIPMENT_STATUS_REQUESTED");
    const report1 = String(first.body.customShipment.goodsMissing.logId);
    expect(moneyKeys(first.body, SAMPLE_MONEY), JSON.stringify(first.body)).toEqual([]);

    // Still Diminta, Ambil and the control still there, the warehouse's own notice — #489: its title and the date alone,
    // how many a badge under the product's quantity — and its trail row of its own kind, carrying the lines, the note and
    // who wrote it (goods-missing-is-a-dated-line-and-a-count-on-the-row).
    await expect(page.getByTestId("custom-shipment-detail-status").getByTestId("custom-shipment-status-requested")).toBeVisible();
    await expect(page.getByTestId("custom-shipment-pick-open")).toBeVisible();
    await expect(page.getByTestId("custom-shipment-goods-missing-open")).toBeVisible();
    const whNotice = page.getByTestId("custom-shipment-goods-missing-notice");
    await expect(whNotice).toHaveAttribute("data-side", "warehouse");
    await expect(whNotice.getByTestId("custom-shipment-goods-missing-notice-title")).toHaveText(WAREHOUSE_NOTICE_TITLE);
    await expect(whNotice.locator('[data-testid^="custom-shipment-goods-missing-notice-line-"]')).toHaveCount(0);
    await expect(whNotice.getByTestId("custom-shipment-goods-missing-notice-note")).toHaveCount(0);
    await expect(whNotice.getByTestId("custom-shipment-goods-missing-notice-next")).toHaveCount(0);
    await expect(page.getByTestId(`custom-shipment-missing-${g.p}`)).toHaveText("1 not found");
    const trail = page.getByTestId("custom-shipment-timeline");
    const row1Id = `custom-shipment-timeline-missing-${report1}`;
    const row1 = page.getByTestId(row1Id);
    await expect(row1).toHaveAttribute("data-kind", "goods-missing");
    await expect(row1.getByTestId(`${row1Id}-by`)).toContainText(WAWAN_NAME);
    // the-goods-not-found-are-identity-cards-in-the-trail: what was not found is P's card — 1, on the first rack (the
    // ×1 · rack line it was).
    const p = { id: g.p, code: g.pCode, name: `Gelas Hilang ${SUFFIX}` };
    const card1 = await missingCard(row1, row1Id, p, 1);
    await missingOnRack(card1, `${row1Id}-line-${g.p}-${r1}`, taken[r1]!.code);
    await expect(row1.locator(`[data-testid^="${row1Id}-product-"]`)).toHaveCount(1);
    await expect(row1.getByTestId(`${row1Id}-note`)).toContainText(NOTE1);
    // No line telling the team what to do next — it went stale once the parcel moved on (#489, the history's row).
    await expect(row1.getByTestId(`custom-shipment-timeline-missing-${report1}-stays`)).toHaveCount(0);
    await expect(row1.getByTestId("custom-shipment-status-requested")).toBeVisible();
    await expect(trail.locator('[data-kind="edit"]')).toHaveCount(0);
    await expect(parcel).not.toContainText(AN_AMOUNT);

    // The scan still works — on the parcel's pick list.
    await scanStillWorks(page, id, SAMPLE);

    // No stock write: both racks hold what they held after the take.
    expect(await racks(page)).toEqual(afterCreate);

    // The warehouse queue carries the badge — and the row it was sent carries the open note, no seller money.
    const mine = await listedWith(page, id);
    await expect(page.getByTestId("custom-shipments-warehouse")).toBeVisible();
    const queueRow = page.getByTestId(`custom-shipment-row-${id}`);
    await expect(queueRow.getByTestId("custom-shipment-status-requested")).toBeVisible();
    await expect(queueRow.getByTestId(`custom-shipment-goods-missing-${id}`)).toBeVisible();
    expect(String(mine?.goodsMissing?.logId), "the queue's row carries the open note").toBe(report1);
    expect(moneyKeys(mine, SAMPLE_MONEY), JSON.stringify(mine)).toEqual([]);

    // THE TEAM: the badge beside the status on its list, the notice on the detail, the trail row, Batalkan still there.
    await ani.goto("/inventories/custom-shipments");
    const teamRow = ani.getByTestId(`custom-shipment-row-${id}`);
    await expect(teamRow.getByTestId("custom-shipment-status-requested")).toBeVisible();
    await expect(teamRow.getByTestId(`custom-shipment-goods-missing-${id}`)).toBeVisible();
    await expect(teamRow.getByTestId(`custom-shipment-goods-missing-${id}`)).toHaveAttribute("title", /^1 unit the warehouse cannot find/);
    await ani.goto(`/inventories/custom-shipments/${id}`);
    await expect(ani.getByTestId("custom-shipment-detail-page")).toBeVisible();
    const notice = ani.getByTestId("custom-shipment-goods-missing-notice");
    await expect(notice).toHaveAttribute("data-side", "selling");
    // the-goods-not-found-are-identity-cards-in-the-trail: the team's page says it in the warehouse's one dated line —
    // 🔄 the team's longer notice is gone (its title naming the warehouse, its lines, its note and its next step): what is
    // missing, from which rack, and the note are read in the trail row below.
    await expect(notice.getByTestId("custom-shipment-goods-missing-notice-title")).toHaveText(WAREHOUSE_NOTICE_TITLE);
    await expect(notice.locator('[data-testid^="custom-shipment-goods-missing-notice-line-"]')).toHaveCount(0);
    await expect(notice.getByTestId("custom-shipment-goods-missing-notice-note")).toHaveCount(0);
    await expect(notice.getByTestId("custom-shipment-goods-missing-notice-next")).toHaveCount(0);
    await expect(ani.getByTestId(`custom-shipment-missing-${g.p}`)).toHaveText("1 not found");
    await expect(ani.getByTestId("custom-shipment-detail-status").getByTestId("custom-shipment-status-requested")).toBeVisible();
    // The trail row the team reads is the warehouse's: P's card on the first rack, the note, and no line on what comes
    // next — the shared history row dropped it (#489, goods-missing-is-a-dated-line-and-a-count-on-the-row: it went stale
    // once the parcel moved on).
    const teamTrailRow1 = ani.getByTestId(row1Id);
    await expect(teamTrailRow1).toHaveAttribute("data-kind", "goods-missing");
    const teamCard1 = await missingCard(teamTrailRow1, row1Id, p, 1);
    await missingOnRack(teamCard1, `${row1Id}-line-${g.p}-${r1}`, taken[r1]!.code);
    await expect(teamTrailRow1.getByTestId(`custom-shipment-timeline-missing-${report1}-note`)).toContainText(NOTE1);
    await expect(teamTrailRow1.getByTestId(`custom-shipment-timeline-missing-${report1}-stays`)).toHaveCount(0);
    await expect(ani.getByTestId(`custom-shipment-action-cancel-${id}`)).toBeVisible();

    // RECORDED AGAIN while Diminta (the prototype's default) — the latest is the open one: the product's badge counts its
    // 1 (never the 2 of both notes), its trail row names the second rack and the second note.
    await page.goto(`/inventories/custom-shipments/${id}`);
    await expect(page.getByTestId(`custom-shipment-rack-${g.p}-${r2}`)).toBeVisible();
    const second = await record(page, { [`${g.p}-${r2}`]: 1 }, NOTE2);
    const report2 = String(second.body.customShipment.goodsMissing.logId);
    expect(report2).not.toBe(report1);
    await expect(trail.locator('[data-kind="goods-missing"]')).toHaveCount(2);
    await expect(whNotice.getByTestId("custom-shipment-goods-missing-notice-title")).toHaveText(WAREHOUSE_NOTICE_TITLE);
    await expect(page.getByTestId(`custom-shipment-missing-${g.p}`)).toHaveText("1 not found");
    const row2Id = `custom-shipment-timeline-missing-${report2}`;
    const row2 = page.getByTestId(row2Id);
    // the-goods-not-found-are-identity-cards-in-the-trail: its card names the second rack alone.
    const card2 = await missingCard(row2, row2Id, p, 1);
    await missingOnRack(card2, `${row2Id}-line-${g.p}-${r2}`, taken[r2]!.code);
    await expect(row2.getByTestId(`${row2Id}-line-${g.p}-${r1}`)).toHaveCount(0);
    await expect(row2.getByTestId(`${row2Id}-note`)).toContainText(NOTE2);
    expect(await racks(page)).toEqual(afterCreate);

    // The team reads the latest — 🔄 its notice no longer lists the lines and the note
    // (the-goods-not-found-are-identity-cards-in-the-trail): the one dated line, the product's 1 (never the 2 of both
    // notes), and the second note's card on the second rack in the trail.
    await ani.goto(`/inventories/custom-shipments/${id}`);
    await expect(notice.getByTestId("custom-shipment-goods-missing-notice-title")).toHaveText(WAREHOUSE_NOTICE_TITLE);
    await expect(ani.getByTestId(`custom-shipment-missing-${g.p}`)).toHaveText("1 not found");
    const teamRow2 = ani.getByTestId(row2Id);
    const teamCard2 = await missingCard(teamRow2, row2Id, p, 1);
    await missingOnRack(teamCard2, `${row2Id}-line-${g.p}-${r2}`, taken[r2]!.code);
    await expect(teamRow2.getByTestId(`${row2Id}-line-${g.p}-${r1}`)).toHaveCount(0);
    await expect(teamRow2.getByTestId(`${row2Id}-note`)).toContainText(NOTE2);

    // THE TEAM CANCELS (Batalkan): the notice and both badges go, the trail keeps both rows, the take is put back.
    await ani.getByTestId(`custom-shipment-action-cancel-${id}`).click();
    await ani.getByTestId("confirm-action").click();
    await expect(ani.getByTestId("custom-shipment-detail-status").getByTestId("custom-shipment-status-cancelled")).toBeVisible();
    await expect(notice).toHaveCount(0);
    await expect(ani.getByTestId(`custom-shipment-timeline-missing-${report1}`)).toBeVisible();
    await expect(ani.getByTestId(`custom-shipment-timeline-missing-${report2}`)).toBeVisible();
    await ani.goto("/inventories/custom-shipments");
    await expect(teamRow.getByTestId("custom-shipment-status-cancelled")).toBeVisible();
    await expect(teamRow.getByTestId(`custom-shipment-goods-missing-${id}`)).toHaveCount(0);

    await page.goto("/inventories/custom-shipments");
    await expect(queueRow.getByTestId("custom-shipment-status-cancelled")).toBeVisible();
    await expect(queueRow.getByTestId(`custom-shipment-goods-missing-${id}`)).toHaveCount(0);
    await page.goto(`/inventories/custom-shipments/${id}`);
    await expect(page.getByTestId("custom-shipment-detail-status").getByTestId("custom-shipment-status-cancelled")).toBeVisible();
    await expect(page.getByTestId("custom-shipment-goods-missing-notice")).toHaveCount(0);
    await expect(page.getByTestId(`custom-shipment-missing-${g.p}`)).toHaveCount(0);
    await expect(page.getByTestId("custom-shipment-goods-missing-open")).toHaveCount(0);
    await expect(trail.locator('[data-kind="goods-missing"]')).toHaveCount(2);
    expect(await racks(page)).toEqual(before);
    await ani.close();
  });

  test("the server refuses a goods-missing note by the selling team, over a rack's most, and once the parcel is picked, handed over or cancelled", async ({
    browser,
    page,
  }) => {
    await as(page, WAWAN, g.wh);
    const ani = await pageAs(browser, ANI, g.seller);
    const b = await sampleByApi(ani, "b", 1);
    const c = await sampleByApi(ani, "c", 1);
    const takeB = await pickedRacks(page, b);
    const takeC = await pickedRacks(page, c);
    const itemOf = async (id: string) => String((await api(ani, `${SVC}/CustomShipmentDetail`, { teamId: g.seller, id })).customShipment.items[0].id);
    const note = (id: string, item: string, rackId: string, quantity = 1) => ({ teamId: g.wh, id, lines: [{ itemId: item, rackId, quantity: String(quantity) }], note: "e2e" });
    const [itemB, itemC] = [await itemOf(b), await itemOf(c)];
    const [rackB, rackC] = [Object.keys(takeB)[0]!, Object.keys(takeC)[0]!];
    const notes = async (id: string) =>
      (((await api(page, `${SVC}/CustomShipmentDetail`, { teamId: g.wh, id })).customShipment.logs ?? []) as { kind?: string }[]).filter(
        (l) => l.kind === "CUSTOM_SHIPMENT_LOG_KIND_GOODS_MISSING",
      );

    // The selling team may not record one, even on its own Diminta parcel (the hand-off: the warehouse's picking roles).
    const bySeller = await call(ani, `${SVC}/CustomShipmentMissingReport`, { ...note(b, itemB, rackB), teamId: g.seller });
    expect(bySeller.status, JSON.stringify(bySeller.body)).not.toBe(200);
    expect(bySeller.body.code).toBe("permission_denied");

    // More than the take drew from that rack is refused (each row its own most).
    const over = await call(page, `${SVC}/CustomShipmentMissingReport`, note(b, itemB, rackB, 2));
    expect(over.body.code, JSON.stringify(over.body)).toBe("invalid_argument");
    expect(await notes(b)).toEqual([]);

    // Picked: refused, and the control is gone.
    await api(page, `${SVC}/CustomShipmentPicked`, { teamId: g.wh, id: b });
    const picked = await call(page, `${SVC}/CustomShipmentMissingReport`, note(b, itemB, rackB));
    expect(picked.body.code, JSON.stringify(picked.body)).toBe("failed_precondition");
    await page.goto(`/inventories/custom-shipments/${b}`);
    await expect(page.getByTestId("custom-shipment-detail-status").getByTestId("custom-shipment-status-picked")).toBeVisible();
    await expect(page.getByTestId("custom-shipment-goods-missing-open")).toHaveCount(0);

    // Handed over: refused.
    await api(page, `${SVC}/CustomShipmentHandover`, { teamId: g.wh, id: b, shippingCost: 5_000, resi: `GM88-R-${SUFFIX}` });
    const handed = await call(page, `${SVC}/CustomShipmentMissingReport`, note(b, itemB, rackB));
    expect(handed.body.code, JSON.stringify(handed.body)).toBe("failed_precondition");
    expect(await notes(b)).toEqual([]);

    // Cancelled by the team while Diminta: refused, and the control is gone.
    await api(ani, `${SVC}/CustomShipmentCancel`, { teamId: g.seller, id: c });
    const cancelled = await call(page, `${SVC}/CustomShipmentMissingReport`, note(c, itemC, rackC));
    expect(cancelled.body.code, JSON.stringify(cancelled.body)).toBe("failed_precondition");
    await page.goto(`/inventories/custom-shipments/${c}`);
    await expect(page.getByTestId("custom-shipment-detail-status").getByTestId("custom-shipment-status-cancelled")).toBeVisible();
    await expect(page.getByTestId("custom-shipment-goods-missing-open")).toHaveCount(0);
    expect(await notes(c)).toEqual([]);
    await ani.close();
  });

  test("missing-reship-units-are-not-offered-again — a reship's broken units noted not found stay off the form after its cancel (cap and server), the others are free, and the line reads the-reship-line-counts-the-units-not-found", async ({
    browser,
    page,
  }) => {
    await as(page, WAWAN, g.wh);
    const ani = await pageAs(browser, ANI, g.seller);

    // A reship of 3 of the 4 broken units, Kami bayar — the money the warehouse must never be sent.
    const made = await reshipCall(ani, "r1", 3, "team");
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    const id = String(made.body.customShipment.id);

    // THE DIALOG ON A RESHIP — on the parcel's page now (the-warehouses-parcel-page-is-in-sections, #489), whose Barang
    // says the units are the restock's broken ones, never on a rack: one row naming no rack, its most the line's 3. #489
    // (goods-missing-is-a-dated-line-and-a-count-on-the-row): the alert tells the team's choice and the line under it
    // asks for the numbers — the restock's number and "no rack stock moves" left the dialog for the page and the team's
    // notice (below).
    await page.goto(`/inventories/custom-shipments/${id}`);
    const parcel = page.getByTestId("custom-shipment-warehouse-page");
    await expect(parcel).toBeVisible();
    await expect(page.getByTestId("custom-shipment-lines-broken-hint")).toHaveText(`Broken units of restock #${g.restock} — never on a rack.`);
    await page.getByTestId("custom-shipment-goods-missing-open").click();
    const dialog = page.getByTestId("custom-shipment-goods-missing-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId("custom-shipment-goods-missing-warning")).toContainText(
      "Tell the team that the goods they asked for were not found; they will decide to cancel, or to wait",
    );
    await expect(dialog.getByTestId("custom-shipment-goods-missing-where")).toHaveText("Enter how many were not found.");
    await expect(dialog).toContainText("pecah di jalan");
    await expect(dialog.locator('[data-testid^="custom-shipment-goods-missing-row-"]')).toHaveCount(1);
    await expect(dialog.getByTestId(`custom-shipment-goods-missing-rack-${g.q}-0`)).toHaveText("×3 broken");
    await expect(dialog.getByTestId(`custom-shipment-goods-missing-qty-${g.q}-0`)).toHaveAttribute("aria-valuemax", "3");
    await expect(dialog).not.toContainText("Rp");
    await dialog.getByTestId("custom-shipment-goods-missing-dismiss").click();

    // 2 of the 3 not found — the warehouse's notice its title and date, the 2 a badge under the line's quantity.
    const noted = await record(page, { [`${g.q}-0`]: 2 }, NOTE_RESHIP);
    expect(noted.sent.lines.map((l: { rackId?: string; quantity: string }) => [String(l.rackId ?? "0"), String(l.quantity)])).toEqual([["0", "2"]]);
    expect(moneyKeys(noted.body), JSON.stringify(noted.body)).toEqual([]);
    const report = String(noted.body.customShipment.goodsMissing.logId);
    await expect(page.getByTestId("custom-shipment-detail-status").getByTestId("custom-shipment-status-requested")).toBeVisible();
    // the-goods-not-found-are-identity-cards-in-the-trail: Q's card — 2 not found, and where a rack would be the badge that
    // they were broken, never on a rack (the ×2 · broken line it was).
    const reportId = `custom-shipment-timeline-missing-${report}`;
    const qCard = await missingCard(page.getByTestId(reportId), reportId, { id: g.q, code: g.qCode, name: `Vas Hilang ${SUFFIX}` }, 2);
    await expect(qCard.getByTestId(`${reportId}-line-${g.q}-0`)).toHaveText("Broken, never on a rack");
    await expect(page.getByTestId(`${reportId}-note`)).toContainText(NOTE_RESHIP);
    await expect(page.getByTestId("custom-shipment-goods-missing-notice").getByTestId("custom-shipment-goods-missing-notice-title")).toHaveText(WAREHOUSE_NOTICE_TITLE);
    await expect(page.getByTestId(`custom-shipment-missing-${g.q}`)).toHaveText("2 not found");
    await expect(parcel).not.toContainText(AN_AMOUNT);

    // What the warehouse reads of it — Detail and its queue's row — carries the note and no seller money.
    const seen = await api(page, `${SVC}/CustomShipmentDetail`, { teamId: g.wh, id });
    expect(moneyKeys(seen), JSON.stringify(seen)).toEqual([]);
    expect(String(seen.customShipment.goodsMissing.logId)).toBe(report);
    const row = await listedWith(page, id);
    await expect(page.getByTestId(`custom-shipment-row-${id}`).getByTestId(`custom-shipment-goods-missing-${id}`)).toBeVisible();
    expect(String(row?.goodsMissing?.logId)).toBe(report);
    expect(moneyKeys(row), JSON.stringify(row)).toEqual([]);

    // While the reship is live its 3 are on a parcel and nothing is gone yet. The line's badges: what is left and what
    // broke — the 3 on a parcel are no longer said (the-reship-supplier-is-picked-beside-its-restock, a conflict it records
    // with the-reship-line-counts-the-units-not-found; the count it allows is unchanged).
    expect(await reshipLine(ani)).toEqual({ broken: BROKEN, alreadySent: 3, notFound: 0 });
    let option = await openReshipForm(ani);
    await option.click();
    const sentence = leftBadges(ani);
    await expect(sentence).toHaveText(["1 left", `${BROKEN} broken`]);

    // The team reads the reship's notice and cancels it. 🔄 the team's longer notice is gone
    // (the-goods-not-found-are-identity-cards-in-the-trail): the one dated line, and that no rack stock moves is the Barang
    // section's own word on a reship's units — never on a rack.
    await ani.goto(`/inventories/custom-shipments/${id}`);
    await expect(ani.getByTestId("custom-shipment-goods-missing-notice").getByTestId("custom-shipment-goods-missing-notice-title")).toHaveText(WAREHOUSE_NOTICE_TITLE);
    await expect(ani.getByTestId("custom-shipment-goods-missing-notice").getByTestId("custom-shipment-goods-missing-notice-next")).toHaveCount(0);
    await expect(ani.getByTestId("custom-shipment-lines-broken-hint")).toHaveText(`Broken units of restock #${g.restock} — never on a rack.`);
    await ani.getByTestId(`custom-shipment-action-cancel-${id}`).click();
    await ani.getByTestId("confirm-action").click();
    await expect(ani.getByTestId("custom-shipment-detail-status").getByTestId("custom-shipment-status-cancelled")).toBeVisible();
    await expect(ani.getByTestId("custom-shipment-goods-missing-notice")).toHaveCount(0);

    // THE NAMED 2 ARE GONE: 4 broken − 2 not found = 2 offered — the third unit of the cancelled reship is free again.
    expect(await reshipLine(ani)).toEqual({ broken: BROKEN, alreadySent: 0, notFound: 2 });
    option = await openReshipForm(ani);
    await expect(brokenBadge(option)).toHaveText("2 broken");
    await option.click();
    await expect(sentence).toHaveText(["2 left", `${BROKEN} broken`, "2 not found"]);
    const count = ani.getByTestId(`custom-shipment-form-broken-count-${g.q}`);
    await expect(count).toHaveValue("2");
    await expect(count).toHaveAttribute("aria-valuemax", "2");
    await ani.getByTestId("shipment-channel-select").getByRole("combobox").click();
    await ani.getByTestId("shipment-channel-option-jne").click();
    await count.fill("3");
    await expect(ani.getByTestId("custom-shipment-form-missing-overBroken")).toBeVisible();
    await expect(ani.getByTestId("custom-shipment-form-submit")).toBeDisabled();
    await count.fill("2");
    await expect(ani.getByTestId("custom-shipment-form-missing-overBroken")).toHaveCount(0);
    await expect(ani.getByTestId("custom-shipment-form-submit")).toBeEnabled();
    // …and the server refuses 3 on the contract too.
    const over3 = await reshipCall(ani, "over3", 3, "warehouse");
    expect(over3.status, JSON.stringify(over3.body)).not.toBe(200);
    expect(over3.body.code).toBe("failed_precondition");

    // With another live reship holding 1: 1 left · 4 broken · 2 not found (the 1 on a parcel not said); 2 more refused.
    const live = await reshipCall(ani, "r2", 1, "warehouse");
    expect(live.status, JSON.stringify(live.body)).toBe(200);
    option = await openReshipForm(ani);
    await expect(brokenBadge(option)).toHaveText("1 broken");
    await option.click();
    await expect(sentence).toHaveText(["1 left", `${BROKEN} broken`, "2 not found"]);
    await expect(count).toHaveAttribute("aria-valuemax", "1");
    const over2 = await reshipCall(ani, "over2", 2, "warehouse");
    expect(over2.body.code, JSON.stringify(over2.body)).toBe("failed_precondition");

    // The last free unit goes on a reship of its own — then the restock has nothing left to offer: the 2 stay gone.
    const last = await reshipCall(ani, "r3", 1, "warehouse");
    expect(last.status, JSON.stringify(last.body)).toBe(200);
    expect(await reshipLine(ani)).toBeUndefined();
    const none = await reshipCall(ani, "over1", 1, "warehouse");
    expect(none.body.code, JSON.stringify(none.body)).toBe("failed_precondition");
    await ani.close();
  });
});
