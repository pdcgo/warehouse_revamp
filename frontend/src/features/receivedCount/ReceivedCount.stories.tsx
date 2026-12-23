import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";
import { Box } from "@chakra-ui/react";

import { fillIn } from "../../components/inputs/fillInStory";
import { asTeam, marker, routedPage } from "../../../.storybook/pageStory";
import { asAdminTeam, asPlatformOnly, asRole } from "../../../.storybook/sessionScenario";
import { restockCorrectedForStory } from "../../../.storybook/restockStub";
import { transferCorrectedForStory } from "../../../.storybook/warehouseTransferStub";
import { layerHears, pickOption } from "../../components/chrome/layerStory";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../lib/userEventStory";
import { RestockWarehouseDetailPage } from "../../pages/restock-warehouse-detail";
import { RestockSellingDetailPage } from "../../pages/restock-selling-detail";
import { WarehouseTransferWarehouseDetailPage } from "../../pages/warehouse-transfer-warehouse-detail";
import { WarehouseTransferSellingDetailPage } from "../../pages/warehouse-transfer-selling-detail";
import { BatchDetailPage } from "../../pages/batch-detail";
import { noteTexts } from "../restock/storyNotes";

// KOREKSI JUMLAH TERIMA / CORRECT RECEIVED COUNT, LIVE (docs/business/inventory/adjustment_decision.md:
// the-warehouse-corrects-a-wrong-stock-in-alone, a-stock-in-correction-keeps-the-batch-price,
// a-wrong-stock-in-is-a-received-count-correction, the-received-count-prototype-is-accepted). The stubs play the server:
// restockStub.ts / warehouseTransferStub.ts answer RestockReceivedCountCorrect and WarehouseTransferReceivedCountCorrect
// with its rules (receivedCountScenario.ts), and the details, the batch page and its history read what they wrote.
//
//   where                                    who sees the action                          who reads the result
//   the receiving warehouse's restock page   its Owner and Admin, Root and the            the warehouse (units), the selling
//   and transfer page — accepted only        Administrator (stamped by Root team) —       team (units and the money it bears),
//                                            never Staff, the sender, the selling team,   the batch's history
//                                            a monitor
//
// The signed-in person is the stub's own (Ani Rahayu, SELF_ID); a correction a story SEEDS names who made it.

const WAREHOUSE_PAGE = (id: bigint) =>
  routedPage(
    [
      { path: "/inventories/restock/:requestId", element: <RestockWarehouseDetailPage /> },
      marker("/inventories/restock", "at-restock-list"),
    ],
    `/inventories/restock/${id}`,
  );
const SELLING_PAGE = (id: bigint) =>
  routedPage(
    [
      { path: "/inventories/restock/:requestId", element: <RestockSellingDetailPage /> },
      marker("/inventories/restock", "at-restock-list"),
    ],
    `/inventories/restock/${id}`,
  );
const TRANSFER_WAREHOUSE_PAGE = (id: bigint) =>
  routedPage(
    [
      { path: "/inventories/transfer/:transferId", element: <WarehouseTransferWarehouseDetailPage /> },
      marker("/inventories/transfer", "at-transfer-list"),
    ],
    `/inventories/transfer/${id}`,
  );
const TRANSFER_SELLING_PAGE = (id: bigint) =>
  routedPage(
    [
      { path: "/inventories/transfer/:transferId", element: <WarehouseTransferSellingDetailPage /> },
      marker("/inventories/transfer", "at-transfer-list"),
    ],
    `/inventories/transfer/${id}`,
  );

// Built ONCE, at module scope (pageStory.tsx).
const At503 = WAREHOUSE_PAGE(503n);
const At502 = WAREHOUSE_PAGE(502n);
const At507 = WAREHOUSE_PAGE(507n);
const Selling503 = SELLING_PAGE(503n);
const Transfer605 = TRANSFER_WAREHOUSE_PAGE(605n);
const TransferSelling605 = TRANSFER_SELLING_PAGE(605n);
const Batch5032 = routedPage(
  [{ path: "/inventories/batches/:batchId", element: <BatchDetailPage /> }, marker("/inventories/batches", "at-batch-list")],
  "/inventories/batches/5032",
);

/** Dewi (Gudang Pusat's Owner) found 18 tea where 20 were typed — made before the story opens. */
const TEA_REASON = "Dihitung ulang di rak A-01-2 — isi kotak 18, terketik 20";
const teaCorrected = (userId = 64n, isOverride = false) => () =>
  restockCorrectedForStory(503n, [{ itemId: 5032n, to: 18n, rackId: 42n }], TEA_REASON, userId, isOverride);

const meta = {
  title: "Features/ReceivedCount/CorrectReceivedCount",
  component: At503,
  parameters: { signedIn: true, dataRouter: true },
  // Gudang Pusat (11) receives restock 503 — as its Owner.
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_OWNER)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

type Canvas = ReturnType<typeof within>;

async function page(canvasElement: HTMLElement, testId: string): Promise<Canvas> {
  const canvas = within(canvasElement);
  await canvas.findByTestId(testId, {}, { timeout: 5000 });
  return canvas;
}

/** Opens the form from the page's header — a button, an icon, or (a transfer on a phone) inside ⋯. */
async function openForm(canvas: Canvas, prefix: "restock" | "transfer", id: string) {
  const testId = `${prefix}-action-correct-count-${id}`;
  const direct = await waitFor(() => {
    const el = canvas.queryByTestId(testId) ?? canvas.queryByTestId(`${prefix}-actions-${id}`);
    expect(el).not.toBeNull();
    return el!;
  });
  await userEvent.click(direct);
  if (direct.dataset.testid !== testId) await userEvent.click(await screen.findByTestId(testId));

  // The dialog's focus trap starts a frame after it opens: it moves the focus to the first line's real count and SELECTS
  // what that box holds, so a count typed before that frame can lose its first keys (#410).
  const dialog = await screen.findByTestId("rc-dialog");
  await layerHears(dialog);

  return within(dialog);
}

