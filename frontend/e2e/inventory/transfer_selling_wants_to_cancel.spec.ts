import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, login, rupiah, signInAs, today } from "../shared/metric_ground";

// selling:all wants to call a transfer off — the checks behind docs/acceptances/inventory/warehouse_transfer.md,
// section *create*, givens 9–10 (when *cancel transfer*). The givens name selling:all; each runs as ONE sample role,
// selling:owner (decision e2e-tests-one-role, #445 realign — who may act is the Go acceptance tests' job), signed in as
// a person of that role in ONE selling team, cancelling as a person does:
// the transfer's page › Cancel Transfer › the reason › Cancel Transfer.
// transfer_selling_wants_to_create.spec.ts / _edit_cost.spec.ts are the acceptances of the transfer's earlier acts;
// transfer_wants_to_move_stock.spec.ts its end-to-end regression.
//
// Business rules (docs/business/inventory/warehouse_transfer_decision.md):
// - the-selling-team-cancels-and-sets-lost — the selling team cancels, never a warehouse; the cancel rolls the
//   `transfer_out` back, so the units are back on A's book.
// - cancel-before-processed-lost-only-in-transit — a cancel only from `created`; from `process` on it is refused.
// - the-shipping-expense-reaches-the-account-by-event — a cancel's event returns whatever was posted for the trip:
//   financial_account's listener posts it back INTO the paying account as an `expense` row naming the transfer
//   (*Warehouse transfer #N shipping cancelled — money returned*), so the money then is POLLED.
// - every-transfer-status-change-is-logged — the cancel is a step of the transfer's trail, carrying the reason typed.
//
// GROUND (beforeAll, as root, through the API from the test runner): a selling team S with a person per role and an
// operational account paying the restocks; warehouses A and B; per role a product of S's with 5 on A's rack (given 9's
// Ready), and one shared product with 30 on A's rack for given 10's transfers.
//   9   per role a BCA of its own opened today at Rp 1.000.000 and a transfer of 2 of its product A → B, still created,
//       carrying a Rp 20.000 shipping cost paid from that BCA (read landed: BCA Rp 980.000, Ready at A 3). The role
//       cancels it with a reason of its own.
//       then: status cancelled — the page's status Cancelled with no action left; the role's own
//             WarehouseTransferDetail.
//       then: ready stock of 1 product back at warehouse A — Products under A's lens, Ready 3 → 5.
//       then: shipping cost back into BCA — the account page Rp 980.000 → Rp 1.000.000, one *… shipping cancelled —
//             money returned* row, type Expense, +Rp 20.000.
//       then: reason recorded in transfer timeline — the trail's cancel step: Created → Cancelled, the reason as typed,
//             the role's person as who did it.
//   10  per role a transfer of 1 unit A → B processed by A (status process), and beside it a transfer still created as
//       the positive control (its page and its row DO offer Cancel Transfer).
//       then: cancel not offered — the process transfer's page shows Edit Cost but no Cancel Transfer, its row's menu
//             on Transfers has no Cancel Transfer, and the cancel sent anyway under the role's token is refused, the
//             transfer still in process.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-transfer-cancel-1";

const GIVEN = "selling:all wants to call a transfer off";
const WHEN = "cancel transfer";
const C9 = "status: created · 1 product · shipping cost paid from BCA · reason";
const C10 = "status: process";

// ONE sample role (decision e2e-tests-one-role, #445 realign) — who may act is the Go acceptance tests' job.
const SELLING = [{ given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "o" }] as const;
type Role = (typeof SELLING)[number];

const SHIPPING = 20_000;
const BCA_OPENING = 1_000_000;
const G9_STOCK = { count: 5, total: 50_000 };
const G9_SENT = 2;
const G10_STOCK = { count: 30, total: 300_000 };

const WH = {
  a: { name: `E2E Transfer Cancel A ${SUFFIX}`, code: `XKWA${SUFFIX}` },
  b: { name: `E2E Transfer Cancel B ${SUFFIX}`, code: `XKWB${SUFFIX}` },
};
const RACK_A = `xk-a-${SUFFIX}`;
const username = (r: Role) => `xtk${r.key}${SUFFIX}`;
const personName = (r: Role) => `Transfer Cancel ${r.key} ${SUFFIX}`;
const bcaName = (r: Role) => `E2E BCA transfer cancel ${r.key} ${SUFFIX}`;
const reasonOf = (r: Role) => `Salah gudang tujuan ${r.key} ${SUFFIX}`;

interface Product {
  id: string;
  code: string;
  name: string;
}

interface RoleGround {
  product: Product;
  bca: string;
  t9: string;
  t10: string;
  control: string;
}

const ground = {
  seller: "",
  whA: "",
  whB: "",
  rackA: "",
  restockAccount: "",
  category: "",
  shared: { id: "", code: "", name: "" } as Product,
  r: {} as Record<string, RoleGround>,
};

