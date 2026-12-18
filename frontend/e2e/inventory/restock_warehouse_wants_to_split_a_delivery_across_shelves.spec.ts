import { expect, test } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { api } from "../shared/restock_helpers";
import { login, orderGround, switchToWarehouse, type OrderGround } from "../shared/order_ground";

// #157 — THE ACCEPT SCREEN, end to end: count a delivery, split it across two shelves, write off the
// breakage, and record the courier's charge. The accept flow had no e2e at all before this — the dialog it replaced was
// never covered — so this is the first test that walks a delivery through the door. Split out of orders.spec.ts (#163):
// the warehouse (root its Owner), the seat and its product are this spec's own ground (orderGround), and the delivery
// is raised for 10 in `beforeAll`.

let g: OrderGround;
let seeded: { requestId: string; productId: string; shelves: string[] };

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  g = await orderGround(page, "AC");

  // Two shelves to put them on. Saved lowercase (rack-codes-are-saved-lowercase).
  const shelves: string[] = [];
  for (const code of ["acc-01", "acc-02"]) {
    shelves.push(String((await api(page, "inventory.v1.RackService/RackCreate", { teamId: g.warehouseId, code })).rack.id));
  }

  // A supplier kept by a SELLING team of its own — only a selling team has suppliers
  // (only-a-selling-team-has-suppliers). The seat restocks from it
  // (a-team-restocks-from-another-teams-supplier), and the warehouse names it: neither keeps it, so naming
  // it on the accept screen is a genuine cross-team read and not an accident of two sides being one team.
  const vendorTeam = await api(page, "team.v1.TeamService/TeamCreate", {
    type: "TEAM_TYPE_SELLING",
    name: `E2E Vendor Team ${g.whCode}`,
    teamCode: `OACV${g.suffix}`,
    ownerUserId: ROOT_USER_ID,
  });
  const supplier = await api(page, "supplier.v1.SupplierService/SupplierCreate", {
    teamId: vendorTeam.team.id,
    name: "Sinar Jaya Textile",
  });

  // Every restock names the account that paid (a-restock-must-name-the-account-that-paid) — the product's own team's
  // (a-restock-carries-only-the-teams-own-products).
  const account = await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId: g.sellerId,
    type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
    provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
    name: "E2E accept",
    holderName: "E2E",
    accountNumber: `E2E-ORD-ACC-${g.suffix}`,
    openingBalance: 0,
    openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
  });

  // A restock for 10 on its way. The supplier is the LINE's (a-line-names-the-channel-it-was-bought-from).
  const created = await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: g.sellerId,
    warehouseId: g.warehouseId,
    financeAccountId: account.account.id,
    shipmentCost: 20000,
    items: [
      { productId: g.productId, productCode: g.code, name: "e2e accept", count: "10", total: 100000, supplierId: supplier.supplier.id },
    ],
  });

  seeded = { requestId: String(created.request.id), productId: g.productId, shelves };
  await page.close();
});

