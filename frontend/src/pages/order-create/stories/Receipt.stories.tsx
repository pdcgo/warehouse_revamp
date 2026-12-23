import type { Meta, StoryObj } from "@storybook/react-vite";
import { create as createMessage } from "@bufbuild/protobuf";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { receiptLabel, receiptLabelFile } from "../../../../.storybook/fixtures";
import { receiptCheckScenario } from "../../../../.storybook/sessionScenario";
import { orderClient, orderDraftClient } from "../../../api/clients";
import { OrderReceiptSchema } from "../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../lib/userEventStory";
import {
  ORDER_CREATE_META,
  RoutedFromDraft202,
  asMelatiWithMaps,
  mapDraftLines,
  submitPastTheChecks,
  submitWithNoChecks,
} from "./kit";

// ORDER CREATE — the receipt file and its two numbers, the label read back, and the resi and label file a draft brings.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Orders/Form/Receipt",
  ...ORDER_CREATE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE RECEIPT FILE LEADS, AND THE TWO NUMBERS IT CARRIES SIT WITH IT (owner) — the marketplace's
// order id and the courier's tracking number are printed on one piece of paper, so they are one card
// at the top rather than two fields three cards apart. The other half of the move is that the
// customer card no longer holds a courier or a file.
export const TheReceiptFileLeadsWithBothOfItsNumbers: Story = {
  name: "Leads, with both numbers",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const receiptCard = canvas.getByTestId("order-create-receipt-preview").closest("div[class*='card__root']");
    await expect(receiptCard).not.toBeNull();
    await expect(within(receiptCard as HTMLElement).getByTestId("order-external-ref-id")).toBeInTheDocument();
    await expect(within(receiptCard as HTMLElement).getByTestId("order-receipt-code")).toBeInTheDocument();

    // The old home of the courier + upload, now empty of them.
    await expect(canvas.queryByTestId("order-receipt-section")).toBeNull();
  },
};

// ── THE LABEL, READ BACK — shipment's ReceiptCheck (receipt-check-is-shipments) ─────────────────
//
// The check runs on the FILE the person picked, beside its upload (receipt-check-takes-the-file-bytes).
// The stub answers by a marker written into the fake PDF (`receiptLabelFile`), so each story names the
// answer it is about.

async function attachReceipt(canvasElement: HTMLElement, file: File, answer: string) {
  const input = canvasElement.querySelector<HTMLInputElement>(
    '[data-testid="order-receipt-upload"] input[type="file"]',
  );
  await expect(input).not.toBeNull();
  await userEvent.upload(input as HTMLInputElement, file, { applyAccept: false });

  const canvas = within(canvasElement);
  await canvas.findByTestId("order-receipt-attached");
  // The check has ANSWERED — what makes "nothing appeared" an assertion rather than a race.
  await waitFor(() =>
    expect(canvas.getByTestId("order-create-receipt-card")).toHaveAttribute("data-scan-result", answer),
  );
}

// A label that reads fills BOTH empty boxes, and says it did: a box that filled itself looks exactly
// like one somebody typed, and only one of the two should be trusted without a second look.
export const AttachingALabelFillsItsTwoNumbers: Story = {
  name: "A label fills both",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await attachReceipt(canvasElement, receiptLabelFile(), "read");

    await expect(canvas.getByTestId("order-external-ref-id")).toHaveValue(receiptLabel.orderRefId);
    await expect(canvas.getByTestId("order-receipt-code")).toHaveValue(receiptLabel.receipt);
    await expect(canvas.getByTestId("order-create-scan-filled")).toBeVisible();
    await expect(canvas.queryByTestId("order-create-scan-notice")).toBeNull();
  },
};

// ⚠ A MACHINE NEVER OVERWRITES A PERSON. The typed order id stays; only the EMPTY tracking box fills.
// The disagreement is raised at Create instead (`checkScanMatches`), where somebody can look at both.
export const ALabelNeverOverwritesWhatWasTyped: Story = {
  name: "Never overwrites",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.type(canvas.getByTestId("order-external-ref-id"), "260101BBBB0002", { delay: 10 });
    await attachReceipt(canvasElement, receiptLabelFile(), "read");

    await expect(canvas.getByTestId("order-external-ref-id")).toHaveValue("260101BBBB0002");
    await expect(canvas.getByTestId("order-receipt-code")).toHaveValue(receiptLabel.receipt);
  },
};

