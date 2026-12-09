import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";

// AN OLD ADDRESS LANDS ON ITS NEW ONE — regression spec, no acceptance row. Business rules
// (docs/technical/frontend/context_decision.md, hfrada's 8fa28d5f merged 2026-12-08):
//
//   a-route-follows-its-menu-group — every screen's path starts with its menu group's: Barang Masuk under /inbound,
//     Barang Keluar under /outbound, Penyesuaian & Audit under /adjustment, Pemasok under /suppliers — and every OLD
//     address (a bookmark, a link in a message, the history) lands on the same screen at its new one, its search kept;
//   an-order-and-a-warehouses-product-follow-their-group-too — the orders under /outbound, a warehouse's Produk under
//     /inventories/products, a selling team's Produk still /products; each products path lands the other team type on
//     its own;
//   a-warehouses-incoming-transfers-are-their-own-line — the old /inventories/transfer is a selling team's Transfer Stok
//     (/inbound) and a warehouse's Transfer Keluar (/outbound); its old ?direction=incoming is Transfer Masuk (/inbound).
//
// Each case opens the OLD address by typing it, as a bookmark does, and reads where the browser ends up — the path, and
// the search where the case carries one. The screen itself is each area's own spec's.

const SUFFIX = Date.now().toString().slice(-6);

async function rpc<T = Record<string, unknown>>(page: Page, method: string, body: unknown): Promise<T> {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ?? window.localStorage.getItem("warehouse_revamp.token");
      const res = await fetch(`${apiUrl}/warehouse.${m as string}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(b),
      });
      if (!res.ok) throw new Error(`${m as string}: ${res.status} ${await res.text()}`);

      return res.json();
    },
    [method, body, API_URL] as const,
  ) as Promise<T>;
}

async function useTeam(page: Page, teamId: string) {
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

const ground = { seller: "", warehouse: "" };

/** [old address, the path it must land on, the search it must keep ("" = none)] */
type Case = [string, string, string];

const SELLING: Case[] = [
  ["/orders", "/outbound/orders", ""],
  ["/orders/new", "/outbound/orders/new", ""],
  ["/order-drafts", "/outbound/order-drafts", ""],
  ["/inventories/restock", "/inbound/restock", ""],
  ["/inventories/restock/new", "/inbound/restock/new", ""],
  ["/inventories/transfer", "/inbound/transfer", ""],
  ["/inventories/transfer/new", "/inbound/transfer/new", ""],
  ["/inventories/custom-shipments", "/outbound/custom-shipments", ""],
  ["/inventories/suppliers", "/suppliers", ""],
  ["/inventories/suppliers/discover", "/suppliers/discover", ""],
  ["/inventories/suppliers/report", "/suppliers/report", ""],
  // a warehouse's Produk address lands a selling team on its own catalogue
  ["/inventories/products", "/products", ""],
];

const WAREHOUSE: Case[] = [
  ["/warehouse-orders", "/outbound/warehouse-orders", ""],
  ["/warehouse-orders/pick", "/outbound/warehouse-orders/pick", ""],
  ["/inventories/picking", "/outbound/warehouse-orders", ""],
  ["/inventories/restock", "/inbound/restock", ""],
  ["/inventories/returns", "/inbound/returns", ""],
  ["/inventories/transfer", "/outbound/transfer", ""],
  ["/inventories/transfer?direction=incoming", "/inbound/transfer", ""],
  ["/inventories/transfer/incoming", "/inbound/transfer", ""],
  ["/inventories/custom-shipments", "/outbound/custom-shipments", ""],
  ["/inventories/opname", "/adjustment/opname/sessions", ""],
  ["/inventories/opname/sessions", "/adjustment/opname/sessions", ""],
  ["/inventories/found-stock", "/adjustment/found-stock", ""],
  // a selling team's Produk address lands a warehouse on its own, under Inventaris
  ["/products", "/inventories/products", ""],
  ["/products/reprint-labels", "/inventories/products/reprint-labels", ""],
];

async function lands(page: Page, [from, to, search]: Case) {
  await page.goto(from);
  await expect
    .poll(() => new URL(page.url()).pathname, { message: `${from} must land on ${to}`, timeout: 15_000 })
    .toBe(to);
  if (search) {
    expect(new URL(page.url()).search, `${from} must keep its search`).toBe(search);
  }
}

test.describe.configure({ mode: "serial" });

test.describe("regression: an old address lands on its new one (a-route-follows-its-menu-group)", () => {
  test.beforeAll(async ({ browser }) => {
    const page = await browser.newPage();
    await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
    const team = async (name: string, teamCode: string, type: string) =>
      String(
        (
          await rpc<{ team: { id: string } }>(page, "team.v1.TeamService/TeamCreate", {
            name,
            teamCode,
            type,
            ownerUserId: ROOT_USER_ID,
          })
        ).team.id,
      );
    ground.seller = await team(`E2E Old Address Seller ${SUFFIX}`, `RTQ${SUFFIX}`, "TEAM_TYPE_SELLING");
    ground.warehouse = await team(`E2E Old Address WH ${SUFFIX}`, `RTK${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
    await page.close();
  });

  test("selling team — every old address of its screens lands under its menu group's path", async ({ page }) => {
    await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
    await useTeam(page, ground.seller);
    for (const c of SELLING) {
      await test.step(`regression: ${c[0]} → ${c[1]}`, async () => {
        await lands(page, c);
      });
    }
  });

  test("warehouse — every old address of its screens lands under its menu group's path, the transfer by its side", async ({
    page,
  }) => {
    await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
    await useTeam(page, ground.warehouse);
    for (const c of WAREHOUSE) {
      await test.step(`regression: ${c[0]} → ${c[1]}`, async () => {
        await lands(page, c);
      });
    }
  });

  test("the search rides along — an old address's query is kept on the new one", async ({ page }) => {
    await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
    await useTeam(page, ground.seller);
    await test.step("regression: /inventories/suppliers?e2e=kept → /suppliers?e2e=kept", async () => {
      await lands(page, ["/inventories/suppliers?e2e=kept", "/suppliers", "?e2e=kept"]);
    });
    await test.step("regression: /order-drafts?e2e=kept → /outbound/order-drafts?e2e=kept", async () => {
      await lands(page, ["/order-drafts?e2e=kept", "/outbound/order-drafts", "?e2e=kept"]);
    });
  });
});