/** A frame has run — the one in which zag's NumberInput writes the last change back into its box (syncInputElement's raf). */
const aFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * Types the real count a key at a time, the box settled after each: zag's NumberInput writes every change back into its
 * <input> a frame later and puts the cursor back where it recorded it, so a key typed before that frame lands at the box's
 * start — "01" for 10 (below the broken units: no *1 into batch*), "81" for 18 (over what the batch holds) on a loaded PC
 * (#410).
 */
async function typeCount(form: Canvas, lineId: bigint, value: string) {
  const input = form.getByTestId(`rc-line-${lineId}-real`);
  await userEvent.clear(input);
  await aFrame();
  for (let i = 1; i <= value.length; i += 1) {
    await userEvent.type(input, value[i - 1]);
    await aFrame();
    await waitFor(() => expect(input).toHaveValue(value.slice(0, i)));
  }
}

async function pickToRack(form: Canvas, lineId: bigint, rackId: bigint) {
  const field = within(form.getByTestId(`rc-line-${lineId}`));
  const trigger = field.getByTestId(`rc-line-${lineId}-to`);
  await userEvent.click(trigger);
  // The list hands the focus back to its trigger a frame after the pick: a reason typed before that goes to the trigger,
  // Save stays off and the confirm never opens (*Transfer — too few typed* on a loaded PC, #410).
  await pickOption(trigger, await field.findByTestId(`rack-select-option-${rackId}`));
}

/** Save, then the ConfirmDialog's confirm (it is never rolled back, so it asks). */
async function saveAndConfirm(message?: RegExp) {
  await userEvent.click(screen.getByTestId("rc-save"));
  const confirm = within(await screen.findByRole("alertdialog"));
  if (message) await expect(confirm.getByText(message)).toBeVisible();
  await userEvent.click(confirm.getByTestId("confirm-action"));
}

async function saved() {
  await waitFor(() => expect(screen.queryByTestId("rc-dialog")).toBeNull());
}

/** The trail's correction row — its own kind, never a status row. */
function correctionRow(canvasElement: HTMLElement, prefix: "restock" | "transfer"): Promise<HTMLElement> {
  return waitFor(() => {
    const el = canvasElement.querySelector<HTMLElement>(`[data-testid^="${prefix}-timeline-c"][data-kind="correction"]`);
    expect(el).not.toBeNull();
    return el!;
  });
}

// ── WHERE IT SITS, AND WHO ────────────────────────────────────────────────────────────────────────────────────────────

/** THE RECEIVING WAREHOUSE'S OWNER, ON AN ACCEPTED RESTOCK — *Correct Received Count* beside Print, its icon first. */
export const WhereTheOwnerFindsIt: Story = {
  name: "Where — the restock page, the warehouse's Owner",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    const button = await canvas.findByTestId("restock-action-correct-count-503");
    await expect(button).toHaveTextContent("Correct Received Count");
    await expect(button.querySelector("svg")).not.toBeNull();
    await expect(canvas.getByTestId("restock-action-labels-503")).toBeVisible();
  },
};

/** THE WAREHOUSE'S ADMIN TOO. */
export const TheAdminToo: Story = {
  name: "Who — the warehouse's Admin too",
  beforeEach: asRole(Role.WAREHOUSE_ADMIN),
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    await waitFor(() => expect(canvas.getByTestId("restock-action-correct-count-503")).toBeVisible(), { timeout: 5000 });
  },
};

/** STAFF COUNT THE BOX, BUT DO NOT CORRECT IT AFTER — no action; Print stays. */
export const NotForStaff: Story = {
  name: "Who — not the warehouse's Staff",
  beforeEach: asRole(Role.WAREHOUSE_STAFF),
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    await waitFor(() => expect(canvas.getByTestId("restock-action-labels-503")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("restock-action-correct-count-503")).toBeNull();
  },
};

/** A MONITOR READS, NEVER CORRECTS (the-admin-team-monitors-read-only). */
export const NotForAMonitor: Story = {
  name: "Who — not a monitor",
  beforeEach: asAdminTeam(),
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    await waitFor(() => expect(canvas.getByTestId("restock-action-labels-503")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("restock-action-correct-count-503")).toBeNull();
  },
};

/** NOTHING TO CORRECT BEFORE THE ACCEPT — an arrived box is counted by Terima, not corrected. */
export const NotBeforeTheAccept: Story = {
  name: "Where — not before the accept",
  render: () => <At502 />,
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    await waitFor(() => expect(canvas.getByTestId("restock-action-accept-502")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("restock-action-correct-count-502")).toBeNull();
  },
};

/** THE SELLING TEAM DOES NOT CORRECT — it reads (the-warehouse-corrects-a-wrong-stock-in-alone). */
export const NotForTheSellingTeam: Story = {
  name: "Who — not the selling team",
  render: () => <Selling503 />,
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    await canvas.findByTestId("restock-detail-items");
    await expect(canvasElement.querySelector("[data-testid^='restock-action-correct-count']")).toBeNull();
  },
};

// ── THE FORM'S RULES ──────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * EVERY LINE, ITS COUNT AS ACCEPTED, THE REAL COUNT, AND WHAT THE BATCH STILL HOLDS — the detail's `correction_facts`,
 * units only (a-warehouse-sees-no-seller-money). Nothing changed yet: Save waits, and says why.
 */