// A LABEL FILLS ONCE — and what is typed after it stays (formState.ts `scanned`, once per attached file). The person
// clears the tracking number the label filled and types their own order id over the other: nothing is read again, so
// the empty box stays empty and the typed one stays typed.
export const WhatIsTypedAfterALabelStays: Story = {
  name: "Typed after the label stays",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await attachReceipt(canvasElement, receiptLabelFile(), "read");
    await expect(canvas.getByTestId("order-receipt-code")).toHaveValue(receiptLabel.receipt);

    await userEvent.clear(canvas.getByTestId("order-receipt-code"));
    const ref = canvas.getByTestId("order-external-ref-id");
    await userEvent.clear(ref);
    await userEvent.type(ref, "260101CCCC0003", { delay: 10 });
    // Time for a second read to land, were one asked.
    await new Promise((resolve) => setTimeout(resolve, 400));

    await expect(canvas.getByTestId("order-receipt-code")).toHaveValue("");
    await expect(canvas.getByTestId("order-external-ref-id")).toHaveValue("260101CCCC0003");
  },
};

// A file that is not a courier's label SAYS so — a warning, never a refusal: the file stays attached,
// and nothing is filled from it (a-label-outcome-is-a-result-not-an-error).
export const AFileThatIsNotALabelSaysSo: Story = {
  name: "Not a label",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await attachReceipt(canvasElement, receiptLabelFile("not_shipping_label"), "notShippingLabel");

    await expect(canvas.getByTestId("order-create-scan-notice")).toHaveAttribute("data-result", "notShippingLabel");
    await expect(canvas.getByTestId("order-receipt-attached")).toBeInTheDocument();
    await expect(canvas.getByTestId("order-external-ref-id")).toHaveValue("");
    await expect(canvas.getByTestId("order-receipt-code")).toHaveValue("");
  },
};

// A bulk print is read as NOTHING — never page 1, which would fill in another order's numbers.
//
// ⚠ The real ReceiptCheck does not answer `multipleLabels` yet: the reader's error for it is unexported, so a bulk print
// comes back `unknownLabel` and says nothing (docs/services/shipment_service/rpc.md). This pins what the form does the
// day it does.
export const ABulkPrintFillsNothingAndSaysWhy: Story = {
  name: "Bulk print",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await attachReceipt(canvasElement, receiptLabelFile("multiple_labels"), "multipleLabels");

    await expect(canvas.getByTestId("order-create-scan-notice")).toHaveAttribute("data-result", "multipleLabels");
    await expect(canvas.getByTestId("order-receipt-code")).toHaveValue("");
  },
};

// …and a real label the reader has not learned yet says NOTHING. It is normal, not a failure: the
// person types the numbers exactly as before the check existed.
export const ALabelTheReaderDoesNotKnowSaysNothing: Story = {
  name: "Unknown label",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await attachReceipt(canvasElement, receiptLabelFile("unknown_label"), "unknownLabel");

    await expect(canvas.queryByTestId("order-create-scan-notice")).toBeNull();
    await expect(canvas.queryByTestId("order-create-scan-filled")).toBeNull();
    await expect(canvas.getByTestId("order-receipt-code")).toHaveValue("");
  },
};

// TWO CHECKS ALREADY RUNNING IS "NO CHECK" (an-attached-file-is-up-to-15-mb-and-two-checks-run-at-once). The server
// refuses a third at once (ResourceExhausted), and the form treats the failed call exactly as no check at all: the
// file stays attached, nothing fills, nothing is said — no notice and no error. The person types the numbers.
export const ABusyCheckIsNoCheck: Story = {
  name: "Busy, no check",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const input = canvasElement.querySelector<HTMLInputElement>(
      '[data-testid="order-receipt-upload"] input[type="file"]',
    );
    await expect(input).not.toBeNull();
    await userEvent.upload(input as HTMLInputElement, receiptLabelFile("busy"), { applyAccept: false });

    await canvas.findByTestId("order-receipt-attached");
    // The check WAS asked, and refused — what makes "nothing appeared" an assertion rather than a race. A refusal
    // leaves no mark on the card to wait for, so the page is given a moment to show anything it was going to.
    await waitFor(() => expect(receiptCheckScenario.refused).toBe(1));
    await new Promise((resolve) => setTimeout(resolve, 200));

    await expect(canvas.getByTestId("order-create-receipt-card")).toHaveAttribute("data-scan-result", "none");
    await expect(canvas.queryByTestId("order-create-scan-notice")).toBeNull();
    await expect(canvas.queryByTestId("order-create-scan-filled")).toBeNull();
    await expect(canvas.getByTestId("order-receipt-code")).toHaveValue("");
    await expect(screen.queryByText("The receipt could not be uploaded")).toBeNull();
    await expect(screen.queryByText(/label checks/i)).toBeNull();
  },
};

