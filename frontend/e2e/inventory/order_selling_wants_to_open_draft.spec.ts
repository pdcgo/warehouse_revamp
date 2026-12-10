import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api } from "../shared/restock_helpers";

// ── selling:owner wants to finish a draft — the checks behind docs/acceptances/inventory/order.md (## draft) ─────────
//
// ONE test, as ONE role (e2e-tests-one-role): doc 33 (e2e) — (1 draft from app · Product 1) / open draft order, as
// selling:owner. WHEN: the owner opens the draft from its drafts list (/outbound/order-drafts → the row). THEN `draft opens in
// order form with its data`: the order form (/orders/new?draft=<id>, the-draft-opens-in-the-order-form) opens SEEDED
// from everything the app pushed:
//
//   the reference      the draft's badge, and the marketplace's Order ID box
//   shop · warehouse   the shop and the warehouse the app read
//   money · dates      the sell price (the draft's platform total), the order date, the shipment deadline
//   buyer              the customer's name and phone, the buyer's marketplace username
//   address            the marketplace's text beside the picker, the picker pre-filled (its names match one place),
//                      the street line
//   courier            the channel the app mapped the platform's courier to
//   resi · label file  the tracking number the app read (#300) and the label file it uploaded (#336,
//                      the-panel-uploads-the-label-file) — the Resi field and the File resi, both seeded
//   Product 1          the scraped line as text above the products — quantity × title · price — and which app sent it
//
// Removed: the selling:admin / selling:cs runs (who else may act is proven by the Go acceptance tests).
// Seed words → this file's data: Selling 1 = "E2E Odr Seller" · Product 1 = the draft's one scraped line, "Kaos Odr own
// Hitam L" (2 × Rp 50.000, as the app pushed it).
//
// ⚠ The scraped line is NOT a product line of the order: a draft stores no mapping (a-draft-stores-no-mapping) — the
// person picks our product while reading it. So the product's data is checked where the form shows it, the hint list.
//
// ⚠ There is no "New Draft" button — every draft comes in from a third-party app (drafts-exist-only-for-the-third-party-app),
// which pushes it with a person's own login, and a draft is its AUTHOR's (OrderDraftList / OrderDraftDetail narrow to the
// author). So the owner pushes its own draft with its OWN token, as the app does.
//
// The ground: one selling team (root its owner) with the owner; one warehouse; a shop the owner may write to. The
// owner's draft names that shop, the warehouse, and a buyer of its own.
test.describe("selling:owner wants to finish a draft", () => {
  test.describe.configure({ timeout: 120_000 });

  const PASSWORD = "e2e-acceptance-pass-1";
  const OWNER = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "own" } as const;
  const COND = "1 draft from app · Product 1";
  const SOURCE = "e2e-scraper";
  const SELLER = `E2E Odr Seller ${SUFFIX}`;
  const WH_NAME = `E2E Odr Warehouse ${SUFFIX}`;
  const COURIER = "jne";
  // What the buyer paid, and the one scraped line: 2 × Rp 50.000.
  const PLATFORM_TOTAL = 100_000;
  const QTY = 2;
  const UNIT_PRICE = 50_000;

  const USERNAME = `e2eodr${OWNER.key}${SUFFIX}`;
  const REF = `E2E-ODR-${OWNER.key}-${SUFFIX}`;
  const SHOP_NAME = `E2E Odr Shop ${OWNER.key} ${SUFFIX}`;
  const BUYER = `E2E Odr Buyer ${OWNER.key}`;
  const PHONE = `0812${SUFFIX}0`;
  const BUYER_USERNAME = `odr.${OWNER.key}.${SUFFIX}`;
  // Product 1 — the one scraped line's title.
  const TITLE = `Kaos Odr ${OWNER.key} Hitam L`;
  const STREET = `Jl. Odr ${OWNER.key} No. 1`;
  // The tracking number the app read, and the label file it uploaded (#300, #336).
  const RESI = `SPXIDODR${SUFFIX}`;
  const LABEL_FILE = `resi-odr-${OWNER.key}-${SUFFIX}.pdf`;

  // The platform's two dates, on whole minutes (the form keeps a time to the minute): bought an hour ago, to ship within
  // two days — the order date is never in the future and the deadline never in the past.
  const minute = (ms: number) => Math.floor(ms / 60_000) * 60;
  const ORDERED_AT = minute(Date.now() - 60 * 60_000);
  const DEADLINE_AT = minute(Date.now() + 2 * 24 * 60 * 60_000);

  const ground = {
    team: "",
    warehouse: "",
    courier: { id: "", name: "" },
    shop: "",
    draft: "",
  };

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    const root = await browser.newPage();
    await login(root, ROOT_USERNAME, ROOT_PASSWORD);

    const team = async (name: string, teamCode: string, type: string) =>
      String((await api(root, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
    ground.team = await team(SELLER, `ODS${SUFFIX}`, "TEAM_TYPE_SELLING");
    ground.warehouse = await team(WH_NAME, `ODH${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
    // A seller set up to create from it: the warehouse charges its fee, and the seller returns to it.
    await api(root, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 10, minFee: 0 });
    await api(root, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
      teamId: ground.team,
      warehouseId: ground.warehouse,
    });

    // The courier the app maps the platform's text to — a seeded channel, by code.
    const channels = (await api(root, "shipment.v1.ShipmentChannelService/ShipmentChannelList", {
      dataRequest: ["SHIPMENT_CHANNEL_LIST_DATA_TYPE_CHANNEL"],
      page: { page: 1, limit: 100 },
    })) as { items: { channel?: { mapData: Record<string, { code: string; name: string }> } }[] };
    const map = channels.items.find((item) => item.channel)?.channel?.mapData ?? {};
    const found = Object.entries(map).find(([, channel]) => channel.code === COURIER);
    if (!found) throw new Error(`the seeded courier ${COURIER} is not in the catalogue`);
    ground.courier = { id: found[0], name: found[1].name };

    // The owner, and a shop it may write to.
    const created = await api(root, "user.v1.UserService/CreateUser", {
      teamId: ground.team,
      username: USERNAME,
      password: PASSWORD,
      name: `Odr ${OWNER.given} ${SUFFIX}`,
      role: OWNER.role,
    });
    ground.shop = String(
      (
        await api(root, "selling.v1.ShopService/ShopCreate", {
          teamId: ground.team,
          name: SHOP_NAME,
          shopCode: `OD1${SUFFIX}`,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );
    await api(root, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.team, shopId: ground.shop, userId: created.user.id });
    await root.close();

    // GIVEN — the owner's one draft, pushed with its own login the way the app does: every field the app can send, and
    // one scraped line (Product 1). The address names the e2e region fixture's one place, in the marketplace's spelling.
    const page = await browser.newPage();
    await login(page, USERNAME, PASSWORD);
    // The label file, uploaded the way the app's side panel does (the-panel-uploads-the-label-file): DocumentService's
    // two-phase upload with the owner's own login. The bytes are a PDF header — nothing here reads them.
    const content = Buffer.from(`%PDF-1.4 e2e draft label ${LABEL_FILE}`);
    const up = await api(page, "document.v1.DocumentService/RequestUpload", {
      teamId: ground.team,
      resourceType: "DOCUMENT_RESOURCE_TYPE_ORDER_RECEIPT",
      contentType: "application/pdf",
      sizeBytes: content.length,
      filename: LABEL_FILE,
    });
    const put = await page.request.fetch(up.uploadUrl, { method: up.method, headers: up.headers, data: content });
    expect(put.status(), `PUT ${LABEL_FILE}`).toBe(200);
    const label = await api(page, "document.v1.DocumentService/ConfirmUpload", { uploadToken: up.uploadToken });
    const pushed = await api(page, "selling.v1.OrderDraftService/OrderDraftPush", {
      teamId: ground.team,
      source: SOURCE,
      externalId: REF,
      shopId: ground.shop,
      warehouseId: ground.warehouse,
      customerName: BUYER,
      customerPhone: PHONE,
      address: {
        provinsiName: "ACEH",
        kabupatenName: "Kab. Aceh Selatan",
        kecamatanName: "Bakongan",
        desaName: "Keude Bakongan",
        kodePos: "23773",
        addressLine: STREET,
      },
      platformCreatedAtUnix: String(ORDERED_AT),
      platformShipmentDeadlineUnix: String(DEADLINE_AT),
      buyerUsername: BUYER_USERNAME,
      platformTotal: PLATFORM_TOTAL,
      shipmentChannelId: ground.courier.id,
      receiptCode: RESI,
      receipt: { documentId: String(label.document.id), filename: LABEL_FILE, mimeType: "application/pdf" },
      items: [{ externalSku: `MP-ODR-${OWNER.key}`, externalName: TITLE, quantity: QTY, unitPrice: UNIT_PRICE }],
    });
    expect(pushed.created).toBe(true);
    ground.draft = String(pushed.draft.id);
    await page.close();
  });

  async function signIn(page: Page, user: string) {
    await login(page, user, PASSWORD);
    await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.team);
  }

  // A date picker's button reads the value in the app's own format (formatUnixDateTime: English by default, WIB) —
  // formatted by the browser itself, so its ICU is the one the screen uses.
  const label = (page: Page, unix: number) =>
    page.evaluate(
      (u) =>
        new Date(u * 1000).toLocaleString("en", {
          day: "numeric",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Asia/Jakarta",
        }),
      unix,
    );

  test(`${OWNER.given} open draft order (${COND})`, async ({ page }) => {
    const draftId = ground.draft;
    expect(draftId, "the owner's draft was pushed").toBeTruthy();

    // GIVEN — the owner's one draft from the app, on its drafts list.
    await signIn(page, USERNAME);
    await page.goto("/outbound/order-drafts");
    await expect(page.getByTestId("team-switcher")).toContainText(SELLER);
    const row = page.getByTestId(`draft-row-${draftId}`);
    await expect(row).toContainText(REF);

    // WHEN — the owner opens it: the ROW opens the draft, clicked on its date (the reference is a copy button).
    await row.getByTestId(/^draft-updated-/).click();

    await test.step("then: draft opens in order form with its data", async () => {
      // The order form, on this draft.
      await expect(page).toHaveURL(new RegExp(`/outbound/orders/new\\?draft=${draftId}$`));
      await expect(page.getByTestId("order-create-page")).toBeVisible();
      await expect.soft(page.getByTestId("order-create-draft-ref")).toHaveText(`Draft ${REF}`);

      // The reference, the shop and the warehouse the app read.
      await expect.soft(page.getByTestId("order-external-ref-id")).toHaveValue(REF);
      await expect.soft(page.getByTestId("shop-select")).toHaveValue(SHOP_NAME);
      await expect.soft(page.getByTestId("order-warehouse").locator("input")).toHaveValue(WH_NAME);

      // The money and the platform's dates.
      await expect.soft(page.getByTestId("order-marketplace-total")).toHaveValue("100.000");
      await expect.soft(page.getByTestId("order-create-order-date")).toHaveText(await label(page, ORDERED_AT));
      await expect.soft(page.getByTestId("order-create-deadline")).toHaveText(await label(page, DEADLINE_AT));

      // The buyer.
      await expect.soft(page.getByTestId("order-create-customer-name")).toHaveValue(BUYER);
      await expect.soft(page.getByTestId("order-create-customer-phone")).toHaveValue(PHONE);
      await expect.soft(page.getByTestId("order-create-buyer-username")).toHaveValue(BUYER_USERNAME);

      // The address: the marketplace's text beside the picker, the picker pre-filled in the region list's spelling,
      // and the street line.
      await expect.soft(page.getByTestId("draft-address-text-street")).toHaveText(STREET);
      await expect
        .soft(page.getByTestId("draft-address-text-place"))
        .toHaveText("Keude Bakongan, Bakongan, Kab. Aceh Selatan, ACEH 23773");
      const level = (name: string) => page.getByTestId(`address-${name}`).getByRole("combobox");
      await expect.soft(level("provinsi")).toHaveValue("Aceh");
      await expect.soft(level("kabupaten")).toHaveValue("Kabupaten Aceh Selatan");
      await expect.soft(level("kecamatan")).toHaveValue("Bakongan");
      await expect.soft(level("desa")).toHaveValue("Keude Bakongan");
      await expect.soft(page.getByTestId("address-line")).toHaveValue(STREET);

      // The courier the app mapped.
      await expect
        .soft(page.getByTestId("shipment-channel-select").getByRole("combobox"))
        .toHaveValue(ground.courier.name);

      // The resi and its label file — the Resi field and the File resi (#300, #336).
      await expect.soft(page.getByTestId("order-receipt-code")).toHaveValue(RESI);
      await expect.soft(page.getByTestId("order-receipt-attached")).toContainText(LABEL_FILE);

      // Product 1 — the scraped line, as the marketplace wrote it, above the products; and which app sent it.
      const hints = page.getByTestId("draft-product-hints").locator('[data-testid^="draft-product-hint-"]');
      await expect.soft(hints).toHaveCount(1);
      await expect
        .soft(page.getByTestId("draft-product-hint-0"))
        .toHaveText(new RegExp(`^${QTY} × ${TITLE} · Rp\\s?50\\.000$`));
      await expect.soft(page.getByTestId("draft-product-hints-source")).toContainText(SOURCE);
    });
  });
});