export const TheFormIsUnitsOnly: Story = {
  name: "Form — every line, units only",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    const form = await openForm(canvas, "restock", "503");

    // Each figure its name and its number on a pill — the beras: 10 ordered, 9 received, 2 broken, 1 missing.
    await expect(form.getByTestId("rc-line-5031-ceiling")).toHaveTextContent("Ordered10");
    await expect(form.getByTestId("rc-line-5031-received-value")).toHaveTextContent("9");
    await expect(form.getByTestId("rc-line-5031-broken-value")).toHaveTextContent("2");
    await expect(form.getByTestId("rc-line-5031-missing-value")).toHaveTextContent("1");
    await expect(form.getByTestId("rc-line-5032-ceiling-value")).toHaveTextContent("20");
    await expect(form.getByTestId("rc-line-5032-received-value")).toHaveTextContent("20");
    await expect(form.getByTestId("rc-line-5032-real")).toHaveValue("20");
    // The batch at the product's right, what it still holds in a badge under it.
    await expect(form.getByTestId("rc-line-5032-batch")).toHaveTextContent("Batch #5032");
    await expect(form.getByTestId("rc-line-5032-holds")).toHaveTextContent("17 left");
    // Nothing changed: no note saying so, and none on the units already gone — Save just waits.
    await expect(form.queryByTestId("rc-unchanged")).toBeNull();
    await expect(screen.getByTestId("rc-dialog")).not.toHaveTextContent(/No count has changed|Units already gone/);
    await expect(screen.getByTestId("rc-save")).toBeDisabled();
    await expect(screen.getByTestId("rc-dialog")).not.toHaveTextContent(/Rp\s/);
  },
};

/**
 * THE CHANGE FIRST, THEN WHAT IS CORRECTED (the-received-count-form-sums-the-change-above-the-restock) — one simple line
 * under the title; three cards at the top: the units it comes to, more (green), less (red), a figure in its tone once
 * there is one; then the restock's card as Ubah Tag shows it.
 */
export const TheChangeIsSummed: Story = {
  name: "Form — the change summed, above the restock",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    const form = await openForm(canvas, "restock", "503");

    await expect(screen.getByTestId("rc-intro")).toHaveTextContent(
      "Corrects how many units a received batch holds — after a typo or a miscount.",
    );
    await expect(form.getByTestId("rc-summary-units-value")).toHaveTextContent("29");
    await expect(form.getByTestId("rc-summary-units")).toHaveTextContent("was 29 pcs");
    await expect(form.getByTestId("rc-summary-more-value")).toHaveTextContent("0");
    await expect(form.getByTestId("rc-summary-more-value")).not.toHaveAttribute("data-tone");
    await expect(form.getByTestId("rc-summary-less-value")).toHaveTextContent("0");

    // The restock, as Ubah Tag shows it — under the summary, above the lines.
    const identity = form.getByTestId("rc-identity");
    await expect(identity).toHaveTextContent("SCP5544332211");
    await expect(form.queryByTestId("rc-subtitle")).toBeNull();
    const top = (el: HTMLElement) => el.getBoundingClientRect().top;
    await expect(top(form.getByTestId("rc-summary"))).toBeLessThan(top(identity));
    await expect(top(identity)).toBeLessThan(top(form.getByTestId("rc-lines")));

    // Tea 20 → 18: two less, in red.
    await typeCount(form, 5032n, "18");
    await expect(form.getByTestId("rc-summary-less-value")).toHaveTextContent("−2");
    await expect(form.getByTestId("rc-summary-less-value")).toHaveAttribute("data-tone", "error");
    // Beras 9 → 10: one more, in green — the units it comes to: 29 − 2 + 1.
    await typeCount(form, 5031n, "10");
    await expect(form.getByTestId("rc-summary-more-value")).toHaveTextContent("+1");
    await expect(form.getByTestId("rc-summary-more-value")).toHaveAttribute("data-tone", "success");
    await expect(form.getByTestId("rc-summary-units-value")).toHaveTextContent("28");
    // A count that cannot be saved moves nothing, so it is not summed.
    await typeCount(form, 5031n, "11");
    await expect(form.getByTestId("rc-summary-more-value")).toHaveTextContent("0");

    // THE SUMMARY DOES NOT SCROLL (owner) — it is in the header; the lines scroll under it.
    const body = screen.getByTestId("rc-body");
    const summary = form.getByTestId("rc-summary");
    await expect(body.contains(summary)).toBe(false);
    // A short screen: the body holds less than its lines, and scrolls.
    body.style.maxHeight = "160px";
    const before = top(summary);
    body.scrollTop = body.scrollHeight;
    await waitFor(() => expect(body.scrollTop).toBeGreaterThan(0));
    await expect(top(summary)).toBe(before);
  },
};

/**
 * THE SUMMARY A LITTLE SMALLER, CLOSE TO WHAT SCROLLS UNDER IT (owner) — the figure 18px (Lato Black) where a page's
 * strip has 20, and 12px from the
 * cards to the restock's card, not the 24 a header's foot and a body's head made.
 */
export const TheSummaryIsSmallAndClose: Story = {
  name: "Form — the summary small, close to the lines",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    const form = await openForm(canvas, "restock", "503");
    const card = form.getByTestId("rc-summary-units");

    await expect(card).toHaveAttribute("data-compact");
    await expect(getComputedStyle(form.getByTestId("rc-summary-units-value")).fontSize).toBe("18px");
    const gap = form.getByTestId("rc-identity").getBoundingClientRect().top - form.getByTestId("rc-summary").getBoundingClientRect().bottom;
    await expect(Math.round(gap)).toBe(12);
  },
};

/**
 * ONE LINE, AS THE OWNER LISTED IT (a-received-count-line-reads-product-batch-then-the-count) — the product with its
 * picture and a SKU that copies, the batch at its right with what it still holds in a badge; under them the line's
 * figures, each number in its tone on a grey pill, and at their right the count in Terima's box. Units out: a card under
 * the line, saying they come off a rack, the rack picked in it.
 */