// A call that may be refused — its status and JSON, never a throw.
async function send(token: string, method: string, body: unknown) {
  const res = await fetch(`${API_URL}/warehouse.${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> };
}

async function team(name: string, code: string, type: string): Promise<string> {
  return String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);
}

async function account(name: string, number: string, opening: number): Promise<string> {
  return String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.seller,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name,
        holderName: "E2E",
        accountNumber: number,
        openingBalance: opening,
        openingOn: today(),
      })
    ).account.id,
  );
}

async function product(tag: string): Promise<Product> {
  const name = `Kaos Batal ${tag} ${SUFFIX}`;
  const made = (
    await asRoot("product.v1.ProductService/ProductCreate", {
      teamId: ground.seller,
      productCodePart: `K${tag}${SUFFIX}`,
      name,
      categoryId: ground.category,
    })
  ).product;

  return { id: String(made.id), code: made.productCode, name };
}

const T = "inventory.v1.WarehouseTransferService/";

// One transfer A → B opened by the team (status created) — its id.
async function created(p: Product, count: number, cost = 0, accountId = ""): Promise<string> {
  const made = await asRoot(`${T}WarehouseTransferCreate`, {
    teamId: ground.seller,
    fromWarehouseId: ground.whA,
    toWarehouseId: ground.whB,
    lines: [{ productId: p.id, count: String(count) }],
    ...(cost > 0 ? { shipmentCost: cost, financeAccountId: accountId } : {}),
  });

  return String(made.transfer.id);
}

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(240_000);

  ground.seller = await team(`E2E Transfer Cancel Seller ${SUFFIX}`, `XKSL${SUFFIX}`, "TEAM_TYPE_SELLING");
  for (const r of SELLING) {
    await asRoot("user.v1.UserService/CreateUser", {
      teamId: ground.seller,
      username: username(r),
      password: PASSWORD,
      name: personName(r),
      role: r.role,
    });
  }
  ground.whA = await team(WH.a.name, WH.a.code, "TEAM_TYPE_WAREHOUSE");
  ground.whB = await team(WH.b.name, WH.b.code, "TEAM_TYPE_WAREHOUSE");
  ground.rackA = String((await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.whA, code: RACK_A, name: RACK_A })).rack.id);
  ground.category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E Transfer Cancel ${SUFFIX}` })).category.id);

  // The account that pays the restock — any active account pays (any-active-account-pays), never one a then reads.
  ground.restockAccount = await account(`E2E transfer cancel restock ${SUFFIX}`, `E2E-XTK-R-${SUFFIX}`, 10_000_000);

  const products: Record<string, Product> = {};
  for (const r of SELLING) products[r.key] = await product(`9${r.key.toUpperCase()}`);
  ground.shared = await product("10");

  // One restock onto A's rack: 5 of each role's given-9 product, 30 of the shared given-10 product.
  const lines = [...SELLING.map((r) => ({ p: products[r.key]!, ...G9_STOCK })), { p: ground.shared, ...G10_STOCK }];
  const restock = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.seller,
    warehouseId: ground.whA,
    financeAccountId: ground.restockAccount,
    items: lines.map((l) => ({ productId: l.p.id, productCode: l.p.code, name: l.p.name, count: l.count, total: l.total })),
  });
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.whA,
    requestId: restock.request.id,
    lines: (restock.request.items as { id: string; count: string }[]).map((i) => ({
      itemId: i.id,
      receivedCount: i.count,
      placements: [{ placementId: ground.rackA, quantity: i.count }],
    })),
  });

  for (const r of SELLING) {
    // Any ACTIVE account pays a transfer's shipping (a-transfers-shipping-is-paid-from-any-active-account).
    const bca = await account(bcaName(r), `E2E-XTK-B${r.key}-${SUFFIX}`, BCA_OPENING);
    const t9 = await created(products[r.key]!, G9_SENT, SHIPPING, bca);
    const t10 = await created(ground.shared, 1);
    await asRoot(`${T}WarehouseTransferProcess`, { teamId: ground.whA, transferId: t10 });
    const control = await created(ground.shared, 1);

    ground.r[r.key] = { product: products[r.key]!, bca, t9, t10, control };
  }
});

// ── the screens ─────────────────────────────────────────────────────────────────────────────────────────────────────

async function openTransfer(page: Page, transfer: string, status: string) {
  await page.goto(`/inventories/transfer/${transfer}`);
  await expect(page.getByTestId("transfer-detail-page")).toBeVisible();
  await expect(page.getByTestId("transfer-detail-title")).toContainText(`#${transfer}`);
  await expect(page.getByTestId("transfer-detail-status")).toHaveText(status);
}

