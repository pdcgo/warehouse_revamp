import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, api, login } from "../shared/restock_helpers";
import { API_URL } from "../env";

// selling:owner wants to see a batch — the check behind docs/acceptances/inventory/batch.md, section *team's batches*,
// when *open batch* (given 28). The selling team's page of one of its batches (/products/batches/:id?product=,
// a-selling-teams-batch-has-its-own-page, docs/technical/frontend/batches_decision.md): the warehouse's batch page drawn
// for the team that OWNS the goods — the same lifecycle strip, and in the product card the WAREHOUSE holding it. Signed
// in as a person of the given's one role, opening the batch from the team's own Batch list (/products/batches), its row.
//
//  28 (Product 1 at Warehouse 1: arrived 10 · 2 broken · 1 lost · 7 ready) — a restock line of 10 into W: 9 in the box, 2
//     of them broken, so 1 missing at the door and 7 good put away (the warehouse twin's given 8, seen by the owner)
//     then: arrived 10 = broken 2 + lost 1 + used 0 + ready 7 — the lifecycle strip's five figures, which add up; the
//           OwnerBatchList answer the page reads (the role's token) carries the same five
//     then: warehouse holding it on its product card — the product card names W beside the product
//
// The ground (root, once): a selling team S of this file's own with an operational account, a warehouse W with a rack,
// a person of the sample role in S, one product of S, and the one restock.
//
// Its own prefixes (BK…, e2ebbuka…, E2E-BBUKA-, "Batch Buka"): batch_selling_wants_to_see_its_batches and
// batch_warehouse_wants_to_see_a_batch import the same SUFFIX, and on one worker a shared prefix is a 409.

const PASSWORD = "e2e-batch-buka-pass-1";
const ROLE = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "own" } as const;

// The given's case text, verbatim from batch.md — the marking script finds the test by it.
const C28 = "Product 1 at Warehouse 1 : arrived 10 · 2 broken · 1 lost · 7 ready";

// A username is lowercase letters and digits only.
const username = (key: string) => `e2ebbuka${key}${SUFFIX}`;

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

const WAREHOUSE_NAME = `E2E Batch Buka Gudang ${SUFFIX}`;
const PRODUCT_NAME = `Barang Batch Buka ${SUFFIX}`;

type Batch = {
  warehouseId?: string;
  arrived?: string;
  broken?: string;
  lost?: string;
  used?: string;
  ready?: string;
};

const ground = {
  seller: "",
  w: "",
  product: "",
  batch: "",
};

// A call under the signed-in person's token — the status and the answer, never a throw.
async function send(page: Page, method: string, body: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ?? window.localStorage.getItem("warehouse_revamp.token");
      const res = await fetch(`${apiUrl}/warehouse.${m as string}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify(b),
      });
      return { status: res.status, json: (await res.json()) as Record<string, unknown> };
    },
    [method, body, API_URL] as const,
  );
}

// A proto3 JSON number field, zero included (proto3 drops a zero).
const n = (v: unknown) => String(v ?? "0");

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await api(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);

  // The goods' owner S and the warehouse W holding them.
  ground.seller = await team(`E2E Batch Buka Seller ${SUFFIX}`, `BKS${SUFFIX}`, "TEAM_TYPE_SELLING");
  ground.w = await team(WAREHOUSE_NAME, `BKW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
  await api(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.w, feePercent: 1, minFee: 0 });

  // S's person of the sample role.
  await api(page, "user.v1.UserService/CreateUser", {
    teamId: ground.seller,
    username: username(ROLE.key),
    password: PASSWORD,
    name: `Batch Buka ${ROLE.given} ${SUFFIX}`,
    role: ROLE.role,
  });

  // S pays its restocks from an operational account.
  const category = (await api(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Batch Buka ${SUFFIX}` })).category.id;
  const account = String(
    (
      await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.seller,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E batch buka restock ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-BBUKA-${SUFFIX}`,
        openingBalance: 0,
        openingOn: today(),
      })
    ).account.id,
  );

  const rack = String((await api(page, "inventory.v1.RackService/RackCreate", { teamId: ground.w, code: "RAK-1" })).rack.id);
  const p = (
    await api(page, "product.v1.ProductService/ProductCreate", {
      teamId: ground.seller,
      productCodePart: `BK${SUFFIX}`,
      name: PRODUCT_NAME,
      categoryId: category,
    })
  ).product;
  ground.product = String(p.id);

  // GIVEN 28 — a line of 10: 9 in the box, 2 broken (so 1 missing at the door), the 7 good onto the rack.
  const raised = (
    await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: ground.seller,
      warehouseId: ground.w,
      financeAccountId: account,
      items: [{ productId: ground.product, productCode: String(p.productCode), name: PRODUCT_NAME, count: 10, total: 100_000 }],
    })
  ).request;
  await api(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.w,
    requestId: raised.id,
    lines: [
      {
        itemId: (raised.items as { id: string }[])[0]!.id,
        receivedCount: 9,
        brokenCount: 2,
        brokenNote: `pecah di jalan ${SUFFIX}`,
        missingNote: `kurang satu ${SUFFIX}`,
        placements: [{ placementId: rack, quantity: 7 }],
      },
    ],
  });
  const listed = await api(page, "inventory.v1.InventoryService/BatchList", {
    teamId: ground.w,
    filter: { productId: ground.product },
    dataRequest: ["BATCH_LIST_DATA_TYPE_BATCH"],
    page: { page: 1, limit: 10 },
  });
  expect(listed.ids, "one batch of the product at W").toHaveLength(1);
  ground.batch = String(listed.ids[0]);

  await page.close();
});

