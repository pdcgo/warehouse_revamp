import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { callsOf } from "../../../../../.storybook/holdRpc";
import { documentClient, orderDraftClient } from "../../../../api/clients";
import i18n from "../../../../i18n/config";
import { OrderStatus } from "../../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../../lib/userEventStory";
import type { DraftPush } from "../../../shopee/draftPush";
import { extensionSession, inPanelFrame, sampleOrder, withAuth } from "../../storyKit";
import { SidePanel } from "../index";
import { AT, holding, system } from "./systemMarks";
import type { SystemDraft, SystemFile, SystemOrder } from "./systemMarks";

// THE ORDER CARD UPLOADS THE LABEL FILE (the-panel-uploads-the-label-file, docs/technical/frontend/
// san_warehouse_extension_decision.md, owner A) — wherever the Shopee order stands in our system for the panel's team:
//   none / a Draf mark  a File resi field in the send area (the web app's ReceiptUpload): Kirim sebagai Draf carries an
//                       attached file as the push's `receipt`; under a Draf mark the field opens on the draft's own file
//                       and Perbarui Draf sends it only when it differs — unchanged → left out, removed → sent empty
//   an order's mark     Unggah Resi (no file on the order) / Ganti Resi (one attached) beside Buka Pesanan, while ONE
//                       order holds the number in pending / processed / picked: the web app's Edit Resi dialog →
//                       OrderReceiptUpdate, the marks re-read after
// "Our system" is the Marks stories' fake (./systemMarks.ts — the drafts' files, the orders' detail and Edit Resi); the
// push is a story-side fake on the app's own client answering as order_draft_push.go does since selling `00062`: a new
// draft takes the sent file, a re-push writes it only when sent (an empty id clears). The upload is Storybook's own
// in-process document_service (stubTransport.ts *UPLOADS*). MADE-UP orders, drafts, numbers and files only. 400px,
// English and Indonesian.

const meta = {
  title: "Extension/Side Panel/Label File",
  component: SidePanel,
  decorators: [inPanelFrame, withAuth],
  args: { page: { kind: "order", read: sampleOrder } },
  beforeEach: () => {
    extensionSession(true);
  },
} satisfies Meta<typeof SidePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

const ORDER_SN = sampleOrder.orderSn;
const NO_FILE: SystemFile = { documentId: "", filename: "", mimeType: "" };
const DRAFTS_FILE: SystemFile = { documentId: "doc-draft-5301", filename: "label-261202SWXA0001.pdf", mimeType: "application/pdf" };

/** A made-up label: a PDF the person picks. */
const labelPdf = (name = "resi-shopee-261202SWXA0001.pdf") => new File(["%PDF-1.4 made-up label"], name, { type: "application/pdf" });

/** The pushes the panel made, each its request. */
const pushes = () => callsOf(orderDraftClient.orderDraftPush).map((call) => call[0] as DraftPush);

/** A `beforeEach`: our system holds these (the mark reads answer from them) and OrderDraftPush answers as the handler
 *  does — an existing draft of the team on the same source + number is UPDATED (`created: false`, its id; its file
 *  written only when one is sent, an empty id clearing it), else a new one (draft 901) takes the sent file. */
function holdingAndPushing(orders: SystemOrder[], drafts: SystemDraft[]) {
  const hold = holding(orders, drafts);

  return () => {
    const restoreReads = hold();
    const push = spyOn(orderDraftClient, "orderDraftPush").mockImplementation((async (req: DraftPush) => {
      const sent = req.receipt === undefined ? undefined : { documentId: req.receipt.documentId ?? "", filename: req.receipt.filename ?? "", mimeType: req.receipt.mimeType ?? "" };
      const existing = system.drafts.find((d) => d.ref === req.externalId && (d.teamId ?? 12n) === req.teamId);
      if (existing) {
        if (sent !== undefined) {
          system.drafts = system.drafts.map((d) => (d === existing ? { ...d, receipt: sent.documentId === "" ? NO_FILE : sent } : d));
        }

        return { created: false, draft: { id: existing.id } };
      }

      system.drafts = [
        ...system.drafts,
        { ref: req.externalId ?? "", id: 901n, at: AT, shopId: req.shopId ?? 0n, teamId: req.teamId, receipt: sent ?? NO_FILE },
      ];

      return { created: true, draft: { id: 901n } };
    }) as never);

    return () => {
      push.mockRestore();
      restoreReads();
    };
  };
}

const tr = (lng: "en" | "id") => (key: string, options?: Record<string, unknown>) => i18n.t(key, { lng, ...options });