export const ALineReadsAsListed: Story = {
  name: "Form — a line: the product, its batch, the count",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    const form = await openForm(canvas, "restock", "503");
    const line = within(form.getByTestId("rc-line-5032"));

    await expect(line.getByTestId("product-list-item-sku-72")).toHaveTextContent("SKU-TEH-100");
    await expect(line.getByTestId("product-list-item-sku-72").closest("button, [role='button']")).not.toBeNull();
    // The batch at the product's right, its badge under it.
    const product = line.getByTestId("product-list-item-72").getBoundingClientRect();
    const batch = line.getByTestId("rc-line-5032-batch").getBoundingClientRect();
    await expect(batch.left).toBeGreaterThanOrEqual(product.right - 1);
    // The figures under the product, the box at their right, on the figures' line.
    const facts = line.getByTestId("rc-line-5032-facts").getBoundingClientRect();
    const box = line.getByTestId("rc-line-5032-real").getBoundingClientRect();
    await expect(facts.top).toBeGreaterThanOrEqual(product.bottom - 1);
    await expect(box.left).toBeGreaterThan(facts.left);
    await expect(Math.abs(box.top + box.height / 2 - (facts.top + facts.height / 2))).toBeLessThan(6);
    // A number in its tone on a grey pill — 0 stays grey.
    await expect(line.getByTestId("rc-line-5032-received-value")).toHaveAttribute("data-tone", "success");
    await expect(line.getByTestId("rc-line-5032-ceiling-value")).toHaveAttribute("data-tone", "primary");
    await expect(line.getByTestId("rc-line-5032-broken-value")).not.toHaveAttribute("data-tone");
    // Terima's box: one edge, as wide as what it holds — at sm (owner), 36px.
    await expect(line.getByTestId("rc-line-5032-real").closest("[data-boxed]")).toHaveAttribute("data-size", "sm");
    await expect(line.getByTestId("rc-line-5032-real").closest("[data-qty-box]")!.getBoundingClientRect().height).toBe(36);
    // The figures sm too: the name 12px, the pill 20px with a 12px number.
    const pill = line.getByTestId("rc-line-5032-received-value");
    await expect(getComputedStyle(pill).fontSize).toBe("12px");
    await expect(pill.getBoundingClientRect().height).toBe(20);
    await expect(getComputedStyle(line.getByText("Received")).fontSize).toBe("12px");

    // Two out: the card under the line, the rack picked in it.
    await expect(line.queryByTestId("rc-line-5032-move")).toBeNull();
    await typeCount(form, 5032n, "18");
    const move = line.getByTestId("rc-line-5032-move");
    await expect(move).toHaveTextContent("The units taken out come off a rack");
    // Measured again: the body may have scrolled to the box while it was typed into.
    await expect(move.getBoundingClientRect().top).toBeGreaterThan(line.getByTestId("rc-line-5032-real").getBoundingClientRect().bottom);
    await expect(within(move).getByTestId("rc-line-5032-from")).toHaveAccessibleName("Take off rack");
  },
};

/**
 * A COUNT THAT CANNOT BE SAVED REDDENS ITS CARD, ITS WORDS SHORT AND UNDER THE BOX (owner) — the other line keeps its
 * grey edge; put right, the red goes.
 */
export const AWrongCountIsRed: Story = {
  name: "Form — a wrong count: the card red, the words under the box",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    const form = await openForm(canvas, "restock", "503");
    const card = form.getByTestId("rc-line-5031");
    const other = form.getByTestId("rc-line-5032");
    const edge = (el: HTMLElement) => getComputedStyle(el).borderTopColor;
    const grey = edge(other);

    await typeCount(form, 5031n, "11");
    await expect(card).toHaveAttribute("data-invalid");
    await waitFor(() => expect(edge(card)).not.toBe(grey));
    await expect(edge(other)).toBe(grey);
    const error = form.getByTestId("rc-line-5031-error");
    await expect(error).toHaveTextContent("Not more than ordered (10)");
    await expect(error.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      form.getByTestId("rc-line-5031-real").getBoundingClientRect().bottom,
    );
    // No rack card for a count that cannot happen.
    await expect(form.queryByTestId("rc-line-5031-move")).toBeNull();

    await typeCount(form, 5031n, "9");
    await expect(card).not.toHaveAttribute("data-invalid");
    await waitFor(() => expect(edge(card)).toBe(grey));
  },
};

/**
 * THE REFUSALS, EACH UNDER ITS LINE — not below the broken units (any-warehouse-member-counts-what-arrived), not above
 * the line (accept-refuses-more-than-the-line-says), a reason required (the-warehouse-corrects-a-wrong-stock-in-alone).
 */
export const TheFormRefuses: Story = {
  name: "Form — refusals: broken, over the line, no reason",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    const form = await openForm(canvas, "restock", "503");

    await typeCount(form, 5031n, "1");
    await expect(form.getByTestId("rc-line-5031-error")).toHaveTextContent("Not below the broken (2)");
    await expect(screen.getByTestId("rc-save")).toBeDisabled();

    await typeCount(form, 5031n, "11");
    await expect(form.getByTestId("rc-line-5031-error")).toHaveTextContent("Not more than ordered (10)");
    await expect(screen.getByTestId("rc-save")).toBeDisabled();

    await typeCount(form, 5031n, "9");
    await expect(form.queryByTestId("rc-line-5031-error")).toBeNull();
    await typeCount(form, 5032n, "18");
    await expect(form.getByTestId("rc-line-5032-effect")).toHaveTextContent("Missing (correction)2 pcs");
    await userEvent.click(form.getByTestId("rc-reason"));
    await userEvent.tab();
    await expect(form.getByTestId("rc-reason-error")).toHaveTextContent("A reason is required");
    await expect(screen.getByTestId("rc-save")).toBeDisabled();

    await fillIn(form.getByTestId("rc-reason"), "Dihitung ulang");
    await expect(screen.getByTestId("rc-save")).toBeEnabled();
  },
};

/**
 * ONLY THE UNITS STILL THERE — restock 507's tea is all sold: taking 2 out is refused, saying what the batch holds
 * (a-stock-in-correction-keeps-the-batch-price).
 */
