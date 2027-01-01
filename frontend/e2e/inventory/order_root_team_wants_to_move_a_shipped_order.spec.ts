import { expect, test } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { login, orderGround, pressMove, toShipped, type OrderGround } from "../shared/order_ground";

// #11 — THE MOVES THE SERVER ALLOWED WITH NO BUTTON. §Status Move draws shipped → problem, problem → return and
// problem → lost (customer-service-sets-shipped-and-problem-by-hand, a-forced-return-follows-the-status-move); the
// selling seat's buttons now make each, through OrderStatusChange, the destructive two behind a confirm — and
// every-allowed-move-has-a-button adds shipped → lost and completed → return. Each test places its own order and walks
// it to Shipped (`toShipped`), from the ROOT team for the spec's own seat. Split out of orders.spec.ts (#163).

let g: OrderGround;

// Each test walks its own order to Shipped first (`toShipped`: two sign-ins, the pick walk, the hand-over), so the
// default 60 s is tight under a full run's load: *a completed order is returned* took 33 s alone, 44 s in the 12-31
// 22:10 full run and ran out at 60 s in the 23:37 one, on its last click.
test.describe.configure({ timeout: 120_000 });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  g = await orderGround(page, "MV");
  await page.close();
});

test("Moves: a shipped order is marked a problem, then returned (#11)", async ({ page }) => {
  await toShipped(page, g, `${g.customer} problem-return`);

  // shipped → problem — customer service, by hand from the platform. A waystation: a plain confirm (#262).
  await pressMove(page, "order-action-markProblem", "Mark as Problem");
  await expect(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "problem");

  // problem → return — destructive, so it confirms first.
  await expect(page.getByTestId("order-action-resolveDispute")).toBeVisible();
  await page.getByTestId("order-action-returnGoods").click();
  await page.getByTestId("confirm-action").click();
  await expect(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "return");
});

test("Moves: a problem order is written off as lost (#11)", async ({ page }) => {
  await toShipped(page, g, `${g.customer} problem-lost`);

  await pressMove(page, "order-action-markProblem", "Mark as Problem");
  await expect(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "problem");

  // problem → lost — destructive, so it confirms first; then nothing is left to press.
  await page.getByTestId("order-action-markLost").click();
  await page.getByTestId("confirm-action").click();
  await expect(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "lost");
  await expect(page.getByTestId("order-action-bar")).toBeHidden();
});

// every-allowed-move-has-a-button — the last two edges of orderMoves the seller's screen had no button for, each confirmed.
test("Moves: a shipped order is written off as lost directly", async ({ page }) => {
  await toShipped(page, g, `${g.customer} shipped-lost`);

  // shipped → lost, without passing through problem. Four actions on shipped, so the destructive two sit in ⋯.
  await page.getByTestId("order-action-more").click();
  await page.getByTestId("order-action-markLost").click();
  await expect(page.getByText(/Mark order #\d+ as lost\?/)).toBeVisible();
  await page.getByTestId("confirm-action").click();
  await expect(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "lost");
  await expect(page.getByTestId("order-action-bar")).toBeHidden();
});

test("Moves: a completed order is returned", async ({ page }) => {
  await toShipped(page, g, `${g.customer} completed-return`);

  // shipped → completed — customer service, a plain confirm (#260).
  await pressMove(page, "order-action-complete", "Complete Order");
  await expect(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "completed");

  // completed → return — the buyer sent it back; destructive, so it confirms first.
  await page.getByTestId("order-action-returnGoods").click();
  await expect(page.getByText(/Return the goods on order #\d+\?/)).toBeVisible();
  await page.getByTestId("confirm-action").click();
  await expect(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "return");
});
