import { expect, test } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { api } from "../shared/restock_helpers";
import { openShops, pickTeam } from "../shared/pickers";
import {
  DESA,
  DESA_NAME,
  KODE_POS,
  STREET,
  addProducts,
  fillAddress,
  fillOrderForm,
  login,
  openOrderForm,
  orderGround,
  pickCourier,
  pickOrderDate,
  pickSeller,
  placeOrderViaForm,
  tickProduct,
  workIn,
  type OrderGround,
} from "../shared/order_ground";

// THE ORDER CREATE FORM (#90), driven from the ROOT team for a selling team of the spec's own
// (root-manages-every-teams-orders-from-the-root-team): the stock guard, a placed order whose money computes and whose
// detail opens, the postcode fast path, the duplicate-ref warning and the default warehouse. Split out of
// orders.spec.ts (#163); the ground (orderGround) is this spec's own — 50 units on one rack, a Rp 1.500 fee floor.
//
// ⚠ The stock guard runs FIRST in the file: it reads the 50 the ground put on the shelf before any order here draws
// from them, and it places nothing. The default-warehouse test runs LAST: it sets the seat's default, which pre-fills
// every form after it.

let g: OrderGround;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  g = await orderGround(page, "CR");
  await page.close();
});

// The create form's STOCK GUARD (#90). Placing an order draws its goods out of the chosen warehouse
// in the same transaction that writes it, so a line asking for more than the shelf holds does not
// become a backorder — it fails the whole order. This proves the form says so BEFORE the person has
// filled in a customer, an address and four more lines.
test("Create: the form shows what the warehouse holds and refuses to over-draw (#90)", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  await openOrderForm(page, g);

  // An order starts with NO lines — products arrive by picking, so there is no blank row to remove.
  await expect(page.getByTestId("order-create-no-products")).toBeVisible();

  // And picking is REFUSED until a warehouse is named: what a product costs and whether it can be
  // shipped are both facts about one building. The button says no and the line beside it says why.
  await expect(page.getByTestId("order-create-add-line")).toBeDisabled();
  await expect(page.getByTestId("order-create-need-warehouse")).toBeVisible();

  await pickTeam(page, page.getByTestId("order-warehouse"), g.whCode);

  await addProducts(page, [g.sku]);

  // 50 were received into this warehouse by the ground, and the badge on the line says so.
  await expect(page.getByTestId("order-line-0")).toContainText("50");

  // Ask for more than exists: the line goes red, the page says why at the top, and Create is refused
  // here rather than by the server after everything else has been typed.
  await page.getByTestId("order-line-qty-0").fill("51");
  await expect(page.getByTestId("order-create-short")).toBeVisible();
  // The stock COLUMN keeps reporting what is there; the badge under it says what that is short of.
  await expect(page.getByTestId("order-line-stock-0")).toHaveText("50");
  await expect(page.getByTestId("order-line-0")).toContainText("needs 51");
  await expect(page.getByTestId("order-create-save")).toBeDisabled();

  // Back inside what the shelf holds, and the warning clears.
  await page.getByTestId("order-line-qty-0").fill("30");
  await expect(page.getByTestId("order-create-short")).toBeHidden();

  // Unticking in the dialog removes the line — the ticks and the rows are two views of one list, so
  // there is no way for them to disagree.
  await page.getByTestId("order-create-add-line").click();
  await tickProduct(page, g.sku);
  await page.getByTestId("product-picker-confirm").click();
  await expect(page.getByTestId("order-create-no-products")).toBeVisible();

  // And back on, with a fresh quantity — a re-picked product is a new line, not the old one restored.
  await addProducts(page, [g.sku]);
  await expect(page.getByTestId("order-line-qty-0")).toHaveValue("1");

  // THE CATALOGUE IS THE CATALOGUE: the dialog browses every team's products (AllProductPicker), and
  // the chosen warehouse's figures ride along as columns — so the seeded product is there and its
  // READY column reads what that building can actually ship.
  await page.getByTestId("order-create-add-line").click();
  await expect(page.getByTestId("product-picker-list")).toContainText(g.sku);
  await expect(page.getByTestId("product-picker-list")).toContainText("50");
  // And the tick that produced the line on the page behind is still ticked — read off the ROW, since
  // the dialog no longer states a count.
  await expect(
    page
      .getByTestId("product-picker-list")
      .locator('[data-testid^="product-picker-option-"]')
      .filter({ hasText: g.sku })
      .locator('input[type="checkbox"]'),
  ).toBeChecked();

  // A term that matches nothing in the catalogue finds nothing here either — the search is resolved
  // against the catalogue and handed to the warehouse as a narrowing.
  await page.getByTestId("product-picker-search").fill("NOSUCHSKU-ZZZ");
  await expect(page.getByTestId("product-picker-empty")).toBeVisible();
  await page.getByTestId("product-picker-cancel").click();

  await page.getByTestId("order-line-qty-0").fill("7");
  await page.getByTestId("order-create-customer-name").fill("Layout shot");
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.screenshot({ path: "../.claude/skills/run-warehouse-revamp/shots/order-create-grid.png" });

  // Leaving a half-typed order asks first — a line and a customer on the phone is real work, and a
  // mis-aimed click used to throw it away silently.
  await page.getByTestId("order-create-back").click();
  await expect(page.getByText("Discard This Order?")).toBeVisible();

  // Cancelling the dialog STAYS on the form, with the work intact.
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("order-create-page")).toBeVisible();
  await expect(page.getByTestId("order-line-qty-0")).toHaveValue("7");

  // Confirming discards it and leaves.
  await page.getByTestId("order-create-back").click();
  await page.getByTestId("confirm-action").click();
  await expect(page.getByTestId("orders-table")).toBeVisible();
});