export const NotMoreThanTheBatchHolds: Story = {
  name: "Form — refused: more out than the batch holds",
  render: () => <At507 />,
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    const form = await openForm(canvas, "restock", "507");

    await expect(form.getByTestId("rc-line-5071-batch")).toHaveTextContent("Batch #5071");
    await expect(form.getByTestId("rc-line-5071-holds")).toHaveTextContent("0 left");
    await typeCount(form, 5071n, "13");
    await expect(form.getByTestId("rc-line-5071-error")).toHaveTextContent("None left — cannot take any out");
    await expect(form.getByTestId("rc-line-5071")).toHaveAttribute("data-invalid");
    await expect(form.queryByTestId("rc-line-5071-effect")).toBeNull();
    await expect(screen.getByTestId("rc-save")).toBeDisabled();
  },
};

/** UNITS OUT COME OFF A RACK HOLDING THE PRODUCT, NEVER BELOW IT (a-shelf-never-goes-below-zero). */
export const NotMoreThanTheRackHolds: Story = {
  name: "Form — refused: more off a rack than it holds",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    const form = await openForm(canvas, "restock", "503");

    // Beras: 9 → 6 takes 3 off; A-01-1 holds 5 of it, B-02-1 2 — the fullest rack is offered first.
    await typeCount(form, 5031n, "6");
    await expect(form.getByTestId("rc-line-5031-effect")).toHaveTextContent("Missing (correction)3 pcs");
    const line = within(form.getByTestId("rc-line-5031"));
    await waitFor(() => expect(line.getByTestId("rc-line-5031-from")).toHaveTextContent("A-01-1 · holds 5"));
    const from = line.getByTestId("rc-line-5031-from");
    await userEvent.click(from);
    await pickOption(from, await line.findByTestId("rc-line-5031-from-option-43"));
    await expect(form.getByTestId("rc-line-5031-error")).toHaveTextContent("B-02-1 holds only 2");
    await expect(screen.getByTestId("rc-save")).toBeDisabled();
  },
};

/**
 * A STALE FORM IS REFUSED BY THE SERVER, IN ITS OWN WORDS — the form opened on the tea at 20; meanwhile someone corrected
 * it to 19. Saving 18 is refused (the count the form showed is sent with each line): the form stays as typed, under the
 * server's message, and the page behind already reads 19.
 */
export const AStaleFormIsRefused: Story = {
  name: "Form — refused by the server: a stale form",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    const form = await openForm(canvas, "restock", "503");
    await typeCount(form, 5032n, "18");
    await fillIn(form.getByTestId("rc-reason"), "Dihitung ulang");

    // Someone else, first.
    restockCorrectedForStory(503n, [{ itemId: 5032n, to: 19n, rackId: 42n }], "Rekan menghitung lebih dulu");

    await saveAndConfirm();
    await expect(await form.findByTestId("rc-error")).toHaveTextContent(/someone corrected it first/);
    await expect(screen.getByTestId("rc-dialog")).toBeVisible();
    await expect(form.getByTestId("rc-line-5032-real")).toHaveValue("18");

    await userEvent.click(screen.getByTestId("rc-cancel"));
    await saved();
    await waitFor(() => expect(canvas.getByTestId("restock-detail-received-72")).toHaveTextContent("19"));
    await expect(canvas.getByTestId("restock-detail-received-72-was")).toHaveTextContent("corrected from 20");
  },
};

// ── THE RESULT ────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * TOO MANY TYPED — 20 tea typed, 18 in the box. The confirm says what it does; then the line reads 18 *corrected from
 * 20*, its Kurang *2 (correction)*, the title's missing count grows, and the history says *Received count corrected ·
 * 20 → 18* with the reason and who — no money on the warehouse's page (a-warehouse-sees-no-seller-money).
 */
export const TooManyTyped: Story = {
  name: "Result — too many typed (20 → 18)",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    const form = await openForm(canvas, "restock", "503");
    await typeCount(form, 5032n, "18");
    await waitFor(() =>
      expect(within(form.getByTestId("rc-line-5032")).getByTestId("rc-line-5032-from")).toHaveTextContent("A-01-2 · holds 17"),
    );
    await fillIn(form.getByTestId("rc-reason"), TEA_REASON);
    await saveAndConfirm(/Teh Melati 100g 20 → 18/);
    await saved();

    await waitFor(() => expect(canvas.getByTestId("restock-detail-received-72")).toHaveTextContent("18"));
    await expect(canvas.getByTestId("restock-detail-received-72-was")).toHaveTextContent("corrected from 20");
    await expect(canvas.getByTestId("restock-detail-missing-72-count")).toHaveTextContent("2 (correction)");
    // Their worth is the selling team's — the warehouse's cell says no Rp, not "worth Rp 0".
    await expect(canvas.queryByTestId("restock-detail-missing-72-value")).toBeNull();
    await expect(canvas.getByTestId("restock-detail-missing")).toHaveTextContent("3");

    const row = within(await correctionRow(canvasElement, "restock"));
    await expect(row.getByText("Received count corrected · 20 → 18")).toBeVisible();
    await expect(row.getByText(/Teh Melati 100g · 2 Missing \(correction\)/)).toBeVisible();
    await expect(row.getByText(`“${TEA_REASON}”`)).toBeVisible();
    await waitFor(() => expect(row.getByText("Ani Rahayu")).toBeVisible(), { timeout: 5000 });
    await expect(row.queryByText(/borne/)).toBeNull();
    await expect(row.queryByTestId("root-team-badge")).toBeNull();
    // Only the changed line was sent: one history row, the rice untouched.
    await expect(canvasElement.querySelectorAll("[data-kind='correction']")).toHaveLength(1);
    await expect(canvas.queryByTestId("restock-detail-received-74-was")).toBeNull();
  },
};

/**
 * TOO FEW TYPED — the rice typed missing was there: 9 → 10 puts 1 into batch 5031 at its price, onto a rack named here
 * (there-is-no-unplaced-pile); the door's Kurang nets to 0 — *1 − 1 (correction)*.
 */
