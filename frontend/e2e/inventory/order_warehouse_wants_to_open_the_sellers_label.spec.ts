import { expect, test } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { API_URL } from "../env";
import { api } from "../shared/restock_helpers";
import { login, orderGround, placeOrderWithLabel, workIn, type OrderGround } from "../shared/order_ground";

// A WAREHOUSE OPENS THE SELLER'S LABEL (a-warehouse-prints-the-labels-of-orders-it-ships). The label of an order is
// uploaded by the SELLING side, so as the document's owner the warehouse reads NotFound — that was the bug: Print Label
// failed on every order. A warehouse STAFF member — the person who actually prints it, created here with that one role
// — opens the order detail and the label opens through OrderLabels, the order checked to ship from here. Split out of
// orders.spec.ts (#163): the order and its label are this spec's own, placed by root through the form in `beforeAll`.

const PASSWORD = "e2e-label-pass-1";
let g: OrderGround;
let orderId = "";
let staff = "";

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  g = await orderGround(page, "LB");
  orderId = await placeOrderWithLabel(page, g, g.customer, `250815LB${g.suffix}`, `JX9${g.suffix}L4`);

  staff = `e2elabelstaff${g.suffix}`;
  await api(page, "user.v1.UserService/CreateUser", {
    teamId: g.warehouseId,
    username: staff,
    password: PASSWORD,
    name: staff,
    role: "ROLE_WAREHOUSE_STAFF",
  });
  await page.close();
});

test("Label: the warehouse's staff opens the seller's label from the order detail", async ({ page }) => {
  await login(page, staff, PASSWORD);
  await workIn(page, g.warehouseId);

  await page.goto(`/outbound/orders/${orderId}`);
  await expect(page.getByTestId("order-detail-page")).toBeVisible();
  await expect(page.getByTestId("order-detail-receipt")).toContainText("resi-jne.pdf");

  // The label opens in a new tab, from a link the ORDER SERVICE signed — and the file is the seller's upload. (A PDF tab
  // never settles in headless Chromium, so the answer that minted the link is what is read, beside the tab opening.)
  const [answer, popup] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/warehouse.selling.v1.OrderService/OrderLabels")),
    page.waitForEvent("popup"),
    page.getByTestId("order-receipt-open").click(),
  ]);
  expect(answer.status()).toBe(200);
  const labels = (await answer.json()) as { url: string; results: { orderId: string; included?: boolean }[] };
  expect(labels.results).toEqual([{ orderId, included: true }]);
  expect(labels.url).toContain("resi-jne.pdf");
  await popup.close();

  // No refusal toast was shown, and the label was never shared: as its "owner" the warehouse still reads NotFound.
  await expect(page.getByText(/does not ship from this warehouse|has no label attached/)).toHaveCount(0);
  const asOwner = await page.evaluate(
    async ([warehouse, order, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ?? window.localStorage.getItem("warehouse_revamp.token");
      const post = (method: string, body: unknown) =>
        fetch(`${apiUrl}/warehouse.${method}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
          body: JSON.stringify(body),
        });

      const detail = await (await post("selling.v1.OrderService/OrderDetail", { teamId: warehouse, orderId: order })).json();
      const res = await post("document.v1.DocumentService/GetDownloadUrl", {
        teamId: warehouse,
        documentId: detail.order.receipt.documentId,
      });

      return res.status;
    },
    [g.warehouseId, orderId, API_URL] as const,
  );
  expect(asOwner).toBe(404);
});
