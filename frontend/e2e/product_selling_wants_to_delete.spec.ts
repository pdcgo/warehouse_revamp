import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "./global-setup";
import { API_URL } from "./env";
import { asRoot, call, login, signInAs, today } from "./metric_ground";

// selling owner · admin wants to remove a product made by mistake — docs/acceptances/product/catalogue.md, *delete
// product*, givens 18–19. An acceptance has no test file of its own (docs/acceptances/guide.md): one test.describe per
// given, its case in parentheses VERBATIM, a test per role the given names (selling:owner, selling:admin), one
// `test.step("then: …")` per then. product_selling_wants_to_archive.spec.ts / _restore.spec.ts are the archive and its
// undo; products.spec.ts keeps the older pass.
//
// The rules behind the thens (docs/business/product/context_decision.md):
//   a-used-product-is-archived-never-deleted   never used → Delete: the row is gone and its code is free again; any
//                                              history — a stock movement, an order line or a restock line — → Delete
//                                              refused, the refusal pointing at Archive (product_delete.go:
//                                              FailedPrecondition "… so it cannot be deleted: archive it instead")
//   the-archive-is-a-page-of-its-own           (technical/frontend/products_decision.md) — Delete is offered on the
//                                              Archived view, and on an archived product's own page: the role ARCHIVES
//                                              the product from its list first, as a person must, then deletes it
//
// Ground (root, from the test runner, once): a warehouse (its fee set, one rack); per role a selling team of its OWN
// (`XDT<1|2><SUFFIX>`) holding that role's person, a shop and an operational account, its return warehouse set. In each
// role's team, made by root:
//   18   G18-<n>   never used — the product the role deletes
//        G18K-<n>  never used, active — the anchor every "not in the list" is read against
//        G18A-<n>  never used, archived by root — the anchor every "not on the archive page" is read against
//   19   G19R-<n>  in a restock (raised, not yet accepted: a restock line only)
//        G19S-<n>  in stock (its restock accepted onto the rack)
//        G19O-<n>  in an order (accepted, then ordered from the shop — the order took the stock out)
//
// How each then is read (the role signed in as itself):
// - given 18 — the WHEN: Archive on its list row (ProductArchive 200), then Delete on its archive-page row and the
//   confirm (ProductDelete 200). Between the two, the same code created again under the role's token answers 409
//   already_exists: an archived product still holds its code, so the delete is what frees it.
//   `product deleted` — the success toast names it; it leaves the archive page (G18A stays); the product list searched
//   `<TEAM>-G18` shows G18K and no row of it; ProductDetail by its id answers 404 not_found; its page by address says
//   it is not found.
//   `its code can be used again` — the role creates a NEW product on the form with the same part: ProductCreate answers
//   200 with the very code, under a new id; no "taken" line; the product list shows that code with the new name.
// - given 19 — the WHEN, per used product: Archive on its list row, then Delete — the restock one and the stock one from
//   the archive page's row, the ordered one from its own (archived) page — and the confirm.
//   `cannot delete, says to archive it instead` — ProductDelete answers 400 failed_precondition, its message ending
//   "archive it instead"; the error toast says Delete failed and "… archive it instead"; the product is still there:
//   its archive-page row (or its page) stands, ProductDetail reads it archived under its code.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-delprod-pass-1";

// The givens' cases, verbatim from catalogue.md — the marking script finds the tests by them.
const C18 = "the product never used";
const C19 = "the product already in a restock, an order or stock";

type Role = { given: string; role: string; key: string; n: number };
const ROLES: readonly Role[] = [
  { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "own", n: 1 },
  { given: "selling:admin", role: "ROLE_SELLING_ADMIN", key: "adm", n: 2 },
];

// Team codes: "XD" + T|W + the role's digit + the 6-digit SUFFIX (≤ 10) — no other spec's codes start "XD".
const teamCode = (r: Role) => `XDT${r.n}${SUFFIX}`;
const WH_CODE = `XDW${SUFFIX}`;
const user = (r: Role) => `e2exd${r.key}${SUFFIX}`;
const CATEGORY = `E2E DeleteProd Cat ${SUFFIX}`;