/** Send To filled with its obvious answers and the mark read answered — the button ready. */
async function sendToFilled(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(system.draftAsks).toHaveLength(1), { timeout: 5000 });
  await waitFor(() => expect(within(canvas.getByTestId("swx-send-shop")).getByRole("combobox")).toHaveValue("Melati Official"), {
    timeout: 5000,
  });
  await waitFor(() => expect(canvas.getByTestId("swx-send")).toBeEnabled(), { timeout: 5000 });

  return canvas;
}

/** Picks a file in the send area's File resi field and waits until it is attached (uploaded). */
async function attachInSendArea(canvasElement: HTMLElement, file: File) {
  const input = canvasElement.querySelector<HTMLInputElement>('[data-testid="swx-send-receipt"] input[type="file"]');
  await expect(input).not.toBeNull();
  await userEvent.upload(input as HTMLInputElement, file, { applyAccept: false });

  const field = within(canvasElement).getByTestId("swx-send-receipt");
  await waitFor(() => expect(within(field).getByTestId("order-receipt-attached")).toHaveTextContent(file.name), { timeout: 5000 });
}

/** The field's label, its file and its pick button in `lng`. */
async function fieldShows(canvasElement: HTMLElement, lng: "en" | "id", state: "none" | "draft" | "picked", filename?: string) {
  const t = tr(lng);
  const canvas = within(canvasElement);
  const field = canvas.getByTestId("swx-send-receipt");

  await expect(field).toHaveAttribute("data-file", state);
  await expect(field.closest("[class*='field__root']")).toHaveTextContent(t("orders.editReceipt.file"));
  if (filename === undefined) {
    await expect(within(field).queryByTestId("order-receipt-attached")).toBeNull();
    await expect(within(field).getByTestId("order-receipt-pick")).toHaveTextContent(t("orders.receiptAttach"));
  } else {
    await expect(within(field).getByTestId("order-receipt-attached")).toHaveTextContent(filename);
    await expect(within(field).getByTestId("order-receipt-pick")).toHaveTextContent(t("orders.receiptReplace"));
  }
}

// ── No mark: Kirim sebagai Draf carries the file ─────────────────────────────────────────────────────────────────

async function noneAttachSends(canvasElement: HTMLElement, lng: "en" | "id") {
  const t = tr(lng);
  const canvas = await sendToFilled(canvasElement);

  await fieldShows(canvasElement, lng, "none");
  await attachInSendArea(canvasElement, labelPdf());
  await fieldShows(canvasElement, lng, "picked", "resi-shopee-261202SWXA0001.pdf");

  await userEvent.click(canvas.getByTestId("swx-send"));
  await waitFor(() => expect(canvas.getByTestId("swx-send-created")).toHaveTextContent(t("swx:panel.send.created")), { timeout: 5000 });

  // The push carries the uploaded document — its id, its name and its kind.
  await expect(pushes()).toHaveLength(1);
  await expect(pushes()[0]?.receipt?.documentId).toMatch(/^stub-upload-/);
  await expect(pushes()[0]?.receipt?.filename).toBe("resi-shopee-261202SWXA0001.pdf");
  await expect(pushes()[0]?.receipt?.mimeType).toBe("application/pdf");

  // The marks read again: the card turns Draf, and the new draft holds that file.
  await waitFor(() => expect(canvas.getByTestId(`swx-mark-${ORDER_SN}`)).toHaveAttribute("data-state", "draft"), { timeout: 5000 });
  await expect(system.drafts.find((d) => d.id === 901n)?.receipt?.documentId).toBe(pushes()[0]?.receipt?.documentId);

  return canvas;
}

export const NoneAttachSends: Story = {
  name: "None — a file attached rides on Send as Draft",
  beforeEach: holdingAndPushing([], []),
  play: async ({ canvasElement }) => {
    await noneAttachSends(canvasElement, "en");
  },
};

export const NoneAttachSendsId: Story = {
  name: "None — File resi ikut Kirim sebagai Draf (id)",
  beforeEach: holdingAndPushing([], []),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await noneAttachSends(canvasElement, "id");

    // Send Again after the marks read Draf: the same file is the draft's now — left out.
    await waitFor(() => expect(canvas.getByTestId("swx-send-again")).toBeEnabled(), { timeout: 5000 });
    await userEvent.click(canvas.getByTestId("swx-send-again"));
    await waitFor(() => expect(pushes()).toHaveLength(2), { timeout: 5000 });
    await expect("receipt" in pushes()[1]!).toBe(false);
  },
};