// EVERY PART OF THE FORM IS WIRED (2026-10-23): the receipt file was the last, and ReceiptCheck is built
// (the-receipt-check-prototype-is-accepted). So a new order carries no strip and no mark — a mark that comes back
// is a part that stopped being real, and this fails the day it does. Even with a label read, the line that says the
// boxes filled themselves carries no ⚠. (The duplicate-ref warning's draft half held one entry for a day, until
// OrderDraftByExternalRefs was built.)
export const NothingOnTheFormIsMarkedNotImplemented: Story = {
  name: "Nothing marked",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await attachReceipt(canvasElement, receiptLabelFile(), "read");
    await expect(canvas.getByTestId("order-create-scan-filled")).toBeVisible();

    await expect(canvas.queryByTestId("not-implemented-summary")).toBeNull();
    await expect(canvas.queryAllByTestId(/^not-implemented-/)).toHaveLength(0);
  },
};

// ── THE DRAFT'S RESI (the draft carries the resi after all — its-parts-talk-through-connectrpc-service-worker, the
// 2026-12-08 line) ───────────────────────────────────────────────────────────────────────────────────────────────────
//
// Draft 202 carries the resi the app read off the marketplace (JX0123456789). The form opened from it starts with that
// resi in its Resi field — still editable — and Create sends what the field holds as OrderCreateRequest.receipt_code.

/** The OrderCreate requests the page sent — the real stub answers; the spy only records. */
function recordOrderCreates() {
  const spy = spyOn(orderClient, "orderCreate");
  asMelatiWithMaps();

  return { spy, restore: () => spy.mockRestore() };
}

let creates: ReturnType<typeof recordOrderCreates> | null = null;

function recordingFromMelati() {
  creates = recordOrderCreates();

  return () => creates?.restore();
}

const sentResi = () => creates?.spy.mock.calls.map(([req]) => req.receiptCode) ?? [];

/** The Resi field — and its label, read off the field it names. */
function resiField(canvasElement: HTMLElement) {
  const input = within(canvasElement).getByTestId("order-receipt-code");
  const root = input.closest<HTMLElement>('[data-scope="field"][data-part="root"]');

  return { input, root: root as HTMLElement };
}

export const ADraftsResiStartsTheField: Story = {
  name: "From a draft — its resi, sent as it is (en)",
  render: () => <RoutedFromDraft202 />,
  beforeEach: recordingFromMelati,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("order-create-customer-name")).toHaveValue("Pak Mamat"), {
      timeout: 4000,
    });
    await waitFor(() => expect(resiField(canvasElement).input).toHaveValue("JX0123456789"));
    await expect(within(resiField(canvasElement).root).getByText("Tracking number")).toBeInTheDocument();
    await expect(resiField(canvasElement).input).toBeEnabled();

    await mapDraftLines(canvasElement);
    const create = canvas.getByTestId("order-create-save");
    await waitFor(() => expect(create).toBeEnabled(), { timeout: 4000 });
    await submitPastTheChecks(create);

    await waitFor(() => expect(screen.getByTestId("at-order-detail")).toHaveAttribute("data-order", "902"));
    await expect(sentResi()).toEqual(["JX0123456789"]);
  },
};

// THE TYPED VALUE WINS: the person corrects the draft's resi in the field, and Create sends theirs.
export const ADraftsResiIsTypedOver: Story = {
  name: "From a draft — its resi typed over (id)",
  render: () => <RoutedFromDraft202 />,
  beforeEach: recordingFromMelati,
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(resiField(canvasElement).input).toHaveValue("JX0123456789"), { timeout: 4000 });
    await expect(within(resiField(canvasElement).root).getByText("Nomor resi")).toBeInTheDocument();

    await userEvent.clear(resiField(canvasElement).input);
    await userEvent.click(resiField(canvasElement).input);
    await userEvent.paste("SPXID0099887766");
    await waitFor(() => expect(resiField(canvasElement).input).toHaveValue("SPXID0099887766"));

    await mapDraftLines(canvasElement);
    const create = canvas.getByTestId("order-create-save");
    await waitFor(() => expect(create).toBeEnabled(), { timeout: 4000 });
    await submitPastTheChecks(create);

    await waitFor(() => expect(screen.getByTestId("at-order-detail")).toHaveAttribute("data-order", "902"));
    await expect(sentResi()).toEqual(["SPXID0099887766"]);
  },
};

