import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api } from "../shared/restock_helpers";

// ── regression: a draft carries its resi, and a draft with no desa pre-fills three address levels (#300 · #303) ──────
//
// No acceptance row names these yet (docs/acceptances/inventory/order.md ## draft has given 33, "draft opens in order
// form with its data", checked in order_selling_wants_to_open_draft.spec.ts) — so the describe is a `regression:` one
// the acceptance marker cannot match. The rules come from the decisions:
//
//   #300  the draft carries the resi after all (san_warehouse_extension_decision.md#its-parts-talk-through-connectrpc-
//         service-worker, 🔄 2026-12-08, owner A): OrderDraftPush / OrderDraftUpdate take an optional receipt_code —
//         absent leaves the draft's value, a value overwrites it, trimmed; a push YIELDS to a person's OrderDraftUpdate
//         (order_draft_push.go: untouched fields only). The order form opened from the draft starts its Resi field
//         with it (order_draft_decision.md 🔄 2026-12-08).
//   #303  a draft with no desa pre-fills its three certain levels (business/order/context_decision.md
//         #the-cs-edits-the-whole-address-before-create, 🔄 2026-12-08): provinsi + kabupaten + kecamatan matching ONE
//         kecamatan open picked, the desa empty for the person to pick — from that kecamatan's desa only.
//
// The region list is the e2e fixture (fixtures/regions.csv): Aceh › Kabupaten Aceh Selatan › Bakongan › Keude Bakongan
// (23773) and Keude Baru (23774). Shopee's spelling (ACEH, Kab. Aceh Selatan) is what an app pushes.
//
// Drafts are their AUTHOR's (OrderDraftList / OrderDraftDetail narrow to the author), so the owner pushes with its OWN
// token, as the extension does with a person's login.
test.describe("regression: a draft carries its resi and pre-fills three address levels (#300 #303)", () => {
  test.describe.configure({ timeout: 120_000 });

  const PASSWORD = "e2e-acceptance-pass-1";
  const SOURCE = "e2e-shopee-extension";
  const SELLER = `E2E Orr Seller ${SUFFIX}`;
  const WH_NAME = `E2E Orr Warehouse ${SUFFIX}`;
  const USERNAME = `e2eorrown${SUFFIX}`;
  const SHOP_NAME = `E2E Orr Shop ${SUFFIX}`;

  const REF_A = `E2E-ORR-A-${SUFFIX}`;
  const REF_B = `E2E-ORR-B-${SUFFIX}`;
  const RESI_A = `SPXIDA${SUFFIX}`;
  const RESI_B1 = `SPXIDB1${SUFFIX}`;
  const RESI_B2 = `SPXIDB2${SUFFIX}`;
  const RESI_B3 = `SPXIDB3${SUFFIX}`;
  const STREET = "Jl. Orr No. 3";

  const ground = { team: "", warehouse: "", shop: "", draftA: "", draftB: "" };

  // Shopee's address: KABUPATEN, KECAMATAN, PROVINSI and a zip — never a desa (#302's finding).
  const NO_DESA = {
    provinsiName: "ACEH",
    kabupatenName: "Kab. Aceh Selatan",
    kecamatanName: "Bakongan",
    kodePos: "23773",
    addressLine: STREET,
  };
  const FOUR_NAMES = { ...NO_DESA, desaName: "Keude Bakongan" };

  // The push the extension's Kirim / Perbarui Draf sends — `receiptCode` left OUT when there is none.
  const push = (page: Page, externalId: string, address: object, receiptCode?: string) =>
    api(page, "selling.v1.OrderDraftService/OrderDraftPush", {
      teamId: ground.team,
      source: SOURCE,
      externalId,
      shopId: ground.shop,
      warehouseId: ground.warehouse,
      customerName: `E2E Orr Buyer ${externalId}`,
      customerPhone: `0813${SUFFIX}1`,
      address,
      items: [{ externalSku: `MP-ORR-${externalId}`, externalName: "Kaos Orr Putih M", quantity: 1, unitPrice: 40_000 }],
      ...(receiptCode === undefined ? {} : { receiptCode }),
    });

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    const root = await browser.newPage();
    await login(root, ROOT_USERNAME, ROOT_PASSWORD);

    const team = async (name: string, teamCode: string, type: string) =>
      String((await api(root, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
    ground.team = await team(SELLER, `ORS${SUFFIX}`, "TEAM_TYPE_SELLING");
    ground.warehouse = await team(WH_NAME, `ORH${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
    await api(root, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 10, minFee: 0 });
    await api(root, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
      teamId: ground.team,
      warehouseId: ground.warehouse,
    });

    const created = await api(root, "user.v1.UserService/CreateUser", {
      teamId: ground.team,
      username: USERNAME,
      password: PASSWORD,
      name: `Orr owner ${SUFFIX}`,
      role: "ROLE_SELLING_OWNER",
    });
    ground.shop = String(
      (
        await api(root, "selling.v1.ShopService/ShopCreate", {
          teamId: ground.team,
          name: SHOP_NAME,
          shopCode: `OR1${SUFFIX}`,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );
    await api(root, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.team, shopId: ground.shop, userId: created.user.id });
    await root.close();

    const page = await browser.newPage();
    await login(page, USERNAME, PASSWORD);
    // Draft A — shipped already: the extension read a tracking number (padded, as a scrape can be) and no desa.
    const a = await push(page, REF_A, NO_DESA, `  ${RESI_A}  `);
    expect(a.created).toBe(true);
    ground.draftA = String(a.draft.id);
    // Draft B — not shipped yet: no tracking number, so the push leaves receiptCode out; the four names, as before.
    const b = await push(page, REF_B, FOUR_NAMES);
    expect(b.created).toBe(true);
    ground.draftB = String(b.draft.id);
    await page.close();
  });

  async function signIn(page: Page) {
    await login(page, USERNAME, PASSWORD);
    await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.team);
  }

  const level = (page: Page, name: string) => page.getByTestId(`address-${name}`).getByRole("combobox");

  async function openForm(page: Page, draftId: string) {
    await page.goto(`/orders/new?draft=${draftId}`);
    await expect(page.getByTestId("order-create-page")).toBeVisible();
    await expect(page.getByTestId("order-external-ref-id")).not.toHaveValue("", { timeout: 15_000 });
  }

  test("selling:owner opens a shipped Shopee draft — its resi in the Resi field, three levels picked", async ({ page }) => {
    await signIn(page);
    await page.goto("/order-drafts");
    await expect(page.getByTestId("team-switcher")).toContainText(SELLER);
    const row = page.getByTestId(`draft-row-${ground.draftA}`);
    await expect(row).toContainText(REF_A);
    await row.getByTestId(/^draft-updated-/).click();
    await expect(page).toHaveURL(new RegExp(`/orders/new\\?draft=${ground.draftA}$`));
    await expect(page.getByTestId("order-create-page")).toBeVisible();
    await expect(page.getByTestId("order-external-ref-id")).toHaveValue(REF_A);

    await test.step("regression: the form's Resi field starts with the draft's resi, trimmed (#300)", async () => {
      await expect(page.getByTestId("order-receipt-code")).toHaveValue(RESI_A);
    });

    await test.step("regression: no desa — provinsi, kabupaten and kecamatan picked, the desa left to pick (#303)", async () => {
      await expect(level(page, "kecamatan")).toHaveValue("Bakongan", { timeout: 15_000 });
      await expect(level(page, "provinsi")).toHaveValue("Aceh");
      await expect(level(page, "kabupaten")).toHaveValue("Kabupaten Aceh Selatan");
      await expect(level(page, "desa")).toHaveValue("");
      await expect(level(page, "desa")).toBeEnabled();
      await expect(page.getByTestId("address-line")).toHaveValue(STREET);
      await expect(page.getByTestId("draft-address-text-place")).toContainText("Bakongan, Kab. Aceh Selatan, ACEH");
    });

    await test.step("regression: the desa offers that kecamatan's villages, and picking one fills its kode pos (#303)", async () => {
      await page.getByTestId("address-desa").locator("input").click();
      await expect(page.getByTestId("address-desa-option-11.01.01.2001")).toBeVisible();
      await expect(page.getByTestId("address-desa-option-11.01.01.2002")).toBeVisible();
      await page.getByTestId("address-desa-option-11.01.01.2001").click();
      await expect(level(page, "desa")).toHaveValue("Keude Bakongan");
      await expect(page.getByTestId("address-kodepos").locator("input")).toHaveValue("23773");
      await expect(level(page, "kecamatan")).toHaveValue("Bakongan");
      // The resi typed in by the draft is still there after the address work.
      await expect(page.getByTestId("order-receipt-code")).toHaveValue(RESI_A);
    });
  });

  test("selling:owner re-sends a draft (Perbarui Draf) — a resi overwrites, none keeps, a person's correction wins", async ({
    page,
  }) => {
    await signIn(page);

    await test.step("regression: a draft pushed with no resi opens with an empty Resi field, four names pre-filled", async () => {
      await openForm(page, ground.draftB);
      await expect(page.getByTestId("order-receipt-code")).toHaveValue("");
      await expect(level(page, "desa")).toHaveValue("Keude Bakongan", { timeout: 15_000 });
    });

    await test.step("regression: Perbarui Draf with a tracking number writes it to the draft (#300)", async () => {
      const again = await push(page, REF_B, FOUR_NAMES, RESI_B1);
      // Connect's JSON leaves a false boolean out: an update answers no `created`.
      expect(again.created ?? false).toBe(false);
      expect(String(again.draft.id)).toBe(ground.draftB);
      await openForm(page, ground.draftB);
      await expect(page.getByTestId("order-receipt-code")).toHaveValue(RESI_B1);
    });

    await test.step("regression: Perbarui Draf with no tracking number keeps the draft's resi (#300)", async () => {
      await push(page, REF_B, FOUR_NAMES);
      await openForm(page, ground.draftB);
      await expect(page.getByTestId("order-receipt-code")).toHaveValue(RESI_B1);
    });

    await test.step("regression: a person's corrected resi (OrderDraftUpdate) is not overwritten by a re-send (#300)", async () => {
      await api(page, "selling.v1.OrderDraftService/OrderDraftUpdate", {
        teamId: ground.team,
        draftId: ground.draftB,
        receiptCode: RESI_B2,
      });
      await push(page, REF_B, FOUR_NAMES, RESI_B3);
      await openForm(page, ground.draftB);
      await expect(page.getByTestId("order-receipt-code")).toHaveValue(RESI_B2);
    });
  });
});