export const NoneWithoutFile: Story = {
  name: "None, no file — the push leaves it out (id)",
  beforeEach: holdingAndPushing([], []),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await sendToFilled(canvasElement);

    await fieldShows(canvasElement, "id", "none");
    await userEvent.click(canvas.getByTestId("swx-send"));
    await waitFor(() => expect(canvas.getByTestId("swx-send-created")).toBeVisible(), { timeout: 5000 });
    await expect("receipt" in pushes()[0]!).toBe(false);
  },
};

export const UploadingHoldsTheButton: Story = {
  name: "While the file uploads — the button waits",
  beforeEach: () => {
    const restore = holdingAndPushing([], [])();
    const confirm = documentClient.confirmUpload.bind(documentClient);
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const spy = spyOn(documentClient, "confirmUpload").mockImplementation((async (...args: Parameters<typeof confirm>) => {
      await gate;

      return confirm(...args);
    }) as never);

    return () => {
      release();
      spy.mockRestore();
      restore();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = await sendToFilled(canvasElement);
    const input = canvasElement.querySelector<HTMLInputElement>('[data-testid="swx-send-receipt"] input[type="file"]');
    await userEvent.upload(input as HTMLInputElement, labelPdf(), { applyAccept: false });

    // The upload is out and held: the pick shows it is busy, and no push can leave without the file.
    await waitFor(() => expect(within(canvas.getByTestId("swx-send-receipt")).getByTestId("order-receipt-pick")).toHaveAttribute("data-loading"), {
      timeout: 5000,
    });
    await expect(canvas.getByTestId("swx-send")).toBeDisabled();
    await expect(pushes()).toHaveLength(0);
  },
};

// ── A Draf mark: the field opens on the draft's file; Perbarui Draf sends it only when it differs ───────────────────

const DRAFT_WITH_FILE: SystemDraft = { ref: ORDER_SN, id: 5301n, at: AT, shopId: 21n, receipt: DRAFTS_FILE };

async function draftOpensOnItsFile(canvasElement: HTMLElement, lng: "en" | "id") {
  const t = tr(lng);
  const canvas = await sendToFilled(canvasElement);

  await expect(canvas.getByTestId("swx-send")).toHaveAttribute("data-mode", "update");
  await expect(canvas.getByTestId("swx-send")).toHaveTextContent(t("swx:panel.send.update"));
  await fieldShows(canvasElement, lng, "draft", DRAFTS_FILE.filename);

  return canvas;
}

export const DraftOpensOnItsFile: Story = {
  name: "A draft — the field opens on its file; Update Draft leaves it out",
  beforeEach: holdingAndPushing([], [DRAFT_WITH_FILE]),
  play: async ({ canvasElement }) => {
    const canvas = await draftOpensOnItsFile(canvasElement, "en");

    // Unchanged: the push carries no file, so a push for a resi Shopee gave later never touches it.
    await userEvent.click(canvas.getByTestId("swx-send"));
    await waitFor(() => expect(canvas.getByTestId("swx-send-updated")).toBeVisible(), { timeout: 5000 });
    await expect("receipt" in pushes()[0]!).toBe(false);
    await expect(system.drafts[0]?.receipt).toEqual(DRAFTS_FILE);
  },
};

export const DraftOpensOnItsFileId: Story = {
  name: "A draft — File resi berisi file draf (id)",
  beforeEach: holdingAndPushing([], [DRAFT_WITH_FILE]),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await draftOpensOnItsFile(canvasElement, "id");

    await expect(canvas.getByTestId("swx-send")).toHaveTextContent("Perbarui Draf");
    await expect(within(canvas.getByTestId("swx-send-receipt")).getByTestId("order-receipt-pick")).toHaveTextContent("Ganti Resi");
  },
};

export const DraftFileReplaced: Story = {
  name: "A draft, its file replaced — Update Draft sends the new one",
  beforeEach: holdingAndPushing([], [DRAFT_WITH_FILE]),
  play: async ({ canvasElement }) => {
    const canvas = await draftOpensOnItsFile(canvasElement, "en");

    await attachInSendArea(canvasElement, labelPdf("resi-baru.pdf"));
    await fieldShows(canvasElement, "en", "picked", "resi-baru.pdf");
    await userEvent.click(canvas.getByTestId("swx-send"));
    await waitFor(() => expect(canvas.getByTestId("swx-send-updated")).toBeVisible(), { timeout: 5000 });

    await expect(pushes()[0]?.receipt?.documentId).toMatch(/^stub-upload-/);
    await expect(pushes()[0]?.receipt?.filename).toBe("resi-baru.pdf");
    await expect(system.drafts[0]?.receipt?.filename).toBe("resi-baru.pdf");
  },
};