// ── THE DRAFT'S LABEL FILE (the-panel-uploads-the-label-file, owner A, 2026-12-09) ─────────────────────────────────────
//
// The side panel uploads the label onto the draft; the form opened from it starts its File resi with that file and
// Create sends it as OrderCreateRequest.receipt. No label check runs on it (receipt-check-takes-the-file-bytes): a seeded
// file brings no bytes. Draft 202 is given the file HERE, by a spy over its detail read, so the other stories opening
// draft 202 keep a draft with no file.

const DRAFT_LABEL = { documentId: "doc-label-mel-9002", filename: "label-MEL-9002.pdf", mimeType: "application/pdf" };

/** Draft 202 as the server answers it, carrying the panel's label file — the rest of the stub's answer untouched. */
function draft202WithItsLabel() {
  const real = orderDraftClient.orderDraftDetail.bind(orderDraftClient);
  const detail = spyOn(orderDraftClient, "orderDraftDetail").mockImplementation((async (
    ...args: Parameters<typeof real>
  ) => {
    const res = await real(...args);
    if (res.draft?.id === 202n) res.draft.receipt = createMessage(OrderReceiptSchema, DRAFT_LABEL);

    return res;
  }) as never);
  const restoreCreates = recordingFromMelati();

  return () => {
    detail.mockRestore();
    restoreCreates();
  };
}

const sentLabel = () => creates?.spy.mock.calls.map(([req]) => req.receipt) ?? [];

export const ADraftsLabelFileStartsTheField: Story = {
  name: "From a draft — its label file, sent as it is (en)",
  render: () => <RoutedFromDraft202 />,
  beforeEach: draft202WithItsLabel,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const attached = await canvas.findByTestId("order-receipt-attached", {}, { timeout: 4000 });
    await expect(attached).toHaveTextContent(DRAFT_LABEL.filename);
    await expect(canvas.getByTestId("order-receipt-pick")).toHaveTextContent("Replace");
    // NO LABEL CHECK — no bytes in hand: the card never reads a seeded file, so nothing is filled or warned from it.
    await expect(canvas.getByTestId("order-create-receipt-card")).toHaveAttribute("data-scan-result", "none");
    await expect(canvas.queryByTestId("order-create-scan-notice")).toBeNull();
    await expect(canvas.queryByTestId("order-create-scan-filled")).toBeNull();

    await mapDraftLines(canvasElement);
    const create = canvas.getByTestId("order-create-save");
    await waitFor(() => expect(create).toBeEnabled(), { timeout: 4000 });
    // …nor at Create: the checks have nothing to compare the file with, and the sell price clears the margin floor, so
    // the order goes with no checks dialog on the way (#438).
    await submitWithNoChecks(create);

    await waitFor(() => expect(screen.getByTestId("at-order-detail")).toHaveAttribute("data-order", "902"));
    await expect(sentLabel()).toEqual([DRAFT_LABEL]);
    // The resi rides beside it, as before.
    await expect(sentResi()).toEqual(["JX0123456789"]);
  },
};

// REMOVED, IT IS GONE: the person takes the draft's file off the order, and Create sends no file.
export const ADraftsLabelFileIsRemoved: Story = {
  name: "From a draft — its label file removed (id)",
  render: () => <RoutedFromDraft202 />,
  beforeEach: draft202WithItsLabel,
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId("order-receipt-attached", {}, { timeout: 4000 });
    await userEvent.click(canvas.getByTestId("order-receipt-remove"));
    await waitFor(() => expect(canvas.queryByTestId("order-receipt-attached")).toBeNull());

    await mapDraftLines(canvasElement);
    const create = canvas.getByTestId("order-create-save");
    await waitFor(() => expect(create).toBeEnabled(), { timeout: 4000 });
    await submitPastTheChecks(create);

    await waitFor(() => expect(screen.getByTestId("at-order-detail")).toHaveAttribute("data-order", "902"));
    await expect(sentLabel()).toEqual([undefined]);
  },
};
