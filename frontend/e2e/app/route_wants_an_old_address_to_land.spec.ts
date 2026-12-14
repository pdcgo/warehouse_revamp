import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";

// AN OLD ADDRESS LANDS ON ITS PATH NOW — regression spec, no acceptance row. Business rules
// (docs/technical/frontend/context_decision.md, hfrada's a1c33f44 merged by #389, 2026-12-12):
//
//   the-routes-are-back-under-inventories — every path is back where it was before 2026-12-05 (/inventories/restock,
//     transfer, custom-shipments, returns, opname/sessions, found-stock, suppliers; /orders, /order-drafts,
//     /warehouse-orders; /products for every team), and every address of 12-05 … 12-11 (/inbound, /outbound,
//     /adjustment, /suppliers, a warehouse's /inventories/products) lands on the same screen at its path now, its tail
//     and search kept (a loader redirect); the older redirects (/inventories/picking, /inventories/opname) point at the
//     paths of now;
//   the-warehouses-transfers-are-one-line-with-two-tabs — /inbound/transfer was a selling team's Transfer Stok AND a
//     warehouse's Transfer Masuk, so it lands by the team: a selling team on /inventories/transfer, a warehouse on its
//     Masuk tab, /inventories/transfer?direction=incoming; /outbound/transfer is a warehouse's Keluar tab, the path.
//   (Reverses this spec's earlier rules a-route-follows-its-menu-group and
//   an-order-and-a-warehouses-product-follow-their-group-too, which sent the old addresses the other way.)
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
  ["/outbound/orders", "/orders", ""],
  ["/outbound/orders/new", "/orders/new", ""],
  ["/outbound/order-drafts", "/order-drafts", ""],
  ["/inbound/restock", "/inventories/restock", ""],
  ["/inbound/restock/new", "/inventories/restock/new", ""],
  // a selling team's transfers: the list, no direction
  ["/inbound/transfer", "/inventories/transfer", ""],
  ["/inbound/transfer/new", "/inventories/transfer/new", ""],
  ["/outbound/custom-shipments", "/inventories/custom-shipments", ""],
  ["/suppliers", "/inventories/suppliers", ""],
  ["/suppliers/discover", "/inventories/suppliers/discover", ""],
  ["/suppliers/report", "/inventories/suppliers/report", ""],
  // a warehouse's Produk address of those days lands a selling team on /products too — every team's
  ["/inventories/products", "/products", ""],
];

const WAREHOUSE: Case[] = [
  ["/outbound/warehouse-orders", "/warehouse-orders", ""],
  ["/outbound/warehouse-orders/pick", "/warehouse-orders/pick", ""],
  // an older one (Inventories ▸ Picking) points at the path of now
  ["/inventories/picking", "/warehouse-orders", ""],
  ["/inbound/restock", "/inventories/restock", ""],
  ["/inbound/returns", "/inventories/returns", ""],
  // Transfer Keluar's address is the Keluar tab, the path; Transfer Masuk's is the Masuk tab
  ["/outbound/transfer", "/inventories/transfer", ""],
  ["/inbound/transfer", "/inventories/transfer", "?direction=incoming"],
  ["/outbound/custom-shipments", "/inventories/custom-shipments", ""],
  ["/adjustment/opname", "/inventories/opname/sessions", ""],
  ["/adjustment/opname/sessions", "/inventories/opname/sessions", ""],
  // an older one (the retired one-rack count) points at the counts of now
  ["/inventories/opname", "/inventories/opname/sessions", ""],
  ["/adjustment/found-stock", "/inventories/found-stock", ""],
  // a warehouse's Produk is /products again, as every team's; its reprint page with it
  ["/inventories/products", "/products", ""],
  ["/inventories/products/reprint-labels", "/products/reprint-labels", ""],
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

test.describe("regression: an old address lands on its path now (the-routes-are-back-under-inventories)", () => {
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

  test("selling team — every 12-05 address of its screens lands on its path now", async ({ page }) => {
    await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
    await useTeam(page, ground.seller);
    for (const c of SELLING) {
      await test.step(`regression: ${c[0]} → ${c[1]}`, async () => {
        await lands(page, c);
      });
    }
  });

  test("warehouse — every 12-05 address of its screens lands on its path now, the incoming transfers on the Masuk tab", async ({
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

  test("the search rides along — an old address's query is kept on its path now", async ({ page }) => {
    await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
    await useTeam(page, ground.seller);
    await test.step("regression: /suppliers?e2e=kept → /inventories/suppliers?e2e=kept", async () => {
      await lands(page, ["/suppliers?e2e=kept", "/inventories/suppliers", "?e2e=kept"]);
    });
    await test.step("regression: /outbound/order-drafts?e2e=kept → /order-drafts?e2e=kept", async () => {
      await lands(page, ["/outbound/order-drafts?e2e=kept", "/order-drafts", "?e2e=kept"]);
    });
    // A warehouse's /inbound/transfer keeps its search and gains the Masuk tab's direction.
    await useTeam(page, ground.warehouse);
    await test.step("regression: a warehouse's /inbound/transfer?e2e=kept → /inventories/transfer?e2e=kept&direction=incoming", async () => {
      await lands(page, ["/inbound/transfer?e2e=kept", "/inventories/transfer", "?e2e=kept&direction=incoming"]);
    });
  });
});