export const TooFewTyped: Story = {
  name: "Result — too few typed (9 → 10)",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    const form = await openForm(canvas, "restock", "503");
    await typeCount(form, 5031n, "10");
    await expect(form.getByTestId("rc-line-5031-effect")).toHaveTextContent("Into batch #5031");
    await expect(form.getByTestId("rc-line-5031-effect-pcs")).toHaveTextContent("1 pcs");
    // A rack not picked yet is not a mistake: nothing reddens, Save waits for it.
    await expect(form.queryByTestId("rc-line-5031-error")).toBeNull();
    await expect(form.getByTestId("rc-line-5031")).not.toHaveAttribute("data-invalid");
    await pickToRack(form, 5031n, 43n);
    await expect(form.queryByTestId("rc-line-5031-error")).toBeNull();
    await fillIn(form.getByTestId("rc-reason"), "Satu karung terselip di bawah palet, ketemu saat bongkar");
    await saveAndConfirm(/Beras Pandan Wangi 5kg 9 → 10/);
    await saved();

    await waitFor(() => expect(canvas.getByTestId("restock-detail-received-74")).toHaveTextContent("10"));
    await expect(canvas.getByTestId("restock-detail-missing-74-count")).toHaveTextContent("1 − 1 (correction)");
    await expect(canvas.queryByTestId("restock-detail-missing")).toBeNull();
    const row = within(await correctionRow(canvasElement, "restock"));
    await expect(row.getByText("Received count corrected · 9 → 10")).toBeVisible();
    await expect(row.getByText(/1 into the batch/)).toBeVisible();
  },
};

/** ROOT, FROM OUTSIDE — may correct, as everywhere; the row is stamped *by Root team* (the-override-badge-is-accepted-as-by-root-team). */
export const RootIsStamped: Story = {
  name: "Who — Root corrects, by Root team",
  beforeEach: () => {
    asTeam(11n)();
    asPlatformOnly(Role.ROOT, [])();
  },
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    const form = await openForm(canvas, "restock", "503");
    await typeCount(form, 5032n, "18");
    await fillIn(form.getByTestId("rc-reason"), "Diminta pemilik gudang lewat telepon");
    await saveAndConfirm();
    await saved();

    const row = within(await correctionRow(canvasElement, "restock"));
    await waitFor(() => expect(row.getByText("Ani Rahayu")).toBeVisible(), { timeout: 5000 });
    await expect(row.getByTestId("root-team-badge")).toBeVisible();
  },
};

/**
 * THE SELLING TEAM'S VIEW — the same restock: the line's own *Missing (correction) +2* badge, and in its detail what
 * it is worth at the batch price, borne by the selling team (a-stock-in-correction-keeps-the-batch-price), why and who;
 * the history row with the money.
 */
export const TheSellingTeamSeesTheMoney: Story = {
  name: "Result — the selling team's view, with the money",
  render: () => <Selling503 />,
  beforeEach: () => {
    teaCorrected()();
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    await expect(await canvas.findByTestId("restock-detail-correction-badge-72")).toHaveTextContent("Missing (correction) +2");

    await userEvent.click(canvas.getByTestId("restock-detail-adjustment-72"));
    const detail = within(await screen.findByTestId("restock-detail-adjustment-72-dialog"));
    await expect(detail.getByTestId("restock-detail-received-72")).toHaveTextContent("18 (corrected from 20)");
    await expect(detail.getByTestId("restock-detail-correction-72-count")).toHaveTextContent("+2");
    await expect(detail.getByTestId("restock-detail-correction-72-value")).toHaveTextContent("worth Rp 32.333,333 · borne by the selling team");
    await waitFor(() => expect(detail.getByTestId("restock-detail-correction-72-why")).toHaveTextContent("Dewi Lestari"));
    await expect(detail.queryByTestId("root-team-badge")).toBeNull();
    await userEvent.keyboard("{Escape}");

    const row = within(await correctionRow(canvasElement, "restock"));
    await expect(row.getByText("Received count corrected · 20 → 18")).toBeVisible();
    await expect(row.getByText(/worth Rp 32\.333,333 · borne by the selling team/)).toBeVisible();
    await waitFor(() => expect(row.getByText("Dewi Lestari")).toBeVisible(), { timeout: 5000 });
    // The notes are the restock's own timeline (a-restocks-notes-are-a-timeline-added-to-never-edited) — a correction adds
    // none and moves none.
    const notes = canvas.getByTestId("restock-detail-note-section");
    await waitFor(() => expect(noteTexts(notes)).toEqual(["Stok bulanan"]));
  },
};

/** ROOT'S CORRECTION, AS THE SELLING TEAM READS IT — who, with the *by Root team* badge, in the line's detail and the history. */
export const TheSellingTeamSeesTheRootStamp: Story = {
  name: "Result — the selling team's view, Root's correction",
  render: () => <Selling503 />,
  beforeEach: () => {
    teaCorrected(66n, true)();
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    await userEvent.click(await canvas.findByTestId("restock-detail-adjustment-72"));
    const detail = within(await screen.findByTestId("restock-detail-adjustment-72-dialog"));
    await waitFor(() => expect(detail.getByTestId("restock-detail-correction-72-why")).toHaveTextContent("Fajar Nugroho"));
    await expect(detail.getByTestId("root-team-badge")).toBeVisible();
    await userEvent.keyboard("{Escape}");

    const row = within(await correctionRow(canvasElement, "restock"));
    await waitFor(() => expect(row.getByText("Fajar Nugroho")).toBeVisible(), { timeout: 5000 });
    await expect(row.getByTestId("root-team-badge")).toBeVisible();
  },
};