export const DraftFileRemoved: Story = {
  name: "A draft, its file removed — Perbarui Draf sends it empty (id)",
  beforeEach: holdingAndPushing([], [DRAFT_WITH_FILE]),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await draftOpensOnItsFile(canvasElement, "id");

    await userEvent.click(within(canvas.getByTestId("swx-send-receipt")).getByTestId("order-receipt-remove"));
    await fieldShows(canvasElement, "id", "none");
    await userEvent.click(canvas.getByTestId("swx-send"));
    await waitFor(() => expect(canvas.getByTestId("swx-send-updated")).toHaveTextContent("Draf diperbarui"), { timeout: 5000 });

    // Sent EMPTY — which clears the draft's file — never left out.
    await expect(pushes()[0]?.receipt).toEqual({ documentId: "", filename: "", mimeType: "" });
    await expect(system.drafts[0]?.receipt).toEqual(NO_FILE);
  },
};

// ── An order's mark: Unggah Resi / Ganti Resi → Edit Resi ───────────────────────────────────────────────────────────

const PENDING_NO_FILE: SystemOrder = { ref: ORDER_SN, id: 4301n, status: OrderStatus.PENDING, at: AT, receiptCode: "" };
const PACKED_WITH_FILE: SystemOrder = {
  ref: ORDER_SN,
  id: 4301n,
  status: OrderStatus.PACKED,
  at: AT,
  receiptCode: "SWX00000000009T",
  receipt: { documentId: "doc-order-4301", filename: "label-lama.pdf", mimeType: "application/pdf" },
  labelPrintedAt: AT + 7200n,
};

/** The order's line with its one action beside Buka Pesanan. */
async function orderOffers(canvasElement: HTMLElement, lng: "en" | "id", file: "none" | "attached") {
  const t = tr(lng);
  const canvas = within(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("swx-card-receipt")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-card-receipt")).toHaveAttribute("data-file", file);
  await expect(canvas.getByTestId("swx-card-receipt")).toHaveTextContent(
    file === "none" ? t("swx:panel.send.uploadReceipt") : t("swx:panel.send.replaceReceipt"),
  );
  await expect(canvas.getByTestId("swx-send-open-order")).toBeVisible();
  // No send area under an order: no File resi field either.
  await expect(canvas.queryByTestId("swx-send-receipt")).toBeNull();
  await expect(canvas.queryByTestId("swx-send")).toBeNull();
  // The order's own detail said which — one read, the dialog's.
  await expect(system.detailAsks).toEqual([4301n]);

  return canvas;
}

export const OrderUploadsALabel: Story = {
  name: "An order, no file — Upload Label → Edit Resi, the marks re-read",
  beforeEach: holdingAndPushing([PENDING_NO_FILE], []),
  play: async ({ canvasElement }) => {
    const canvas = await orderOffers(canvasElement, "en", "none");

    await userEvent.click(canvas.getByTestId("swx-card-receipt"));
    const dialog = await screen.findByTestId("edit-receipt-dialog");
    await waitFor(() => expect(within(dialog).getByTestId("edit-receipt-code")).toBeVisible(), { timeout: 5000 });
    await expect(within(dialog).getByTestId("edit-receipt-save")).toBeDisabled();
    // The card's read is the dialog's: it opens on it at once, and reads the order again, fresh, as it does in the web app.
    await waitFor(() => expect(system.detailAsks).toEqual([4301n, 4301n]), { timeout: 5000 });

    const input = dialog.querySelector<HTMLInputElement>('[data-testid="order-receipt-upload"] input[type="file"]');
    await userEvent.upload(input as HTMLInputElement, labelPdf(), { applyAccept: false });
    await waitFor(() => expect(within(dialog).getByTestId("order-receipt-attached")).toHaveTextContent("resi-shopee-261202SWXA0001.pdf"), {
      timeout: 5000,
    });
    await userEvent.click(within(dialog).getByTestId("edit-receipt-save"));

    // Only what changed — the file; the number left out.
    await waitFor(() => expect(screen.queryByTestId("edit-receipt-dialog")).toBeNull(), { timeout: 5000 });
    await expect(system.receiptEdits).toHaveLength(1);
    await expect(system.receiptEdits[0]?.teamId).toBe(12n);
    await expect(system.receiptEdits[0]?.orderId).toBe(4301n);
    await expect(system.receiptEdits[0]?.receiptCode).toBeUndefined();
    await expect(system.receiptEdits[0]?.receipt?.documentId).toMatch(/^stub-upload-/);

    // The marks read again, and the order now holds a file: Replace Receipt.
    await waitFor(() => expect(system.orderAsks).toHaveLength(2), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId("swx-card-receipt")).toHaveAttribute("data-file", "attached"), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-card-receipt")).toHaveTextContent(i18n.t("swx:panel.send.replaceReceipt", { lng: "en" }));
  },
};

export const OrderUploadsALabelId: Story = {
  name: "An order, no file — Unggah Resi (id)",
  beforeEach: holdingAndPushing([PENDING_NO_FILE], []),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await orderOffers(canvasElement, "id", "none");

    await expect(canvas.getByTestId("swx-card-receipt")).toHaveTextContent("Unggah Resi");
    await userEvent.click(canvas.getByTestId("swx-card-receipt"));
    const dialog = await screen.findByTestId("edit-receipt-dialog");
    await expect(dialog).toHaveTextContent("Edit Resi");
    await waitFor(() => expect(within(dialog).getByTestId("order-receipt-pick")).toHaveTextContent("Lampirkan Resi"), { timeout: 5000 });
    // Never printed: no reprint hint.
    await expect(within(dialog).queryByTestId("edit-receipt-reprint-hint")).toBeNull();
  },
};

