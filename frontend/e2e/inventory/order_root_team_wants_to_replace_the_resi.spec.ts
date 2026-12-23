import { expect, test } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { login, orderGround, placeOrderWithLabel, type OrderGround } from "../shared/order_ground";

// EDIT RESI (the-seller-edits-the-resi-until-handover), from the ROOT team's order list, on a PENDING order of the
// spec's own placed with its label: the number changes, the file stays, and the order's notes say both values. Split
// out of orders.spec.ts (#163).

let g: OrderGround;
let tracking = "";

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  g = await orderGround(page, "RS");
  tracking = `JX9${g.suffix}Q4`;
  await placeOrderWithLabel(page, g, g.customer, `250815RS${g.suffix}`, tracking);
  await page.close();
});

test("Edit Resi: the seller replaces the tracking number while the parcel is in the building", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  const replaced = `${tracking}B`;

  await page.goto("/orders");
  await page.getByTestId("orders-search").fill(tracking);
  const row = page.getByTestId(/^order-row-/).first();
  await expect(row).toContainText(tracking);
  const orderId = (await row.getAttribute("data-testid"))!.replace("order-row-", "");

  await page.getByTestId(`order-actions-${orderId}`).click();
  await page.getByTestId(`order-editReceipt-${orderId}`).click();

  const dialog = page.getByTestId("edit-receipt-dialog");
  await expect(dialog.getByTestId("edit-receipt-code")).toHaveValue(tracking);
  // an-upload-the-owner-names-is-a-drop-box: the dialog's label file is a drop box — the attached file's name is its `-name`.
  await expect(dialog.getByTestId("edit-receipt-file-name")).toContainText("resi-jne.pdf");
  await dialog.getByTestId("edit-receipt-code").fill(replaced);
  await dialog.getByTestId("edit-receipt-save").click();
  await expect(dialog).toBeHidden();

  await page.goto(`/orders/${orderId}`);
  await expect(page.getByTestId("order-reference-receipt")).toContainText(replaced);
  await expect(page.getByTestId("order-detail-receipt")).toContainText("resi-jne.pdf");
  await expect(page.getByTestId("section-notes")).toContainText(`Resi: ${tracking} → ${replaced}`);
});