test.describe(`${ROLE.given} wants to see a batch (${C28})`, () => {
  test(`${ROLE.given} open batch (${C28})`, async ({ page }) => {
    await login(page, username(ROLE.key), PASSWORD);
    await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.seller);

    // WHEN — open batch: the team's Batch list, then the batch's row. The Ready figure is plain text in the row — the
    // source badge under the number would open the restock instead.
    await page.goto("/products/batches");
    await expect(page.getByTestId(`selling-batches-row-${ground.batch}`)).toBeVisible();
    await page.getByTestId(`selling-batches-ready-${ground.batch}`).click();
    await expect(page).toHaveURL(new RegExp(`/products/batches/${ground.batch}\\?product=${ground.product}$`));
    await expect(page.getByTestId("selling-batch-detail-page")).toBeVisible();

    await test.step("then: arrived 10 = broken 2 + lost 1 + used 0 + ready 7", async () => {
      const fig = (k: string) => page.getByTestId(`selling-batch-detail-${k}`);
      const want: [string, string, string][] = [
        ["arrived", "10", "Arrived"],
        ["broken", "2", "Broken"],
        ["lost", "1", "Lost"],
        ["used", "0", "Used"],
        ["ready", "7", "Ready"],
      ];
      for (const [k, v, label] of want) {
        await expect.soft(fig(k), k).toHaveText(v);
        await expect.soft(page.getByTestId(`selling-batch-detail-${k}-card`)).toContainText(label);
      }
      // The strip adds up as drawn: Arrived is the sum of the other four.
      const read = async (k: string) => Number((await fig(k).textContent()) ?? "NaN");
      expect.soft(await read("arrived")).toBe((await read("broken")) + (await read("lost")) + (await read("used")) + (await read("ready")));

      // The read behind the page (OwnerBatchList of the product), under the role's own token: the same five.
      const res = await send(page, "inventory.v1.InventoryService/OwnerBatchList", {
        teamId: ground.seller,
        filter: { productId: ground.product },
        dataRequest: ["OWNER_BATCH_LIST_DATA_TYPE_BATCH"],
        page: { page: 1, limit: 10 },
      });
      expect.soft(res.status, `OwnerBatchList: ${JSON.stringify(res.json)}`).toBe(200);
      const rows = Object.assign(
        {},
        ...((res.json.items ?? []) as { batch?: { mapData?: Record<string, Batch> } }[]).map((i) => i.batch?.mapData ?? {}),
      ) as Record<string, Batch>;
      const b = rows[ground.batch] ?? {};
      expect.soft([n(b.arrived), n(b.broken), n(b.lost), n(b.used), n(b.ready)]).toEqual(["10", "2", "1", "0", "7"]);
    });

    await test.step("then: warehouse holding it on its product card", async () => {
      const card = page.getByTestId("selling-batch-detail-product-card");
      await expect.soft(card.getByTestId("selling-batch-detail-product-name")).toContainText(PRODUCT_NAME);
      const holder = card.getByTestId("selling-batch-detail-warehouse");
      await expect.soft(holder).toContainText(WAREHOUSE_NAME);
      // Under its name the warehouse's code in a badge, no caption naming its kind — the-owner-weighs-the-same-as-its-product
      // 🔄 2026-12-24 (the selling team's page the same with the warehouse).
      await expect.soft(holder.getByTestId("selling-batch-detail-warehouse-code")).toHaveText(`BKW${SUFFIX}`);
    });
  });
});