export const OrderReplacesItsLabel: Story = {
  name: "An order with a file, printed — Ganti Resi, the reprint hint; only the number sent (id)",
  beforeEach: holdingAndPushing([PACKED_WITH_FILE], []),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await orderOffers(canvasElement, "id", "attached");

    await expect(canvas.getByTestId("swx-card-receipt")).toHaveTextContent("Ganti Resi");
    await userEvent.click(canvas.getByTestId("swx-card-receipt"));
    const dialog = await screen.findByTestId("edit-receipt-dialog");
    await waitFor(() => expect(within(dialog).getByTestId("edit-receipt-code")).toHaveValue("SWX00000000009T"), { timeout: 5000 });
    await expect(within(dialog).getByTestId("order-receipt-attached")).toHaveTextContent("label-lama.pdf");
    await expect(within(dialog).getByTestId("edit-receipt-reprint-hint")).toBeVisible();

    const code = within(dialog).getByTestId("edit-receipt-code");
    await userEvent.clear(code);
    await userEvent.type(code, "SWX00000000010T", { delay: 10 });
    await userEvent.click(within(dialog).getByTestId("edit-receipt-save"));

    await waitFor(() => expect(screen.queryByTestId("edit-receipt-dialog")).toBeNull(), { timeout: 5000 });
    await expect(system.receiptEdits).toEqual([{ teamId: 12n, orderId: 4301n, receiptCode: "SWX00000000010T", receipt: undefined }]);
    await waitFor(() => expect(system.orderAsks).toHaveLength(2), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-card-receipt")).toHaveAttribute("data-file", "attached");
  },
};

export const OrderAfterHandover: Story = {
  name: "An order handed over — no Upload Label, nothing read",
  beforeEach: holdingAndPushing([{ ...PENDING_NO_FILE, status: OrderStatus.SHIPPING }], []),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-send-is-order")).toHaveAttribute("data-status", "shipping"), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-send-open-order")).toBeVisible();
    await expect(canvas.queryByTestId("swx-card-receipt")).toBeNull();
    await expect(system.detailAsks).toEqual([]);
  },
};

export const TwoOrdersNoUpload: Story = {
  name: "Two orders on the number — no Upload Label (whose label?)",
  beforeEach: holdingAndPushing(
    [
      { ...PENDING_NO_FILE, id: 4302n },
      { ...PENDING_NO_FILE, id: 4303n, at: AT + 3600n },
    ],
    [],
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-send-order-count")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-send-is-order")).toHaveAttribute("data-status", "pending");
    await expect(canvas.queryByTestId("swx-card-receipt")).toBeNull();
    await expect(system.detailAsks).toEqual([]);
  },
};

export const OrderDetailFails: Story = {
  name: "The order's detail did not read — no Unggah Resi (id)",
  beforeEach: () => {
    const restore = holdingAndPushing([PENDING_NO_FILE], [])();
    system.detailFailing = true;

    return restore;
  },
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-send-is-order")).toHaveAttribute("data-status", "pending"), { timeout: 5000 });
    await waitFor(() => expect(system.detailAsks.length).toBeGreaterThan(0), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-send-open-order")).toHaveTextContent("Buka Pesanan");
    await expect(canvas.queryByTestId("swx-card-receipt")).toBeNull();
  },
};