const PRODUCT_ARCHIVE = "/warehouse.product.v1.ProductService/ProductArchive";
const PRODUCT_DELETE = "/warehouse.product.v1.ProductService/ProductDelete";
const PRODUCT_CREATE = "/warehouse.product.v1.ProductService/ProductCreate";

type Made = { id: string; code: string; name: string; part: string };
type Kind = "restock" | "stock" | "order";
const KINDS: readonly Kind[] = ["restock", "stock", "order"];

const ground = {
  category: "",
  warehouse: "",
  rack: "",
  teams: {} as Record<string, string>,
  shops: {} as Record<string, string>,
  accounts: {} as Record<string, string>,
  // per `${what}-${role.key}`
  products: {} as Record<string, Made>,
};
const at = (what: string, r: Role) => `${what}-${r.key}`;

test.describe.configure({ timeout: 180_000 });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  const team = async (name: string, code: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);

  ground.category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CATEGORY })).category.id);

  ground.warehouse = await team(`E2E DeleteProd Gudang ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 10, minFee: 0 });
  ground.rack = String(
    (await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `xd-${SUFFIX}`, name: "E2E DeleteProd shelf" }))
      .rack.id,
  );

  for (const r of ROLES) {
    const teamId = await team(`E2E DeleteProd Seller ${r.key} ${SUFFIX}`, teamCode(r), "TEAM_TYPE_SELLING");
    ground.teams[r.key] = teamId;
    // An order needs the team's return warehouse set.
    await asRoot("selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", { teamId, warehouseId: ground.warehouse });
    await asRoot("user.v1.UserService/CreateUser", {
      teamId,
      username: user(r),
      password: PASSWORD,
      name: `DeleteProd ${r.given} ${SUFFIX}`,
      role: r.role,
    });
    ground.shops[r.key] = String(
      (
        await asRoot("selling.v1.ShopService/ShopCreate", {
          teamId,
          name: `E2E DeleteProd Shop ${r.key} ${SUFFIX}`,
          shopCode: `XDS${r.n}${SUFFIX}`,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );
    ground.accounts[r.key] = String(
      (
        await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E DeleteProd BCA ${r.key} ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `E2E-XD-${SUFFIX}-${r.n}`,
          openingBalance: 10_000_000,
          openingOn: today(),
        })
      ).account.id,
    );
    await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
      teamId,
      accountId: ground.accounts[r.key],
      operational: true,
    });

    const product = async (part: string, name: string): Promise<Made> => {
      const p = (await asRoot("product.v1.ProductService/ProductCreate", { teamId, productCodePart: part, name, categoryId: ground.category }))
        .product;
      return { id: String(p.id), code: String(p.productCode), name, part };
    };

    // GIVEN 18 — never used: the one deleted, an active anchor, an archived anchor.
    ground.products[at("18", r)] = await product(`G18-${r.n}`, `E2E DeleteProd Mistake ${r.key} ${SUFFIX}`);
    ground.products[at("18K", r)] = await product(`G18K-${r.n}`, `E2E DeleteProd Kept ${r.key} ${SUFFIX}`);
    const archivedAnchor = await product(`G18A-${r.n}`, `E2E DeleteProd Archived ${r.key} ${SUFFIX}`);
    ground.products[at("18A", r)] = archivedAnchor;
    await asRoot("product.v1.ProductService/ProductArchive", { teamId, productId: archivedAnchor.id });

    // GIVEN 19 — used three ways.
    for (const kind of KINDS) {
      const p = await product(`G19${kind[0]!.toUpperCase()}-${r.n}`, `E2E DeleteProd Used ${kind} ${r.key} ${SUFFIX}`);
      ground.products[at(`19-${kind}`, r)] = p;
      await use(r, p, kind);
    }
  }
});

/** Gives the product a history: a restock line (raised only), stock (accepted onto the rack), or an order line. */
async function use(r: Role, p: Made, kind: Kind) {
  const raised = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.teams[r.key],
    warehouseId: ground.warehouse,
    financeAccountId: ground.accounts[r.key],
    items: [{ productId: p.id, productCode: p.code, name: p.name, count: 3, total: 30_000 }],
  });
  if (kind === "restock") return;
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.warehouse,
    requestId: raised.request.id,
    lines: [{ itemId: raised.request.items[0].id, receivedCount: 3, placements: [{ placementId: ground.rack, quantity: 3 }] }],
  });
  if (kind === "stock") return;
  await asRoot("selling.v1.OrderService/OrderCreate", {
    idempotencyKey: `e2e-xd-${SUFFIX}-${r.key}`,
    shipmentChannelId: "1",
    teamId: ground.teams[r.key],
    shopId: ground.shops[r.key],
    warehouseId: ground.warehouse,
    customerName: `E2E DeleteProd Buyer ${r.key} ${SUFFIX}`,
    platformTotal: 50_000,
    platformCreatedAtUnix: Math.floor(Date.now() / 1000),
    orderExternalRefId: `XDO${r.n}-${SUFFIX}`,
    items: [{ productId: p.id, productCode: p.code, name: p.name, quantity: 3 }],
  });
}

/** An RPC as `token` that does not throw — its status and JSON body (a refusal is the answer under test). */
async function send(token: string, method: string, body: unknown) {
  const res = await fetch(`${API_URL}/warehouse.${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: ["Bearer", token].join(" ") },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

const detail = (token: string, r: Role, productId: string) =>
  send(token, "product.v1.ProductService/ProductDetail", { teamId: ground.teams[r.key], productId });

const toast = (page: Page, type: "success" | "error") => page.locator(`[data-scope="toast"][data-part="root"][data-type="${type}"]`);

/** Archive on the role's own list row, searched `term`, with the confirm — the way to the Delete door. */
async function archiveFromList(page: Page, term: string, p: Made, anchor: Made | null) {
  await page.goto(`/products?q=${encodeURIComponent(term)}`);
  await expect(page.getByTestId(`product-row-${p.code}`)).toBeVisible();
  if (anchor) await expect(page.getByTestId(`product-row-${anchor.code}`)).toBeVisible();
  const answered = page.waitForResponse((res) => res.url().endsWith(PRODUCT_ARCHIVE));
  await page.getByTestId(`archive-${p.code}`).click();
  await expect(page.getByRole("alertdialog", { name: "Archive Product" })).toBeVisible();
  await page.getByTestId("confirm-action").click();
  expect((await answered).status()).toBe(200);
  await expect(page.getByTestId(`product-row-${p.code}`)).toHaveCount(0);
}

/** Delete, confirmed in the "Delete Product" dialog; the ProductDelete answer. */
async function confirmDelete(page: Page, p: Made) {
  const dialog = page.getByRole("alertdialog", { name: "Delete Product" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(p.code);
  const answered = page.waitForResponse((res) => res.url().endsWith(PRODUCT_DELETE));
  await page.getByTestId("confirm-action").click();
  const res = await answered;
  return { status: res.status(), body: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

// ── given 18 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling owner · admin wants to remove a product made by mistake (${C18})`, () => {
  for (const r of ROLES) {
    test(`${r.given} delete product (${C18})`, async ({ page }) => {
      const p = ground.products[at("18", r)]!;
      const kept = ground.products[at("18K", r)]!;
      const archivedAnchor = ground.products[at("18A", r)]!;
      const term = `${teamCode(r)}-G18`;
      await signInAs(page, user(r), PASSWORD, ground.teams[r.key]);
      const token = await login(user(r), PASSWORD);

      // The given: never used — it reads active under its code.
      const before = await detail(token, r, p.id);
      expect(before.status).toBe(200);
      expect(String((before.json.product as Record<string, unknown>).productCode)).toBe(p.code);

      // WHEN — delete product. The Delete door is on the archive: Archive on its list row first.
      await archiveFromList(page, term, p, kept);
      // While archived it still holds its code: the same code created again is refused.
      const held = await send(token, "product.v1.ProductService/ProductCreate", {
        teamId: ground.teams[r.key],
        productCodePart: p.part,
        name: `E2E DeleteProd Too Early ${r.key} ${SUFFIX}`,
        categoryId: ground.category,
      });
      expect(held.status, "an archived product's code is still taken").toBe(409);
      expect(String(held.json.code)).toBe("already_exists");

      // Then Delete on its archive-page row, and the confirm.
      await page.goto(`/products/archived?q=${encodeURIComponent(term)}`);
      await expect(page.getByTestId("products-archive-page")).toBeVisible();
      await expect(page.getByTestId(`product-row-${archivedAnchor.code}`)).toBeVisible();
      await expect(page.getByTestId(`product-row-${p.code}`)).toBeVisible();
      await page.getByTestId(`delete-${p.code}`).click();
      const deleted = await confirmDelete(page, p);
      expect(deleted.status).toBe(200);

      await test.step("then: product deleted", async () => {
        await expect.soft(toast(page, "success").filter({ hasText: `"${p.code}" deleted` }), "the success toast").toBeVisible();
        // Gone from the archive page — the other archived product stays.
        await expect.soft(page.getByTestId(`product-row-${p.code}`), "off the archive page").toHaveCount(0);
        await expect.soft(page.getByTestId(`product-row-${archivedAnchor.code}`)).toBeVisible();

        // Not in the product list, beside the active anchor.
        await page.goto(`/products?q=${encodeURIComponent(term)}`);
        await expect(page.getByTestId(`product-row-${kept.code}`)).toBeVisible();
        await expect.soft(page.getByTestId(`product-row-${p.code}`), "not in the product list").toHaveCount(0);

        // By its id: not found.
        const after = await detail(token, r, p.id);
        expect.soft(after.status, "ProductDetail answers 404").toBe(404);
        expect.soft(String(after.json.code)).toBe("not_found");

        // Its page by address says so.
        await page.goto(`/products/${p.id}`);
        await expect.soft(page.getByTestId("product-detail-error"), "its page: not found").toBeVisible();
      });

      await test.step("then: its code can be used again", async () => {
        // A new product on the form with the same part.
        await page.goto("/products");
        await expect(page.getByTestId("products-table").or(page.getByTestId("products-empty"))).toBeVisible();
        await page.getByTestId("open-create-product").first().click();
        await expect(page.getByTestId("product-edit-page")).toBeVisible();
        await expect(page.getByTestId("product-edit-sku-prefix")).toHaveText(`${teamCode(r)}-`);
        const again = `E2E DeleteProd Again ${r.key} ${SUFFIX}`;
        await page.getByTestId("product-edit-sku").fill(p.part);
        await page.getByTestId("product-edit-name").fill(again);
        await page.getByTestId("category-select").click();
        await page.getByTestId(`category-node-${CATEGORY}`).click();
        await expect(page.getByTestId("category-select")).toContainText(CATEGORY);

        const answered = page.waitForResponse((res) => res.url().endsWith(PRODUCT_CREATE));
        await expect(page.getByTestId("product-edit-save")).toBeEnabled();
        await page.getByTestId("product-edit-save").click();
        const res = await answered;
        expect.soft(res.status(), "ProductCreate answers 200").toBe(200);
        const made = ((await res.json().catch(() => ({}))) as { product?: { id?: string; productCode?: string } }).product ?? {};
        expect.soft(String(made.productCode), "the very code").toBe(p.code);
        expect.soft(String(made.id ?? ""), "a new product").not.toBe(p.id);
        expect.soft(String(made.id ?? ""), "a new product").not.toBe("");
        await expect.soft(page.getByTestId("product-edit-sku-taken"), "no taken line").toHaveCount(0);

        // In the product list under that code, with the new name.
        await page.goto(`/products?q=${encodeURIComponent(term)}`);
        await expect(page.getByTestId(`product-row-${kept.code}`)).toBeVisible();
        await expect.soft(page.getByTestId(`product-row-${p.code}`), "listed under the code").toBeVisible();
        await expect.soft(page.getByTestId(`product-row-${p.code}`)).toContainText(again);
      });
    });
  }
});

// ── given 19 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling owner · admin wants to remove a product made by mistake (${C19})`, () => {
  for (const r of ROLES) {
    test(`${r.given} delete product (${C19})`, async ({ page }) => {
      const term = `${teamCode(r)}-G19`;
      await signInAs(page, user(r), PASSWORD, ground.teams[r.key]);
      const token = await login(user(r), PASSWORD);

      // The way to the Delete door: each used product archived from the role's own list.
      for (const kind of KINDS) await archiveFromList(page, term, ground.products[at(`19-${kind}`, r)]!, null);

      // WHEN — delete product, per used product; what the server and the screen answered is kept for the then.
      const tried: Record<string, { status: number; body: Record<string, unknown>; said: string; stayed: boolean }> = {};
      for (const kind of KINDS) {
        const p = ground.products[at(`19-${kind}`, r)]!;
        if (kind === "order") {
          // The ordered one from its own (archived) page.
          await page.goto(`/products/${p.id}`);
          await expect(page.getByTestId("product-detail-archived")).toBeVisible();
          await page.getByTestId("product-detail-delete").click();
        } else {
          // The restock one and the stock one from their archive-page row.
          await page.goto(`/products/archived?q=${encodeURIComponent(term)}`);
          await expect(page.getByTestId("products-archive-page")).toBeVisible();
          await expect(page.getByTestId(`product-row-${p.code}`)).toBeVisible();
          await page.getByTestId(`delete-${p.code}`).click();
        }
        const answer = await confirmDelete(page, p);
        const error = toast(page, "error");
        const shown = await expect(error)
          .toBeVisible()
          .then(
            () => true,
            () => false,
          );
        const said = shown ? await error.first().innerText() : "";
        const stayed =
          kind === "order"
            ? await expect(page.getByTestId("product-detail-archived"))
                .toBeVisible({ timeout: 2_000 })
                .then(
                  () => page.url().endsWith(`/products/${p.id}`),
                  () => false,
                )
            : await expect(page.getByTestId(`product-row-${p.code}`))
                .toBeVisible({ timeout: 2_000 })
                .then(
                  () => true,
                  () => false,
                );
        tried[kind] = { ...answer, said, stayed };
      }

      await test.step("then: cannot delete, says to archive it instead", async () => {
        for (const kind of KINDS) {
          const p = ground.products[at(`19-${kind}`, r)]!;
          const t = tried[kind]!;
          expect.soft(t.status, `${kind}: ProductDelete refused`).toBe(400);
          expect.soft(String(t.body.code), `${kind}: failed_precondition`).toBe("failed_precondition");
          expect.soft(String(t.body.message), `${kind}: the server points at Archive`).toMatch(/archive it instead/);
          expect.soft(t.said, `${kind}: the toast says Delete failed`).toContain("Delete failed");
          expect.soft(t.said, `${kind}: the toast says to archive it instead`).toMatch(/archive it instead/);
          expect.soft(t.stayed, `${kind}: still on the screen it was deleted from`).toBe(true);
          // Still there, archived, under its code.
          const still = await detail(token, r, p.id);
          expect.soft(still.status, `${kind}: ProductDetail still resolves`).toBe(200);
          const product = (still.json.product ?? {}) as Record<string, unknown>;
          expect.soft(Boolean(product.archived), `${kind}: still archived`).toBe(true);
          expect.soft(String(product.productCode), `${kind}: under its code`).toBe(p.code);
        }
      });
    });
  }
});