// ── A TRANSFER ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** B — GUDANG CABANG — CORRECTS WHAT IT ACCEPTED: 10 tea typed, 8 in the box. Never above what was sent. */
export const TheTransfersReceiverCorrects: Story = {
  name: "Transfer — the receiver corrects (10 → 8)",
  render: () => <Transfer605 />,
  beforeEach: () => {
    asTeam(14n)();
    asRole(Role.WAREHOUSE_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "transfer-detail-page");
    const form = await openForm(canvas, "transfer", "605");
    await expect(form.getByTestId("rc-subtitle")).toHaveTextContent("Transfer #605");
    await expect(form.getByTestId("rc-line-6052-ceiling")).toHaveTextContent("Sent10");
    await expect(form.getByTestId("rc-line-6052-received-value")).toHaveTextContent("10");
    await expect(form.getByTestId("rc-line-6052-batch")).toHaveTextContent("Batch #6152");
    await expect(form.getByTestId("rc-line-6052-holds")).toHaveTextContent("7 left");

    await typeCount(form, 6052n, "11");
    await expect(form.getByTestId("rc-line-6052-error")).toHaveTextContent("Not more than sent (10)");
    await typeCount(form, 6052n, "8");
    await expect(form.getByTestId("rc-line-6052-effect")).toHaveTextContent("Missing (correction)2 pcs");
    await fillIn(form.getByTestId("rc-reason"), "Dihitung ulang di C-01-1 — isi kotak 8, terketik 10");
    await saveAndConfirm(/Teh Melati 100g 10 → 8/);
    await saved();

    await waitFor(() => expect(canvas.getByTestId("transfer-line-6052-arrived")).toHaveTextContent("8"));
    await expect(canvas.getByTestId("transfer-line-6052-arrived-was")).toHaveTextContent("corrected from 10");
    await expect(canvas.getByTestId("transfer-line-6052-missing")).toHaveTextContent("2 (correction)");
    const rowEl = await correctionRow(canvasElement, "transfer");
    await expect(within(rowEl).getByText("Received count corrected · 10 → 8")).toBeVisible();
    // Units only on the warehouse's side — no money in the row or the lines (a-warehouse-sees-no-seller-money).
    await expect(rowEl).not.toHaveTextContent(/Rp/);
    await expect(canvas.getByTestId("transfer-detail-products")).not.toHaveTextContent(/Rp/);
  },
};

/** TOO FEW ON A TRANSFER — the missing Beras was in the box: 5 → 6 puts 1 into B's batch, onto C-01-2. */
export const TheTransfersReceiverPutsOneBack: Story = {
  name: "Transfer — too few typed (5 → 6)",
  render: () => <Transfer605 />,
  beforeEach: () => {
    asTeam(14n)();
    asRole(Role.WAREHOUSE_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "transfer-detail-page");
    const form = await openForm(canvas, "transfer", "605");
    await typeCount(form, 6051n, "6");
    await expect(form.getByTestId("rc-line-6051-effect")).toHaveTextContent("Into batch #61511 pcs");
    await pickToRack(form, 6051n, 45n);
    await fillIn(form.getByTestId("rc-reason"), "Karung terselip di truk");
    await saveAndConfirm(/Beras Pandan Wangi 5kg 5 → 6/);
    await saved();

    await waitFor(() => expect(canvas.getByTestId("transfer-line-6051-arrived")).toHaveTextContent("6"));
    await expect(canvas.getByTestId("transfer-line-6051-missing")).toHaveTextContent("1 − 1 (correction)");
    await expect(within(await correctionRow(canvasElement, "transfer")).getByText(/1 into the batch/)).toBeVisible();
  },
};

/** THE SENDER (A) HAS NO ACTION — it did not count the box. */
export const NotForTheSender: Story = {
  name: "Transfer — not the sending warehouse",
  render: () => <Transfer605 />,
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "transfer-detail-page");
    await expect(await canvas.findByTestId("transfer-detail-side")).toHaveTextContent(/outgoing/i);
    await expect(canvasElement.querySelector("[data-testid^='transfer-action-correct-count']")).toBeNull();
  },
};

/** B'S STAFF CORRECT NOTHING EITHER — what they have is the labels, which change nothing. */
export const NotForTheReceiversStaff: Story = {
  name: "Transfer — not the receiver's Staff",
  render: () => <Transfer605 />,
  beforeEach: () => {
    asTeam(14n)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "transfer-detail-page");
    await canvas.findByTestId("transfer-line-6052-arrived");
    await expect(canvasElement.querySelector("[data-testid^='transfer-action-correct-count']")).toBeNull();
    await expect(canvas.getByTestId("transfer-action-print-605")).toBeVisible();
  },
};

/** THE TRANSFER'S OWNER READS IT WITH THE MONEY — its loss grows by 2 × Rp 15.000; the history row says it. */
export const TheTransfersOwnerSeesTheMoney: Story = {
  name: "Transfer — the selling team's view, with the money",
  render: () => <TransferSelling605 />,
  beforeEach: () => {
    transferCorrectedForStory(605n, [{ itemId: 6052n, to: 8n, rackId: 44n }], "Dihitung ulang di C-01-1 — isi kotak 8, terketik 10");
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "transfer-detail-page");
    await expect(await canvas.findByTestId("transfer-line-6052-missing")).toHaveTextContent("2 (correction)");
    // 1 broken + 1 missing Beras (Rp 130.000) and the 2 tea (Rp 30.000).
    // The loss under the goods' value, the problems as the title's badges (the-selling-transfer-page-reads-as-the-restock-page).
    await expect(canvas.getByTestId("transfer-detail-stat-value")).toHaveTextContent(/Rp\s?160\.000 lost/);
    await expect(canvas.getByTestId("transfer-detail-missing")).toHaveTextContent("3 missing");
    await expect(canvas.getByTestId("transfer-detail-broken")).toHaveTextContent("1 broken");
    const row = within(await correctionRow(canvasElement, "transfer"));
    await expect(row.getByText(/worth Rp 30\.000 · borne by the selling team/)).toBeVisible();
    await waitFor(() => expect(row.getByText("Eko Prasetyo")).toBeVisible(), { timeout: 5000 });
  },
};

