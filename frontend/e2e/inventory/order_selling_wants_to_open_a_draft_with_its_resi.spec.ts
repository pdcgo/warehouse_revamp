import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api } from "../shared/restock_helpers";

// ── regression: a draft carries its resi, and a draft with no desa pre-fills three address levels (#300 · #303), or
// all four when its kode pos names exactly one desa of that kecamatan (#305) ─────────────────────────────────────────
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
//   #305  the kode pos picks the desa when it names exactly one in the matched kecamatan (same section, its 🔄 "The kode
//         pos picks the desa …", owner A on "address can mapped by postall code right ?"): a blank desa, ONE kecamatan
//         matched and a five-digit kode pos that exactly one desa of THAT kecamatan carries → all four levels picked;
//         none (or several) → the three levels of #303. So #303's draft now carries a kode pos naming no desa (23779).
//   #304  the drafts list shows each draft's resi (order_draft_decision.md, the ✅ Built 2026-12-08 line under
//         the-draft-list-is-the-drafts-tab): a Resi column right after the reference, where the order list has it — the
//         order list's own cell over the draft's receipt_code: copyable, the courier's ↗ beside it when the draft's
//         courier keeps a tracking link, "—" when the draft has none; neither the copy nor the ↗ opens the draft.
//
// The region list is the e2e fixture (fixtures/regions.csv): Aceh › Kabupaten Aceh Selatan › Bakongan › Keude Bakongan
// (23773) and Keude Baru (23774). Shopee's spelling (ACEH, Kab. Aceh Selatan) is what an app pushes.
//
// Drafts are their AUTHOR's (OrderDraftList / OrderDraftDetail narrow to the author), so the owner pushes with its OWN
// token, as the extension does with a person's login.
test.describe("regression: a draft carries its resi and pre-fills its address levels (#300 #303 #304 #305)", () => {
  test.describe.configure({ timeout: 120_000 });

  const PASSWORD = "e2e-acceptance-pass-1";
  const SOURCE = "e2e-shopee-extension";
  const SELLER = `E2E Orr Seller ${SUFFIX}`;
  const WH_NAME = `E2E Orr Warehouse ${SUFFIX}`;
  const USERNAME = `e2eorrown${SUFFIX}`;
  const SHOP_NAME = `E2E Orr Shop ${SUFFIX}`;

  const REF_A = `E2E-ORR-A-${SUFFIX}`;
  const REF_B = `E2E-ORR-B-${SUFFIX}`;
  const REF_C = `E2E-ORR-C-${SUFFIX}`;
  const RESI_A = `SPXIDA${SUFFIX}`;
  const RESI_B1 = `SPXIDB1${SUFFIX}`;
  const RESI_B2 = `SPXIDB2${SUFFIX}`;
  const RESI_B3 = `SPXIDB3${SUFFIX}`;
  // #304: draft D's courier keeps a tracking link, so the list draws the ↗ beside its resi.
  const REF_D = `E2E-ORR-D-${SUFFIX}`;
  const RESI_D = `SPXIDD${SUFFIX}`;
  const TRACK_LINK = `https://cek.e2e-orr.example/lacak/{resi}?via=orr${SUFFIX}`;
  const STREET = "Jl. Orr No. 3";

  const ground = { team: "", warehouse: "", shop: "", draftA: "", draftB: "", draftC: "", draftD: "", courier: "" };

  // Shopee's address: KABUPATEN, KECAMATAN, PROVINSI and a zip — never a desa (#302's finding). 23773 is Keude
  // Bakongan's alone in Bakongan, so it picks that desa (#305).
  const NO_DESA = {
    provinsiName: "ACEH",
    kabupatenName: "Kab. Aceh Selatan",
    kecamatanName: "Bakongan",
    kodePos: "23773",
    addressLine: STREET,
  };
  const FOUR_NAMES = { ...NO_DESA, desaName: "Keude Bakongan" };
  // A zip no desa of Bakongan carries (none in fixtures/regions.csv): the three levels of #303, the desa left to pick.
  const ZIP_OF_NONE = { ...NO_DESA, kodePos: "23779" };

  // The push the extension's Kirim / Perbarui Draf sends — `receiptCode` left OUT when there is none; a courier only
  // when the app could map the platform's (#304's draft D).
  const push = (page: Page, externalId: string, address: object, receiptCode?: string, shipmentChannelId?: string) =>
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
      ...(shipmentChannelId === undefined ? {} : { shipmentChannelId }),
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
    // A courier with a tracking link — root's to keep (only-root-manages-channels).
    ground.courier = String(
      (
        await api(root, "shipment.v1.ShipmentChannelService/ShipmentChannelCreate", {
          code: `orr_${SUFFIX}`,
          name: `E2E Kurir Orr ${SUFFIX}`,
          trackingUrl: TRACK_LINK,
        })
      ).channel.id,
    );
    await root.close();

    const page = await browser.newPage();
    await login(page, USERNAME, PASSWORD);
    // Draft A — shipped already: the extension read a tracking number (padded, as a scrape can be), no desa, and the
    // zip Keude Bakongan alone carries in Bakongan.
    const a = await push(page, REF_A, NO_DESA, `  ${RESI_A}  `);
    expect(a.created).toBe(true);
    ground.draftA = String(a.draft.id);
    // Draft B — not shipped yet: no tracking number, so the push leaves receiptCode out; the four names, as before.
    const b = await push(page, REF_B, FOUR_NAMES);
    expect(b.created).toBe(true);
    ground.draftB = String(b.draft.id);
    // Draft C — no desa and a zip no desa of the kecamatan carries.
    const c = await push(page, REF_C, ZIP_OF_NONE);
    expect(c.created).toBe(true);
    ground.draftC = String(c.draft.id);
    // Draft D — shipped, its courier mapped to one keeping a tracking link (#304's ↗).
    const d = await push(page, REF_D, FOUR_NAMES, RESI_D, ground.courier);
    expect(d.created).toBe(true);
    ground.draftD = String(d.draft.id);
    await page.close();
  });

  async function signIn(page: Page) {
    await login(page, USERNAME, PASSWORD);
    await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.team);
  }

  const level = (page: Page, name: string) => page.getByTestId(`address-${name}`).getByRole("combobox");

  async function openForm(page: Page, draftId: string) {
    await page.goto(`/outbound/orders/new?draft=${draftId}`);
    await expect(page.getByTestId("order-create-page")).toBeVisible();
    await expect(page.getByTestId("order-external-ref-id")).not.toHaveValue("", { timeout: 15_000 });
  }

  test("selling:owner opens a shipped Shopee draft — its resi in the Resi field, its kode pos picks the desa", async ({ page }) => {
    await signIn(page);
    await page.goto("/outbound/order-drafts");
    await expect(page.getByTestId("team-switcher")).toContainText(SELLER);
    const row = page.getByTestId(`draft-row-${ground.draftA}`);
    await expect(row).toContainText(REF_A);
    await row.getByTestId(/^draft-updated-/).click();
    await expect(page).toHaveURL(new RegExp(`/outbound/orders/new\\?draft=${ground.draftA}$`));
    await expect(page.getByTestId("order-create-page")).toBeVisible();
    await expect(page.getByTestId("order-external-ref-id")).toHaveValue(REF_A);

    await test.step("regression: the form's Resi field starts with the draft's resi, trimmed (#300)", async () => {
      await expect(page.getByTestId("order-receipt-code")).toHaveValue(RESI_A);
    });

    await test.step("regression: no desa, a kode pos ONE desa of the kecamatan carries — all four levels picked (#305)", async () => {
      await expect(level(page, "kecamatan")).toHaveValue("Bakongan", { timeout: 15_000 });
      await expect(level(page, "provinsi")).toHaveValue("Aceh");
      await expect(level(page, "kabupaten")).toHaveValue("Kabupaten Aceh Selatan");
      await expect(level(page, "desa")).toHaveValue("Keude Bakongan", { timeout: 15_000 });
      await expect(page.getByTestId("address-kodepos").locator("input")).toHaveValue("23773");
      await expect(page.getByTestId("address-line")).toHaveValue(STREET);
      await expect(page.getByTestId("draft-address-text-place")).toContainText("Bakongan, Kab. Aceh Selatan, ACEH");
      // The resi typed in by the draft is still there after the address work.
      await expect(page.getByTestId("order-receipt-code")).toHaveValue(RESI_A);
    });
  });

  test("selling:owner opens a draft with no desa and a kode pos naming none — three levels picked, the desa to pick", async ({
    page,
  }) => {
    await signIn(page);
    await openForm(page, ground.draftC);
    await expect(page.getByTestId("order-external-ref-id")).toHaveValue(REF_C);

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

  // #304 — the drafts list's Resi column. Draft B is left out: the test above re-sends its resi, so what it shows
  // depends on the order the tests ran in.
  test("selling:owner reads each draft's resi on the drafts list — copyable, the courier's ↗, — when none (#304)", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/outbound/order-drafts");
    await expect(page.getByTestId("team-switcher")).toContainText(SELLER);
    await expect(page.getByTestId(`draft-row-${ground.draftA}`)).toContainText(REF_A, { timeout: 15_000 });

    await test.step("regression: the Resi column sits right after the reference, as on the order list (#304)", async () => {
      const headers = (await page.getByRole("columnheader").allInnerTexts()).map((s) => s.trim());
      const at = headers.indexOf("Tracking no.");
      expect(at, `headers: ${JSON.stringify(headers)}`).toBeGreaterThan(0);
      expect(headers[at - 1]).toBe("Reference");
    });

    const cellA = page.getByTestId(`draft-receipt-${ground.draftA}`);
    const cellC = page.getByTestId(`draft-receipt-${ground.draftC}`);
    const cellD = page.getByTestId(`draft-receipt-${ground.draftD}`);

    await test.step("regression: a draft's resi is shown on its row, trimmed and copyable (#304)", async () => {
      const resi = cellA.getByTestId("order-receipt");
      await expect(resi).toContainText(RESI_A);
      // The copy button names exactly what it copies — the pushed resi had spaces around it.
      await expect(resi).toHaveAttribute("aria-label", `Copy: ${RESI_A}`);
      // Draft A's push named no courier, so there is no tracking page to link.
      await expect(cellA.getByTestId("order-receipt-track")).toHaveCount(0);
    });

    await test.step("regression: a draft with no resi shows — (#304)", async () => {
      await expect(cellC.getByTestId("order-receipt-none")).toBeVisible();
      await expect(cellC.getByTestId("order-receipt")).toHaveCount(0);
    });

    await test.step("regression: a draft whose courier keeps a tracking link shows the ↗ beside its resi (#304)", async () => {
      await expect(cellD.getByTestId("order-receipt")).toContainText(RESI_D);
      await expect(cellD.getByTestId("order-receipt-track")).toHaveAttribute(
        "href",
        TRACK_LINK.split("{resi}").join(encodeURIComponent(RESI_D)),
      );
    });

    await test.step("regression: copying the resi stays on the list — the row's click does not open the draft (#304)", async () => {
      const resi = cellA.getByTestId("order-receipt");
      await resi.click();
      // The click reached the copy button (copied, or refused by the browser's clipboard — either answers on it).
      await expect
        .poll(() => resi.evaluate((el) => el.hasAttribute("data-copied") || el.hasAttribute("data-copy-failed")))
        .toBe(true);
      await page.waitForTimeout(500);
      expect(new URL(page.url()).pathname, "copying did not open the draft").toBe("/outbound/order-drafts");
    });

    await test.step("regression: the ↗ opens the courier's page in a new tab and leaves the list where it was (#304)", async () => {
      const [tab] = await Promise.all([page.context().waitForEvent("page"), cellD.getByTestId("order-receipt-track").click()]);
      await tab.close();
      await page.waitForTimeout(500);
      expect(new URL(page.url()).pathname, "the ↗ did not open the draft").toBe("/outbound/order-drafts");
    });
  });
});