test("Create: place an order through the form; money computes; the detail opens", async ({ page }) => {
  // The marketplace's own id for the order — shaped like one a storefront actually issues, and made
  // unique per run so the search that finds it cannot match a leftover from an earlier one.
  const MARKETPLACE_REF = `250815MP${g.suffix}`;
  // The number printed on the slip — invented in a courier's shape, and unlike the ref, so a search or an assertion
  // for one can never match the other.
  const TRACKING_NUMBER = `JX9${g.suffix}Q4`;

  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  await page.goto("/orders");
  await page.getByTestId("open-create-order").click();

  // From the root team the form waits for its selling team (root-manages-every-teams-orders-from-the-root-team).
  await expect(page).toHaveURL(/\/orders\/new$/);
  await pickSeller(page, g);

  // Nothing chosen yet → Create is disabled (no shop, no valid line).
  await expect(page.getByTestId("order-create-save")).toBeDisabled();

  await page.getByTestId("order-create-customer-name").fill(g.customer);
  await page.getByTestId("order-create-customer-phone").fill("0812345678");

  // The address is the shared AddressPicker (#118), not free text: four cascading region levels.
  await fillAddress(page);
  // Picking the desa is what carries the kode pos — it arrives without being typed. The field is a
  // Combobox now (it is also the postcode SEARCH), so the value is on the input inside it.
  await expect(page.getByTestId("address-kodepos").locator("input")).toHaveValue(KODE_POS);

  // Shop is a Chakra Select whose options show the name + marketplace badge; open it and pick ours.
  await openShops(page);
  await page.getByRole("option").filter({ hasText: g.shopName }).click();

  // WHICH WAREHOUSE ships it (#72) comes before the products now, and that ordering is the design
  // rather than the test's convenience: from #69 this is the building the stock leaves, and what a
  // product costs and whether it can be shipped are both facts about THAT building. Picking is refused
  // until it is named — the guard test above covers the refusal itself.
  await pickTeam(page, page.getByTestId("order-warehouse"), g.whCode);

  // Lines come from the picker dialog (#165's pattern) — search the catalogue, tick, confirm.
  await addProducts(page, [g.sku]);
  await expect(page.getByTestId("order-line-0")).toContainText(g.sku);

  await page.getByTestId("order-line-qty-0").fill("3");

  // NO price is typed any more — a line is valued at the warehouse's HPP (owner): what its batches are worth. This
  // fixture's restock cost Rp 0, and on StockCost's contract a cost of 0 means UNKNOWN, never free — so the line says
  // "not recorded" rather than booking the goods as costing nothing.
  await expect(page.getByTestId("order-line-hpp-0")).toContainText("not recorded");
  await expect(page.getByTestId("order-line-total-0")).toHaveText("Rp 0");
  // There is no subtotal line any more — the rebuilt form states one TOTAL, asserted below.

  // What the storefront took is a NOTE: typed here, stored on the order, and added to NOTHING.
  await page.getByTestId("order-marketplace-total").fill("58000");

  // The MARKETPLACE'S own id for this order — typed beside the shop that took it, because that pair
  // is what lets anybody find this order again on the storefront.
  await page.getByTestId("order-external-ref-id").fill(MARKETPLACE_REF);
  await pickCourier(page);

  // THE TRACKING NUMBER printed on the slip — its own field now (`receipt_code`), kept beside the slip itself.
  await page.getByTestId("order-receipt-code").fill(TRACKING_NUMBER);

  // THE SHIPPING RECEIPT (owner): the courier's slip or the marketplace's PDF, attached to the order.
  // The bytes go to document_service the moment the file is picked — two phases, straight to storage
  // — and what the order stores is the document's id. Driving the hidden input directly is how a
  // FileUpload is exercised; the visible box only opens the OS dialog Playwright cannot enter.
  // an-upload-the-owner-names-is-a-drop-box: the form's resi is a drop field (`order-create-receipt`), its hidden input `-input`.
  await page
    .getByTestId("order-create-receipt-input")
    .setInputFiles({
      name: "resi-jne.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4 e2e receipt"),
    });

  // Attached, and named — the upload has finished by the time the file's name stands in the box (an-upload-the-owner-names-is-a-drop-box).
  await expect(page.getByTestId("order-create-receipt-name")).toContainText("resi-jne.pdf");

  // …and shipment's REAL ReceiptCheck read it, beside the upload (the-receipt-check-prototype-is-accepted). This file
  // is a PDF header and nothing else, so the answer is UNREADABLE — a notice, never a refusal — and the numbers typed
  // above are left exactly as they were.
  await expect(page.getByTestId("order-create-scan-notice")).toHaveAttribute("data-result", "unreadable");
  await expect(page.getByTestId("order-receipt-code")).toHaveValue(TRACKING_NUMBER);

  // The total is the goods PLUS the warehouse's fee — no shipping (owner), and the marketplace figure was never in
  // the sum. The warehouse PRICES the fee (WarehouseFeeCalculate): 2.5% of Rp 0 is below the floor, so it is the
  // floor set in the ground. The server prices it again at create and freezes that — the detail below reads it back.
  await expect(page.getByTestId("order-create-products-total")).toHaveText("Rp 0");
  await expect(page.getByTestId("order-create-warehouse-fee")).toHaveText("Rp 1.500");
  await expect(page.getByTestId("order-create-total")).toHaveText("Rp 1.500");

  // The buyer's marketplace username — optional (the-buyers-username-is-optional), typed with stray spaces that the
  // order must not keep.
  await page.getByTestId("order-create-buyer-username").fill("  budi.e2e  ");

  // THE MARKETPLACE'S ORDER DATE is required (platform-created-at-is-required-at-finalize): everything else is
  // filled, and Create still waits for it.
  await expect(page.getByTestId("order-create-save")).toBeDisabled();
  await pickOrderDate(page);

  await expect(page.getByTestId("order-create-save")).toBeEnabled();
  await page.getByTestId("order-create-save").click();

  // Success lands on the read-only detail for the new order — the SELLER's page of sections, since
  // root is not a warehouse (`the-two-ends-are-two-screens`).
  await expect(page.getByTestId("order-detail-page")).toBeVisible();
  await expect(page).toHaveURL(/\/orders\/\d+$/);
  await expect(page.getByTestId("order-detail-page")).toContainText(g.customer);
  // …with the buyer's username under the customer, trimmed.
  await expect(page.getByTestId("order-detail-buyer-username")).toHaveText("budi.e2e");
  await expect(page.getByTestId("section-items")).toContainText(g.sku);
  // The marketplace figure survived onto the order, as its own tile beside ours and not inside it.
  await expect(page.getByTestId("tile-mp")).toContainText("Rp 58.000");
  // THE FEE WAS FROZEN ON THE ORDER (the-flat-rate-is-dropped-last step 3) — the figure the warehouse priced at
  // create, read back from the order itself rather than from the form.
  await expect(page.getByTestId("money-fees")).toContainText("Rp 1.500");
  // …and so did the storefront's own id for it, verbatim — the whole point of the field is that the
  // number a buyer quotes is readable on the order they are asking about.
  await expect(page.getByTestId("order-reference-mp")).toContainText(MARKETPLACE_REF);
  // …and the tracking number, as typed.
  await expect(page.getByTestId("order-reference-receipt")).toContainText(TRACKING_NUMBER);

  // The receipt travelled with the order: the detail names the file and offers to open it. The
  // document itself is PRIVATE, so there is no URL on the page to assert — the button fetches a
  // short-lived signed one when it is pressed.
  await expect(page.getByTestId("order-detail-receipt")).toContainText("resi-jne.pdf");
  await expect(page.getByTestId("order-receipt-open")).toBeVisible();

  // The address was FROZEN onto the order: the street, the region path, and the kode pos all read
  // back off the snapshot.
  const address = page.getByTestId("order-detail-address");
  await expect(address).toContainText(STREET);
  await expect(address).toContainText(DESA_NAME);
  await expect(address).toContainText("Kabupaten Aceh Selatan");
  await expect(address).toContainText(KODE_POS);

  // THE ORDER OPENED ITS OWN SETTLEMENT ACCOUNT (settlement-opens-the-sale-from-the-order-event). Nobody
  // typed anything in the Settlement section — placing an order with a marketplace total publishes *Order
  // Placed*, and the emulator PUSHES it to settlement, which posts its `initial_total`. The section reading
  // the sale back is the whole seam, proven through the real broker, server and database.
  //
  // ⚠ IT IS ASYNCHRONOUS, so the page is reloaded until the push has landed — the account opens a moment
  // after the order does, which is the design, not a race to hide.
  //
  // Read INSIDE the seat, whose ledger it is: the settlement panel reads as the page's own team, and from the root team
  // settlement answers another team's account PermissionDenied (settlement_detail.go) — so the root team's order page
  // says no settlement was recorded.
  await workIn(page, g.sellerId);
  await expect(async () => {
    await page.reload();
    await expect(page.getByTestId("order-ledger-panel")).toBeVisible();
    await expect(page.getByTestId("settlement-summary")).toContainText("Rp 58.000", { timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByTestId("settlement-absent")).toHaveCount(0);
  await expect(page.getByTestId("ledger-table").locator('[data-testid^="entry-"]')).toHaveCount(1);

  // And it now shows in the list — by the marketplace's id for it, which is what a row leads with now
  // (the list has no customer column).
  await page.getByTestId("order-detail-back").click();
  await expect(page.getByTestId("orders-table")).toBeVisible();
  await expect(page.getByTestId("orders-table")).toContainText(MARKETPLACE_REF);

  // The search finds it by the tracking number on the slip (a-label-scan-reads-the-ref-or-the-receipt).
  await page.getByTestId("orders-search").fill(TRACKING_NUMBER);
  await expect(page.getByTestId("orders-table")).toContainText(TRACKING_NUMBER);
  await expect(page.getByTestId("orders-table").locator('[data-testid^="order-row-"]')).toHaveCount(1);
});

// The picker's FAST PATH, and it is the postcode (owner): five digits off the buyer's message, pick
// the address they name, and all four levels fill in at once. It replaced a search over region
// names — a name is spelled three ways and shared by hundreds of desa, a kode pos is neither.
test("Address: a postal code suggests the address and fills the whole cascade", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  await openOrderForm(page, g);

  // A PARTIAL code is enough — it matches from the start, so both fixture desa are offered.
  await page.getByTestId("address-kodepos").locator("input").fill("2377");
  await expect(page.getByTestId(`address-kodepos-option-${DESA}`)).toBeVisible();
  await expect(page.getByTestId("address-kodepos-option-11.01.01.2002")).toBeVisible();

  await page.getByTestId(`address-kodepos-option-${DESA}`).click();

  // ONE pick, four levels — none of them typed.
  await expect(page.getByTestId("address-provinsi").locator("input")).toHaveValue("Aceh");
  await expect(page.getByTestId("address-kabupaten").locator("input")).toHaveValue("Kabupaten Aceh Selatan");
  await expect(page.getByTestId("address-kecamatan").locator("input")).toHaveValue("Bakongan");
  await expect(page.getByTestId("address-desa").locator("input")).toHaveValue(DESA_NAME);

  // And the field completes itself: "2377" was typed, the chosen desa's full code is what stays.
  await expect(page.getByTestId("address-kodepos").locator("input")).toHaveValue(KODE_POS);
});

// THE DUPLICATE MARKETPLACE REF IS WARNED, NOT REFUSED (a-duplicate-ref-is-warned-not-refused,
// the-duplicate-warning-reads-drafts-too, the-duplicate-ref-warning-is-accepted). A first order on a fresh ref goes
// straight through; a second order typed on the same shop + ref is stopped by a warning naming the first (a link, its
// status, the WIB day it was typed in); Go Back keeps the form as typed; Create Anyway places the double. A draft
// pushed on another ref in the same shop is named the same way, as "Draft #id".
test("Duplicate ref: a second order on a used ref is warned about, and can still be created", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const ref = `250817DU${g.suffix}`;
  const customer = `E2E Duplicate ${g.suffix}`;

  // THE FIRST ORDER on the ref: nothing recorded yet, so no warning — Create goes straight to the detail.
  await fillOrderForm(page, g, `${customer} first`, ref);
  await page.getByTestId("order-create-save").click();
  await expect(page.getByTestId("order-detail-page")).toBeVisible();
  const firstId = /\/orders\/(\d+)$/.exec(page.url())![1]!;

  const shopId = await fillOrderForm(page, g, customer, ref);
  await page.getByTestId("order-create-save").click();

  const dialog = page.getByTestId("duplicate-ref-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("duplicate-ref-lead")).toContainText(ref);
  const link = dialog.getByTestId(`duplicate-ref-order-link-${firstId}`);
  await expect(link).toHaveText(`Order #${firstId}`);
  await expect(link).toHaveAttribute("href", `/orders/${firstId}`);
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(dialog.getByTestId(`duplicate-ref-order-${firstId}`)).toContainText("Pending");
  // Typed in today — the short WIB day, off the lookup itself (OrderRefItem.created_at_unix), no detail read.
  const today = new Date().toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
  await expect(dialog.getByTestId(`duplicate-ref-order-${firstId}`)).toContainText(`created ${today}`);

  // GO BACK keeps the form exactly as typed, and places nothing.
  await dialog.getByTestId("duplicate-ref-go-back").click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/orders/new\\?team=${g.sellerId}$`));
  await expect(page.getByTestId("order-create-customer-name")).toHaveValue(customer);
  await expect(page.getByTestId("order-external-ref-id")).toHaveValue(ref);
  await expect(page.getByTestId("order-line-0")).toContainText(g.sku);

  // CREATE ANYWAY places the double — the server refuses nothing for a repeated ref.
  await page.getByTestId("order-create-save").click();
  await expect(dialog).toBeVisible();
  await dialog.getByTestId("duplicate-ref-create-anyway").click();
  await expect(page.getByTestId("order-detail-page")).toBeVisible();
  await expect(page).toHaveURL(/\/orders\/\d+$/);
  expect(page.url()).not.toMatch(new RegExp(`/orders/${firstId}$`));
  await expect(page.getByTestId("order-reference-mp")).toContainText(ref);

  // A DRAFT ON THE SHOP + REF IS NAMED TOO — pushed the way the external app pushes one, into this shop (the seat's).
  const draftRef = `250816DR${g.suffix}`;
  const draftId = String(
    (
      await api(page, "selling.v1.OrderDraftService/OrderDraftPush", {
        teamId: g.sellerId,
        source: "e2e-scraper",
        externalId: draftRef,
        shopId,
        customerName: "Budi",
      })
    ).draft.id,
  );

  await fillOrderForm(page, g, customer, draftRef);
  await page.getByTestId("order-create-save").click();
  await expect(dialog).toBeVisible();
  const draftLink = dialog.getByTestId(`duplicate-ref-draft-link-${draftId}`);
  await expect(draftLink).toHaveText(`Draft #${draftId}`);
  // From the root team (this test's seat: New Order with `?team=` picked) the link carries the picked selling team,
  // so the new tab opens that team's form seeded from the draft (#186, root-manages-every-teams-orders-from-the-root-team).
  await expect(draftLink).toHaveAttribute("href", `/orders/new?draft=${draftId}&team=${g.sellerId}`);
  await expect(dialog.getByTestId(`duplicate-ref-draft-${draftId}`)).toContainText(`created ${today}`);
  await expect(dialog.locator('[data-testid^="duplicate-ref-order-"]')).toHaveCount(0);
  await dialog.getByTestId("duplicate-ref-go-back").click();
  await expect(dialog).toBeHidden();

  // The draft is left as it was found — deleted here so a drafts screen read later in the run starts as it did.
  await api(page, "selling.v1.OrderDraftService/OrderDraftDelete", { teamId: g.sellerId, draftIds: [draftId] });
});

// #145 — a selling team's DEFAULT SHIPPING WAREHOUSE pre-fills the order form.
//
// Every order must name a warehouse (#72) and a team almost always ships from the same building, so
// answering that question on every single order is asking something whose answer never changes.
//
// It stays a DEFAULT: the field is still required, still visible, still changeable — and the server
// still refuses an order that names none. This only saves the picking. LAST in the file: it pre-fills every form after it.
test("Settings: a default warehouse pre-fills the order form (#145)", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  // Root is a ROOT team, not a selling one, so the card is deliberately absent — a warehouse (or the
  // root team) does not ship from a warehouse.
  await page.goto("/settings");
  await expect(page.getByTestId("save-default-warehouse")).toBeHidden();

  // Configure it through the API for the team the order form actually runs as — the seat, picked from the root team.
  await api(page, "team.v1.TeamService/TeamInfoUpdate", { teamId: g.sellerId, defaultWarehouseId: g.warehouseId });

  // The form, once the seat is picked, opens with it already chosen — the picker shows the warehouse's name.
  await openOrderForm(page, g);
  await expect(page.getByTestId("order-warehouse").locator("input")).toHaveValue(g.whName);
});