// ── THE BATCH ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * THE BATCH'S HISTORY — the `adjustment` it posted, said as one: *Received count corrected · 20 → 18*, −2, why and who;
 * the 2 units are Hilang at the batch price, out of Siap (a-stock-in-correction-keeps-the-batch-price).
 */
export const TheBatchHistoryShowsIt: Story = {
  name: "Result — the batch's history",
  render: () => <Batch5032 />,
  beforeEach: teaCorrected(),
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "batch-detail-page");
    await expect(await canvas.findByTestId("batch-detail-lost")).toHaveTextContent("2");
    await expect(canvas.getByTestId("batch-detail-ready")).toHaveTextContent("15");
    const panel: HTMLElement = canvas.getByTestId("batch-history-panel");
    const row = await waitFor(() => {
      const count = panel.querySelector<HTMLElement>("[data-testid^='batch-detail-history-row-'][data-testid$='-count']");
      expect(count).not.toBeNull();
      const id = count!.dataset.testid!.replace("batch-detail-history-row-", "").replace("-count", "");
      return panel.querySelector<HTMLElement>(`[data-testid="batch-detail-history-row-${id}"]`)!;
    });
    await expect(row).toHaveTextContent("Received count corrected · 20 → 18");
    await expect(row).toHaveTextContent("-2");
    await expect(row).toHaveTextContent(TEA_REASON);
    await waitFor(() => expect(row).toHaveTextContent("Dewi Lestari"));
  },
};

// ── A PHONE ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The phone shell's gutter — `Features/*` stories have none, and the page's foot runs over it to the screen's edges. */
const inThePhonesGutter: Decorator = (Story) => (
  <Box p="card" pb="12">
    <Story />
  </Box>
);

/** ON A PHONE — the action is at the foot of the screen; the form a bottom sheet, Cancel | Save Correction as halves. */
export const OnAPhone: Story = {
  name: "Phone — the foot, then a sheet",
  decorators: [inThePhonesGutter],
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    const form = await openForm(canvas, "restock", "503");
    await expect(screen.getByTestId("rc-sheet")).toBeVisible();
    // THE SUMMARY TWO LINES A CARD (the-received-count-summary-is-two-lines-on-a-phone) — the name and the figure, no line
    // under it: no *was 29 pcs*, no *into the batch*, no *Missing (correction)*. In the sheet's header, over its body.
    for (const [id, label] of [
      ["rc-summary-units", "Units received"],
      ["rc-summary-more", "Units more"],
      ["rc-summary-less", "Units less"],
    ] as const) {
      await expect(screen.queryByTestId(`${id}-note`)).toBeNull();
      await expect(screen.getByTestId(id)).toHaveTextContent(new RegExp(`^${label}-?\\+?\\d+ ?pcs$`));
      // The icon on the figure's line — beside the name it pushed the name onto a second line.
      const icon = screen.getByTestId(`${id}-icon`).getBoundingClientRect();
      const value = screen.getByTestId(`${id}-value`).getBoundingClientRect();
      await expect(icon.top).toBeGreaterThanOrEqual(value.top - 2);
      await expect(icon.bottom).toBeLessThanOrEqual(value.bottom + 2);
    }
    await typeCount(form, 5032n, "18");
    await fillIn(form.getByTestId("rc-reason"), "Dihitung ulang");

    const cancel = screen.getByTestId("rc-cancel").getBoundingClientRect();
    const save = screen.getByTestId("rc-save").getBoundingClientRect();
    await expect(Math.abs(cancel.width - save.width)).toBeLessThan(2);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

    await saveAndConfirm();
    await saved();
    // The line's block says it, as the table does.
    await waitFor(() => expect(canvas.getByTestId("restock-detail-received-72")).toHaveTextContent("18"));
    await expect(canvas.getByTestId("restock-detail-received-72-was")).toHaveTextContent("corrected from 20");
    // Its Missing is the card under the counts (a-lines-problems-are-a-note-row-under-it).
    await expect(canvas.getByTestId("restock-detail-missing-72-kind")).toHaveTextContent("Missing 2 (correction)");
  },
};

/** A TRANSFER ON A PHONE — its action at the foot too; the same sheet. */
export const TransferOnAPhone: Story = {
  name: "Phone — a transfer: the foot, then a sheet",
  decorators: [inThePhonesGutter],
  globals: { viewport: { value: "mobile1" } },
  render: () => <Transfer605 />,
  beforeEach: () => {
    asTeam(14n)();
    asRole(Role.WAREHOUSE_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "transfer-detail-page");
    const form = await openForm(canvas, "transfer", "605");
    await expect(screen.getByTestId("rc-sheet")).toBeVisible();
    await expect(form.getByTestId("rc-line-6052-ceiling")).toHaveTextContent("Sent10");
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/**
 * THE SUMMARY TWO LINES A CARD, ON A PHONE OF THE USUAL WIDTH (the-received-count-summary-is-two-lines-on-a-phone) — 414px:
 * each card's name on one line, its figure and icon on the next, nothing under them. (On the narrowest phone, 320px, a long
 * name still wraps — the three cards are 83px each.)
 */
export const OnAPhoneTheSummaryIsTwoLines: Story = {
  name: "Phone — the summary, two lines a card",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, "restock-detail-page");
    await openForm(canvas, "restock", "503");
    for (const id of ["rc-summary-units", "rc-summary-more", "rc-summary-less"]) {
      const card = screen.getByTestId(id);
      const name = card.firstElementChild as HTMLElement;
      const value = screen.getByTestId(`${id}-value`);
      await expect(name.getBoundingClientRect().height).toBeLessThanOrEqual(20);
      // Two lines: the name, then the figure — the card's foot right under the figure.
      await expect(card.getBoundingClientRect().bottom - value.getBoundingClientRect().bottom).toBeLessThanOrEqual(14);
    }
  },
};
