import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api } from "../shared/restock_helpers";

// ── selling:owner wants to finish a draft — the checks behind docs/acceptances/inventory/order.md (## draft) ─────────
//
// ONE test, as ONE role (e2e-tests-one-role): doc 33 (e2e) — (1 draft from app · Product 1) / open draft order, as
// selling:owner. WHEN: the owner opens the draft from its drafts list (/order-drafts → the row). THEN `draft opens in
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
//   marketplace        the marketplace the app's tab was on (#371, an-extension-draft-carries-its-marketplace): the
//                      form's Marketplace starts with it — here Shopee, the shop's too
//   Product 1          the scraped line in the table above the products — Product · Qty · Price (#375,
//                      the-draft-hint-is-a-table) — and which app sent it
//
// Beside it (#371, not acceptance rows yet — the regression of the slice): a draft from a TikTok Shop tab naming no shop
// opens with Marketplace TikTok and the shop list narrowed to the TikTok shops; a draft naming a shop on ANOTHER
// marketplace opens with the shop's (the shop wins, kept picked); a draft with neither opens with Marketplace empty, as
// before; a re-push keeps the marketplace unless it sends one.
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
  // A second shop the owner may write to, on TikTok Shop (#371).
  const TIKTOK_SHOP_NAME = `E2E Odr TikTok ${OWNER.key} ${SUFFIX}`;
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
    tiktokShop: "",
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
    ground.tiktokShop = String(
      (
        await api(root, "selling.v1.ShopService/ShopCreate", {
          teamId: ground.team,
          name: TIKTOK_SHOP_NAME,
          shopCode: `OD2${SUFFIX}`,
          marketplace: "MARKETPLACE_TIKTOK",
        })
      ).shop.id,
    );
    await api(root, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.team, shopId: ground.tiktokShop, userId: created.user.id });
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
      // The tab the side panel read it on (#371): Kirim on a Shopee tab sends Shopee.
      marketplace: "MARKETPLACE_SHOPEE",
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
    await page.goto("/order-drafts");
    await expect(page.getByTestId("team-switcher")).toContainText(SELLER);
    const row = page.getByTestId(`draft-row-${draftId}`);
    await expect(row).toContainText(REF);

    // WHEN — the owner opens it: the ROW opens the draft, clicked on its date (the reference is a copy button).
    await row.getByTestId(/^draft-updated-/).click();

    await test.step("then: draft opens in order form with its data", async () => {
      // The order form, on this draft.
      await expect(page).toHaveURL(new RegExp(`/orders/new\\?draft=${draftId}$`));
      await expect(page.getByTestId("order-create-page")).toBeVisible();
      await expect.soft(page.getByTestId("order-create-draft-ref")).toHaveText(`Draft ${REF}`);

      // The reference, the marketplace, the shop and the warehouse the app read.
      await expect.soft(page.getByTestId("order-external-ref-id")).toHaveValue(REF);
      await expect.soft(page.getByTestId("marketplace-select")).toContainText("Shopee");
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
      // an-upload-the-owner-names-is-a-drop-box: the File resi is a drop field — the attached file's name stands in the box.
      await expect.soft(page.getByTestId("order-create-receipt-name")).toContainText(LABEL_FILE);

      // Product 1 — the scraped line, as the marketplace wrote it, above the products: a table of Product · Qty · Price
      // (#375, the-draft-hint-is-a-table), one row; and which app sent it.
      const hints = page.getByTestId("draft-product-hints").locator('[data-testid^="draft-product-hint-"]');
      await expect.soft(hints).toHaveCount(1);
      await expect.soft(page.getByTestId("draft-product-hints-table").getByRole("columnheader")).toHaveText(["Product", "Qty", "Price"]);
      await expect.soft(page.getByTestId("draft-hint-name-0")).toHaveText(TITLE);
      await expect.soft(page.getByTestId("draft-hint-qty-0")).toHaveText(String(QTY));
      await expect.soft(page.getByTestId("draft-hint-price-0")).toHaveText(/^Rp\s?50\.000$/);
      await expect.soft(page.getByTestId("draft-product-hints-source")).toContainText(SOURCE);
    });
  });

  // ── #371 a draft carries its marketplace (an-extension-draft-carries-its-marketplace) ─────────────────────────────
  // The regression of the slice, as the same owner. Each test pushes a draft of its own with the owner's token, as the
  // side panel does, then opens it straight in the form.
  test.describe("a draft carries its marketplace, and the form starts with it (#371)", () => {
    type DraftItem = { externalSku: string; externalName: string; quantity?: number; unitPrice?: number };
    type DraftPush = { ref: string; marketplace?: string; shopId?: string; items?: DraftItem[] };

    async function push(page: Page, d: DraftPush): Promise<{ id: string; created: boolean }> {
      const res = await api(page, "selling.v1.OrderDraftService/OrderDraftPush", {
        teamId: ground.team,
        source: SOURCE,
        externalId: d.ref,
        ...(d.shopId ? { shopId: d.shopId } : {}),
        ...(d.marketplace ? { marketplace: d.marketplace } : {}),
        customerName: BUYER,
        items: d.items ?? [{ externalSku: `MP-ODR-MP`, externalName: TITLE, quantity: 1, unitPrice: UNIT_PRICE }],
      });

      return { id: String(res.draft.id), created: res.created === true };
    }

    /** The draft as the server answers it — its marketplace ("" when none: proto3 JSON leaves a zero out). */
    async function storedMarketplace(page: Page, id: string): Promise<string> {
      const res = await api(page, "selling.v1.OrderDraftService/OrderDraftDetail", { teamId: ground.team, draftId: id });

      return String(res.draft?.marketplace ?? "");
    }

    /** The order form on this draft, seeded (its reference in). */
    async function openInForm(page: Page, id: string, ref: string) {
      await page.goto(`/orders/new?draft=${id}`);
      await expect(page.getByTestId("order-create-page")).toBeVisible();
      await expect(page.getByTestId("order-external-ref-id")).toHaveValue(ref);
    }

    /** The shops the shop list offers, by id. */
    async function offeredShops(page: Page): Promise<string[]> {
      await page.getByTestId("shop-select").click();
      const options = page.locator('[data-testid^="shop-select-option-"]');
      await expect(options.first()).toBeVisible();

      return (await options.evaluateAll((els) => els.map((el) => el.getAttribute("data-testid") ?? ""))).map((id) =>
        id.replace("shop-select-option-", ""),
      );
    }

    test("a draft from a TikTok Shop tab naming no shop opens with Marketplace TikTok, the shop list its TikTok shops", async ({ page }) => {
      await signIn(page, USERNAME);
      const ref = `E2E-ODR-TT-${SUFFIX}`;
      const d = await push(page, { ref, marketplace: "MARKETPLACE_TIKTOK" });
      expect(d.created).toBe(true);

      await test.step("regression: the draft stores TikTok, and a re-push keeps it unless it sends one", async () => {
        expect(await storedMarketplace(page, d.id)).toBe("MARKETPLACE_TIKTOK");
        // The same draft pushed again with no marketplace (an app that read none): kept.
        expect((await push(page, { ref })).created).toBe(false);
        expect(await storedMarketplace(page, d.id)).toBe("MARKETPLACE_TIKTOK");
        // …and sent again: written. Back to TikTok for the form below.
        await push(page, { ref, marketplace: "MARKETPLACE_SHOPEE" });
        expect(await storedMarketplace(page, d.id)).toBe("MARKETPLACE_SHOPEE");
        await push(page, { ref, marketplace: "MARKETPLACE_TIKTOK" });
        expect(await storedMarketplace(page, d.id)).toBe("MARKETPLACE_TIKTOK");
        // The drafts list answers it too.
        const list = await api(page, "selling.v1.OrderDraftService/OrderDraftList", {
          teamId: ground.team,
          dataRequest: ["ORDER_DRAFT_LIST_DATA_TYPE_ORDER_DRAFT"],
          page: { page: 1, limit: 50 },
        });
        const drafts = JSON.stringify(list);
        expect(drafts, "OrderDraftList names the draft").toContain(ref);
        expect(drafts, "OrderDraftList carries its marketplace").toContain("MARKETPLACE_TIKTOK");
      });

      await test.step("regression: the form opens with Marketplace TikTok, no shop, the list only the TikTok shop", async () => {
        await openInForm(page, d.id, ref);
        await expect(page.getByTestId("marketplace-select")).toContainText("TikTok");
        await expect(page.getByTestId("shop-select")).toHaveValue("");
        expect(await offeredShops(page)).toEqual([ground.tiktokShop]);
      });
    });

    test("a draft naming a shop on another marketplace opens with the shop's — the shop kept", async ({ page }) => {
      await signIn(page, USERNAME);
      const ref = `E2E-ODR-XS-${SUFFIX}`;
      // Sent from a TikTok Shop tab, but naming the Shopee shop: the shop wins.
      const d = await push(page, { ref, marketplace: "MARKETPLACE_TIKTOK", shopId: ground.shop });
      expect(await storedMarketplace(page, d.id)).toBe("MARKETPLACE_TIKTOK");

      await test.step("regression: Marketplace is Shopee and the Shopee shop stays picked", async () => {
        await openInForm(page, d.id, ref);
        await expect(page.getByTestId("marketplace-select")).toContainText("Shopee");
        await expect(page.getByTestId("shop-select")).toHaveValue(SHOP_NAME);
        // still so once both shop reads have answered — the filter never cleared the shop
        expect(await offeredShops(page)).toEqual([ground.shop]);
        await expect(page.getByTestId("shop-select")).toHaveValue(SHOP_NAME);
        await expect(page.getByTestId("marketplace-select")).toContainText("Shopee");
      });
    });

    test("a draft with no marketplace and no shop opens with Marketplace empty, as before", async ({ page }) => {
      await signIn(page, USERNAME);
      const ref = `E2E-ODR-NM-${SUFFIX}`;
      const d = await push(page, { ref });
      expect(await storedMarketplace(page, d.id)).toBe("");

      await test.step("regression: Marketplace empty, the list both shops", async () => {
        await openInForm(page, d.id, ref);
        await expect(page.getByTestId("marketplace-select")).not.toContainText(/Shopee|TikTok/);
        await expect(page.getByTestId("shop-select")).toHaveValue("");
        expect((await offeredShops(page)).sort()).toEqual([ground.shop, ground.tiktokShop].sort());
      });
    });

    // #375 (the-draft-hint-is-a-table): what the app could not read is said in its cell — an unread quantity or price
    // (the server keeps a scrape's 0) reads "not read", the read cells beside it as they are.
    test("the draft's products table says 'not read' in a cell the app could not read (#375)", async ({ page }) => {
      await signIn(page, USERNAME);
      const ref = `E2E-ODR-UR-${SUFFIX}`;
      const d = await push(page, {
        ref,
        items: [
          { externalSku: "MP-ODR-UR-1", externalName: `${TITLE} no price`, quantity: 3 },
          { externalSku: "MP-ODR-UR-2", externalName: `${TITLE} no count`, unitPrice: UNIT_PRICE },
        ],
      });

      await test.step("regression: each row's three cells, the unread ones saying so", async () => {
        await openInForm(page, d.id, ref);
        await expect(page.getByTestId("draft-product-hints").locator('[data-testid^="draft-product-hint-"]')).toHaveCount(2);
        await expect(page.getByTestId("draft-hint-name-0")).toHaveText(`${TITLE} no price`);
        await expect(page.getByTestId("draft-hint-qty-0")).toHaveText("3");
        await expect(page.getByTestId("draft-hint-price-0")).toHaveText("not read");
        await expect(page.getByTestId("draft-hint-name-1")).toHaveText(`${TITLE} no count`);
        await expect(page.getByTestId("draft-hint-qty-1")).toHaveText("not read");
        await expect(page.getByTestId("draft-hint-price-1")).toHaveText(/^Rp\s?50\.000$/);
      });
    });
  });
});
