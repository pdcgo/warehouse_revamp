import { expect, test } from "@playwright/test";
import { statSync } from "node:fs";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { login, orderGround, placeOrderByApi } from "../shared/order_ground";

// THE LIST AS A FILE (one-export-is-the-list-as-a-file) — the whole chain on a real server: the stream, the file stored
// in document_service as the person exporting, and the expiring link the browser downloads. Read from the ROOT team,
// whose list holds every team's orders, one of them this spec's own — the file is asked for, not its rows. Split out of
// orders.spec.ts (#163).

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  const g = await orderGround(page, "EX");
  await placeOrderByApi(page, g, g.customer, `250815EX${g.suffix}`);
  await page.close();
});

test("Export: the order list downloads as an .xlsx file", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await page.goto("/outbound/orders");
  await expect(page.getByTestId("orders-export")).toBeVisible();

  const downloading = page.waitForEvent("download");
  await page.getByTestId("orders-export").click();
  const download = await downloading;

  // The file's OWN name, not its storage key (a-download-keeps-its-files-name): the link is on another origin, where a
  // browser ignores the anchor's `download` name, so the name comes from the storage's Content-Disposition.
  expect(download.suggestedFilename()).toMatch(/^orders-.*\.xlsx$/);

  const path = await download.path();
  expect(statSync(path).size).toBeGreaterThan(0);

  await expect(page.getByText("Export ready — the file is downloading")).toBeVisible();
});