// Cancel Transfer on the transfer's page — the reason typed, then the dialog's Cancel Transfer. It must cancel.
async function cancel(page: Page, transfer: string, reason: string) {
  await page.getByTestId(`transfer-action-cancel-${transfer}`).click();
  const dialog = page.getByRole("alertdialog", { name: `Cancel Transfer #${transfer}` });
  await expect(dialog).toBeVisible();
  await dialog.getByTestId("transfer-cancel-reason").fill(reason);
  const confirm = dialog.getByTestId("confirm-action");
  await expect(confirm).toBeEnabled();
  const answer = page.waitForResponse((res) => res.url().includes(`${T}WarehouseTransferCancel`));
  await confirm.click();
  const res = await answer;
  expect(res.ok(), `WarehouseTransferCancel: ${res.status()}`).toBe(true);
  await expect(dialog).toBeHidden();
}

// The product's Ready cell on Products under a warehouse's lens — the column found by its header, not by position.
async function readyCell(page: Page, warehouse: string, code: string): Promise<Locator> {
  await page.goto(`/products?warehouse=${warehouse}`);
  const row = page.getByTestId(`product-row-${code}`);
  await expect(row).toBeVisible();
  const headers = (await page.getByTestId("products-table").getByRole("columnheader").allInnerTexts()).map((h) => h.trim());
  const i = headers.findIndex((h) => /^Ready/.test(h));
  expect(i, `a Ready column among ${JSON.stringify(headers)}`).toBeGreaterThanOrEqual(0);

  return row.getByRole("cell").nth(i);
}

// An account's balance on its page, re-read until the listener's rows land.
async function balance(page: Page, accountId: string, want: number) {
  await expect(async () => {
    await page.goto(`/financial-accounts/${accountId}`);
    await expect(page.getByTestId("account-detail-balance")).toHaveText(rupiah(want), { timeout: 3_000 });
  }).toPass({ timeout: 45_000 });
}

// The account page's row naming the transfer's shipping with exactly these words (the page must be open on the
// account) — exact, since the descriptions are prefixes of each other (*… shipping*, *… shipping cancelled …*).
async function shippingRow(page: Page, transfer: string, words: string, change: RegExp) {
  const description = page.getByText(`Warehouse transfer #${transfer} shipping${words}`, { exact: true });
  const row = page.locator('[data-testid^="account-log-row-"]').filter({ has: description });
  await expect(row).toHaveCount(1);
  const cells = row.locator("td");
  await expect(cells.nth(1)).toHaveText("Expense");
  await expect(cells.nth(3)).toHaveText(change);
}

const minus = (n: number) => new RegExp(`^[−-]\\s?${rupiah(n).replace(/\./g, "\\.").replace(" ", "\\s?")}$`);
const plus = (n: number) => new RegExp(`^\\+\\s?${rupiah(n).replace(/\./g, "\\.").replace(" ", "\\s?")}$`);

async function detail(r: Role, transfer: string) {
  const res = await send(await login(username(r), PASSWORD), `${T}WarehouseTransferDetail`, { teamId: ground.seller, transferId: transfer });
  expect(res.status, JSON.stringify(res.json)).toBe(200);

  return res.json.transfer as Record<string, any>;
}

// ── 9 · created, paid from BCA, a reason ────────────────────────────────────────────────────────────────────────────