// #153 — placing an order RECORDS ITS EXPECTED REVENUE, with nothing in between.
//
// This is the payoff test for the whole revenue chain: #74 froze the money onto the order, #75 built
// the record, #78 built the screen, and until #153 nothing connected them — the table stayed empty and
// the report had nothing to show. Placing an order here goes through the real publisher, the real
// event, and the real push handler.
// ⛔ SKIPPED — IT TESTS A SCREEN THAT WAS DELETED, NOT A BUG.
//
// `/revenue` went with `revenue_service` in `0d4cbc4`, and [router.tsx] says so out loud: *"/revenue
// and /profit are GONE with `revenue_service`, and there is deliberately no redirect"*. The route
// 404s, so every assertion below is about a page that cannot render.
//
// ⚠ SKIPPED RATHER THAN DELETED, because the capability is DEFERRED and not cancelled
// (the-daily-report-is-deferred): `revenue_service` held the SELLING team's income, which is exactly
// what §Responsbility 2 still promises them. This test is the specification of what has to work again
// when it returns — throwing it away would mean rewriting it from scratch.
//
// ⚠ It must be un-skipped in the same change that brings the report back. A permanently skipped test
// is one nobody ever reads again.
test.skip("Revenue: placing an order records its expected revenue (#153)", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const orderId = await placeOrderViaForm(page, g, `${g.customer} revenue`);

  await page.goto("/revenue");

  // A row for THIS order, put there by the event rather than by any call the screen made.
  await expect(page.getByTestId(`revenue-row-${orderId}`)).toBeVisible();

  // Its cost is unknown — the e2e's product was never restocked, so no cost was ever recorded for it
  // (#74). That must show as "Unknown" rather than as a confident Rp 0, and the margin beside it
  // carries the warning that says the number is not to be trusted.
  await expect(page.getByTestId(`revenue-cogs-unknown-${orderId}`)).toBeVisible();
  await expect(page.getByTestId(`revenue-margin-untrusted-${orderId}`)).toBeVisible();
});