test("Accept: a delivery is counted, split across shelves, and its breakage written off (#157)", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const pid = seeded.productId;
  const [first, second] = seeded.shelves;

  await switchToWarehouse(page, g);
  await page.goto(`/inventories/restock/${seeded.requestId}/accept`);

  const line = page.getByTestId(`accept-line-${pid}`);
  await expect(line).toBeVisible();

  // No supplier at the door (the-line-reads-ordered-then-what-it-came-to): where it was bought is the selling team's
  // purchase, so the warehouse's Terima names none.
  await expect(page.getByTestId(`accept-supplier-${pid}`)).toHaveCount(0);

  // Nothing counted yet, so nothing can be accepted.
  await expect(page.getByTestId("accept-submit")).toBeDisabled();

  // The warehouse types what is IN THE BOX and how many of those are broken (any-warehouse-member-counts-what-arrived):
  // 10 arrived, 2 crushed — so 8 good and nothing missing.
  await page.getByTestId(`accept-received-${pid}`).fill("10");
  await page.getByTestId(`accept-broken-${pid}`).fill("2");
  // the-problem-notes-are-info-that-opens-a-dialog: the broken units' note is written in its block's dialog (portalled),
  // and Simpan writes it to the line.
  const brokenBlock = `accept-broken-block-${pid}`;
  await page.getByTestId(`${brokenBlock}-edit`).click();
  await expect(page.getByTestId(`${brokenBlock}-dialog`)).toBeVisible();
  await page.getByTestId(`accept-broken-note-${pid}`).fill("crushed in transit");
  await page.getByTestId(`${brokenBlock}-save`).click();
  await expect(page.getByTestId(`${brokenBlock}-dialog`)).toHaveCount(0);
  await expect(page.getByTestId(`${brokenBlock}-note`)).toHaveText("crushed in transit");
  await expect(page.getByTestId(`accept-good-${pid}`)).toContainText("8");

  // RackSelect is a Chakra Select, not a native one, so a place is CHOSEN — open the trigger, click the option — rather
  // than set with selectOption().
  const pickRack = async (index: number, rackId: string) => {
    const row = page.getByTestId(`accept-placement-${pid}-${index}`);
    await row.getByTestId("rack-select").click();
    // Inline, not portalled — every row holds its own list, so the option is found in ITS row.
    await row.getByTestId(`rack-select-option-${rackId}`).click();
  };

  // The 8 good units split over two shelves: 3 on the second, and the first follows what is left — 5.
  await pickRack(0, first!);
  await page.getByTestId(`accept-add-placement-${pid}`).click();
  await page.getByTestId(`accept-placement-qty-${pid}-1`).fill("3");
  await pickRack(1, second!);
  await expect(page.getByTestId(`accept-placement-qty-${pid}-0`)).toHaveValue("5");
  await expect(page.getByTestId(`accept-balanced-${pid}`)).toBeVisible();

  // The courier's charge changes what every unit cost, so what the 2 broken units were worth must move as it is typed
  // (the-couriers-ask-is-in-the-unit-price). The line shows no price per piece (the-accept-line-shows-no-price).
  const worth = page.getByTestId(`accept-broken-value-${pid}`);
  const before = await worth.innerText();
  // the-accept-cod-is-its-info-and-a-button: the charge is its info and one button — with none, Tambah opens a dialog
  // holding the form alone, and Simpan writes the charge to the page; the worth moves once it is there.
  const chargeDialog = page.getByTestId("accept-courier-dialog");
  await page.getByTestId("accept-courier-add").click();
  await expect(chargeDialog).toBeVisible();
  await page.getByTestId("accept-courier-charge").fill("8000");

  // What it was for is OPTIONAL (the-couriers-charge-note-is-optional): with the charge typed and no note there is no
  // error, the dialog saves it, and Accept is enabled. A note given is still kept as typed, so the test goes on with one
  // — Ubah reopens the dialog with the charge in it.
  await expect(page.getByTestId("accept-courier-note-optional")).toBeVisible();
  await expect(page.getByTestId("accept-courier-note-error")).toHaveCount(0);
  await expect(page.getByTestId("accept-courier-save")).toBeEnabled();
  await page.getByTestId("accept-courier-save").click();
  await expect(chargeDialog).toHaveCount(0);
  await expect(worth).not.toHaveText(before);
  await expect(page.getByTestId("accept-submit")).toBeEnabled();
  await page.getByTestId("accept-courier-edit").click();
  await expect(chargeDialog).toBeVisible();
  await page.getByTestId("accept-courier-note").fill("courier asked at the door");
  await page.getByTestId("accept-courier-save").click();
  await expect(chargeDialog).toHaveCount(0);
  await expect(page.getByTestId("accept-courier-paid-note")).toHaveText("courier asked at the door");

  await expect(page.getByTestId("accept-submit")).toBeEnabled();
  await page.getByTestId("accept-submit").click();
  await page.getByTestId("confirm-action").click();

  // It lands on the restock, accepted, showing BOTH shelves with their quantities — read back from the accept's own
  // rack rows (putting-away-at-accept-is-not-a-move).
  await expect(page.getByTestId("restock-detail-page")).toBeVisible();
  // the-warehouse-detail-reads-a-problem-in-badges-and-a-place-as-a-pill: each rack is a pill — its code, then its units
  // in a circle — no longer the text *acc-01 (5)*.
  const places = page.getByTestId(`restock-detail-placement-${pid}-place`);
  await expect(places).toHaveCount(2);
  for (const [code, units] of [["acc-01", "5"], ["acc-02", "3"]] as const) {
    const pill = places.filter({ has: page.getByTestId(`restock-detail-placement-${pid}-code`).filter({ hasText: new RegExp(`^${code}$`) }) });
    await expect(pill).toHaveCount(1);
    await expect(pill.getByTestId(`restock-detail-placement-${pid}-count`)).toHaveText(units);
  }

  // #207 — once accepted, the warehouse prints the shelf labels for exactly what entered stock.
  // The OLD address — it lands on the labels' one address with this restock on it (the-labels-have-one-address).
  await page.goto(`/inventories/restock/${seeded.requestId}/labels`);
  await expect(page).toHaveURL(new RegExp(`/inventories/restock/labels\\?ids=${seeded.requestId}$`));
  await expect(page.getByTestId("labels-sheet")).toBeVisible();

  // Yang Dicetak lists each label once — the two shelves — with its count (the-print-list-is-each-label-and-its-count).
  // Piece mode by default: 8 good units (5 + 3) → 8 labels to print. The 2 broken got none, and the screen says so.
  const printed = page.getByTestId("labels-print-root").locator(".print-label");
  await expect(page.getByTestId("labels-sheet").locator(".label-sticker")).toHaveCount(2);
  await expect(printed).toHaveCount(8);
  await expect(page.getByTestId("labels-excluded")).toContainText("2");

  // One-per-shelf starts each count at 1 — the two shelves, two labels.
  await page.getByTestId("labels-mode").getByText("Shelf").click();
  await expect(printed).toHaveCount(2);

  // THERE IS NO STRUK (there-is-no-struk) — the receipt's old address lands on the restock itself.
  await page.goto(`/inventories/restock/${seeded.requestId}/receipt`);
  await expect(page).toHaveURL(new RegExp(`/inventories/restock/${seeded.requestId}$`));
  await expect(page.getByTestId("restock-detail-page")).toBeVisible();
});