test.describe(`${GIVEN} (${C9})`, () => {
  for (const r of SELLING) {
    test(`${r.given} ${WHEN} (${C9})`, async ({ page }) => {
      const g = ground.r[r.key]!;
      await signInAs(page, username(r), PASSWORD, ground.seller);

      // The given: the create's Rp 20.000 has left the BCA; 2 of the 5 have left A's book; the transfer is created and
      // says what it costs and who pays.
      await balance(page, g.bca, BCA_OPENING - SHIPPING);
      await expect(await readyCell(page, ground.whA, g.product.code)).toHaveText(new RegExp(`^${G9_STOCK.count - G9_SENT} pcs`));
      await openTransfer(page, g.t9, "Created");
      await expect(page.getByTestId("transfer-detail-shipping-cost")).toContainText(rupiah(SHIPPING));
      await expect(page.getByTestId("transfer-detail-account")).toContainText(bcaName(r));

      // THE WHEN — Cancel Transfer, with the role's own reason.
      await cancel(page, g.t9, reasonOf(r));

      await test.step("then: status cancelled", async () => {
        await expect(page.getByTestId("transfer-detail-status")).toHaveText("Cancelled");
        // Cancelled offers nothing more (SellingTransferActions: accepted · cancelled → nothing).
        await expect(page.locator('[data-testid^="transfer-action-"]')).toHaveCount(0);
        const t = await detail(r, g.t9);
        expect(t.status).toBe("WAREHOUSE_TRANSFER_STATUS_CANCELLED");
      });

      await test.step("then: ready stock of 1 product back at warehouse A", async () => {
        // The out-leg rolled back: all 5 on A's book again.
        await expect(await readyCell(page, ground.whA, g.product.code)).toHaveText(new RegExp(`^${G9_STOCK.count} pcs`));
      });

      await test.step("regression: nothing of it in transit any more", async () => {
        // A cancelled transfer holds no units (the-transfer-is-where-goods-in-transit-are counts created → lost only).
        await page.goto("/products");
        await expect(page.getByTestId(`product-row-${g.product.code}`)).toBeVisible();
        const transit = page.getByTestId(`in-transit-${g.product.code}`);
        if ((await transit.count()) > 0) await expect(transit).not.toHaveText(/[1-9]/);
      });

      await test.step("then: shipping cost back into BCA", async () => {
        await balance(page, g.bca, BCA_OPENING);
        await shippingRow(page, g.t9, " cancelled — money returned", plus(SHIPPING));
        await shippingRow(page, g.t9, "", minus(SHIPPING)); // the create's own row, exactly once — never undone by deleting it
      });

      await test.step("then: reason recorded in transfer timeline", async () => {
        const t = await detail(r, g.t9);
        const log = (t.logs as Record<string, any>[]).find((l) => l.toStatus === "WAREHOUSE_TRANSFER_STATUS_CANCELLED");
        expect(log, JSON.stringify(t.logs)).toBeTruthy();
        expect(log!.description).toBe(reasonOf(r));

        await openTransfer(page, g.t9, "Cancelled");
        const step = page.getByTestId(`transfer-timeline-${log!.id}`);
        await expect(step).toBeVisible();
        await expect(step).toHaveAttribute("data-kind", "status");
        await expect(step.getByTestId(`transfer-timeline-${log!.id}-move`)).toContainText("Created");
        await expect(step.getByTestId(`transfer-timeline-${log!.id}-move`)).toContainText("Cancelled");
        await expect(step.getByTestId(`transfer-timeline-${log!.id}-description`)).toHaveText(reasonOf(r));
        await expect(step.getByTestId(`transfer-timeline-${log!.id}-by`)).toContainText(personName(r));
      });
    });
  }
});

// ── 10 · process ────────────────────────────────────────────────────────────────────────────────────────────────────

test.describe(`${GIVEN} (${C10})`, () => {
  for (const r of SELLING) {
    test(`${r.given} ${WHEN} (${C10})`, async ({ page }) => {
      const g = ground.r[r.key]!;
      await signInAs(page, username(r), PASSWORD, ground.seller);

      // Positive control: a transfer still created offers Cancel Transfer to this role.
      await openTransfer(page, g.control, "Created");
      await expect(page.getByTestId(`transfer-action-cancel-${g.control}`)).toBeVisible();

      // THE WHEN — the role opens the transfer A has confirmed, to call it off.
      // the-transfers-are-picked-on-the-orders-page: status `process` reads "Processed" (Selesai Diproses) — it read "Process".
      await openTransfer(page, g.t10, "Processed");

      await test.step("then: cancel not offered", async () => {
        // The page still offers what process allows (Edit Cost), and no Cancel Transfer.
        await expect(page.getByTestId(`transfer-action-edit-cost-${g.t10}`)).toBeVisible();
        await expect(page.getByTestId(`transfer-action-cancel-${g.t10}`)).toHaveCount(0);

        // The list: the created row's menu has Cancel Transfer, the process row's has only Edit Cost.
        await page.goto("/inventories/transfer");
        await expect(page.getByTestId(`transfer-row-${g.t10}`)).toBeVisible();
        await page.getByTestId(`transfer-actions-${g.control}`).click();
        await expect(page.getByTestId(`transfer-action-cancel-${g.control}`)).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByTestId(`transfer-action-cancel-${g.control}`)).toBeHidden();
        await page.getByTestId(`transfer-actions-${g.t10}`).click();
        await expect(page.getByTestId(`transfer-action-edit-cost-${g.t10}`)).toBeVisible();
        await expect(page.getByTestId(`transfer-action-cancel-${g.t10}`)).toHaveCount(0);
        await page.keyboard.press("Escape");

        // The cancel sent anyway, as the role: refused, and the transfer stays in process.
        const res = await send(await login(username(r), PASSWORD), `${T}WarehouseTransferCancel`, {
          teamId: ground.seller,
          transferId: g.t10,
          description: `Sent anyway ${r.key} ${SUFFIX}`,
        });
        expect(res.status, JSON.stringify(res.json)).not.toBe(200);
        const t = await detail(r, g.t10);
        expect(t.status).toBe("WAREHOUSE_TRANSFER_STATUS_PROCESS");
      });
    });
  }
});
