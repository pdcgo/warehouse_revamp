import type { Meta } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { orderDetailExtras, orders } from "../../../../.storybook/fixtures";
import { LABEL_FILES } from "../../../../.storybook/labelFiles";
import { LocationProbe, asTeam, markerWithSearch, routedPage } from "../../../../.storybook/pageStory";
import { orderLabelScenario } from "../../../../.storybook/sessionScenario";
import { toaster } from "../../../components/feedback/Toaster";
import { userEvent } from "../../../lib/userEventStory";
import { PrintReceiptsPage } from "../index";
import { PRINTED_KEY } from "../printedStore";
import { LEGACY_UNBOXING_KEY, RESI_SETTINGS_KEY } from "../settings";

// WHAT THE PRINT PAGE'S STORIES SHARE (the-print-page-previews-each-label) — the page's stories are split by the part of
// the screen they are about (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` is what the page
// leads with, this folder one file per part. Each file keeps its own `title` literal — Storybook reads it statically —
// and spreads the rest from here. The fixture knobs return their restore, so a story leaves the fixtures as it found
// them; the handover's Per kurir stories (Pages/Warehouse Order/List) borrow `on110AsJnt`.
//
// The orders, Gudang Pusat (11)'s: 110 (Kenanga, To confirm, J&T), 103 (Melati, Packing — a reprint), 102 (Melati,
// To confirm, NO label), 101 (Melati, To confirm), and 105 (Melati, Packed — a label of TWO pages). Each label is a
// synthetic file (.storybook/labelFiles — invented names only), drawn by the page as the real ones are.

/** These orders carry a label file — on their read (OrderPrintByIds' `hasLabel`) and in OrderLabels, which reads the same file. */
export function withLabels(...ids: bigint[]): () => void {
  const before = ids.map((id) => [id.toString(), orderDetailExtras[id.toString()]] as const);
  for (const id of ids) {
    const k = id.toString();
    orderDetailExtras[k] = {
      ...(orderDetailExtras[k] ?? {}),
      receipt: { documentId: `doc-${k}`, filename: `resi-${k}.pdf`, mimeType: "application/pdf" },
    };
  }

  return () => {
    for (const [k, was] of before) {
      if (was === undefined) delete orderDetailExtras[k];
      else orderDetailExtras[k] = was;
    }
  };
}

/**
 * 110 ships with J&T (92) — its fixture names #95, an id the courier catalogue does not hold, which a badge draws as
 * `#95`. The stories show every courier by name.
 */
export function on110AsJnt(): () => void {
  const order = orders.find((o) => o.id === 110n)!;
  const was = order.shipmentChannelId;
  order.shipmentChannelId = 92n;

  return () => {
    order.shipmentChannelId = was;
  };
}

/** Lend every fixture order's label file, so the page can draw it (labelFiles/). The preview's beforeEach clears them. */
export function withLabelFiles() {
  Object.assign(orderLabelScenario.files, LABEL_FILES);
}

/** A device that never touched the print page — no settings, nothing printed in the last day. */
export function clearSettings() {
  window.localStorage.removeItem(RESI_SETTINGS_KEY);
  window.localStorage.removeItem(LEGACY_UNBOXING_KEY);
  window.localStorage.removeItem(PRINTED_KEY);
}

/** This device printed these orders of Gudang Pusat (11) — each `hoursAgo` before now. */
export function printedHere(entries: Record<string, number>) {
  const now = Date.now();
  const mine = Object.fromEntries(Object.entries(entries).map(([id, hoursAgo]) => [id, now - hoursAgo * 3600_000]));
  window.localStorage.setItem(PRINTED_KEY, JSON.stringify({ "11": mine }));
}

/** Konfirmasi Pesanan — asked BEFORE anything prints, when a To confirm order is among what prints (the-confirm-is-asked-before-printing). */
export async function confirmDialog() {
  const dialog = await screen.findByTestId("print-receipts-confirm-dialog", {}, { timeout: 4000 });
  await waitFor(() => expect(dialog).toBeVisible());
  return dialog;
}

/** Print, answering Konfirmasi Pesanan with *Hanya Cetak* — for a story about the print, not the move. */
export async function printOnly(canvas: ReturnType<typeof within>) {
  await userEvent.click(canvas.getByTestId("print-receipts-print"));
  await confirmDialog();
  await userEvent.click(screen.getByTestId("print-receipts-print-only"));
}

function routes() {
  return [
    {
      path: "/warehouse-orders/print",
      element: (
        <>
          <PrintReceiptsPage />
          <LocationProbe hidden />
        </>
      ),
    },
    markerWithSearch("/warehouse-orders", "at-warehouse-orders"),
  ];
}

export const FOUR = [110n, 103n, 102n, 101n];

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
export const AtFour = routedPage(routes(), `/warehouse-orders/print?ids=${FOUR.join(",")}`);
export const AtReprint = routedPage(routes(), "/warehouse-orders/print?ids=103");
export const AtTwoPages = routedPage(routes(), "/warehouse-orders/print?ids=105,101");
export const AtNone = routedPage(routes(), "/warehouse-orders/print");
// An order another warehouse ships — not this one's to print.
export const ELSEWHERE = orders.find((o) => o.warehouseId !== 11n && o.warehouseId !== 0n)!;
export const AtFourAndAnother = routedPage(routes(), `/warehouse-orders/print?ids=${FOUR.join(",")},${ELSEWHERE.id}`);
export const AtNothingPrintable = routedPage(routes(), "/warehouse-orders/print?ids=110,102");
export const FromTheList = routedPage(routes(), {
  pathname: "/warehouse-orders/print",
  search: "?ids=110,102",
  state: { from: "/warehouse-orders?step=toConfirm&courier=91" },
});

/** Every file's meta but its title: Gudang Pusat signed in, the labels lent, the print dialog answered. */
export const PRINT_META = {
  component: PrintReceiptsPage,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(11n)();
    // The toasts of the story before — the toaster outlives a story, and a toast's words are what a story reads.
    toaster.remove();
    // The settings are remembered on the device — every story starts from a device that never touched them.
    clearSettings();
    const restoreLabels = withLabels(110n, 103n, 105n);
    const restoreCourier = on110AsJnt();
    withLabelFiles();
    // The browser's print dialog — answered here, so a story reads what was sent to it and the run never blocks on it.
    const print = spyOn(window, "print").mockImplementation(() => {});

    return () => {
      print.mockRestore();
      restoreCourier();
      restoreLabels();
      clearSettings();
    };
  },
  render: () => <AtFour />,
} satisfies Omit<Meta<typeof PrintReceiptsPage>, "title">;

/** The page, once every chosen order is read — each with its row's label line. */
export async function page(canvasElement: HTMLElement, ids: bigint[] = FOUR) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("print-receipts-orders", {}, { timeout: 4000 });
  for (const id of ids) {
    await waitFor(() => expect(canvas.getByTestId(`print-receipts-label-${id}`)).toBeInTheDocument());
  }
  return canvas;
}

/**
 * The page, once each of these orders' labels is drawn — its first page a paper on the preview. Up to 10 s a label:
 * before each print story file's first story, pdf.js is imported, the page's worker running and every label file read
 * into the tab's cache (`.storybook/warmPdfjs.ts`, #400, #426), and on a busy PC a label then drew in at most 2.9 s
 * (#426's load loop, 20 runs; a first story's labels at most 1.2 s). Before #426 a first story could still meet a worker
 * still starting or a label file read from the server, and drew at up to 8.6 s; before #400 the run's FIRST pdf.js user
 * paid pdf.js's cold import inside its own 15 s (#390). The wait keeps the margin for a slower PC.
 */
export async function drawn(canvasElement: HTMLElement, ids: bigint[] = [110n, 103n, 101n]) {
  const canvas = within(canvasElement);
  for (const id of ids) {
    await waitFor(() => expect(canvas.getByTestId(`print-receipts-paper-${id}-1`)).toBeInTheDocument(), { timeout: 10_000 });
  }
  return canvas;
}

/** The orders as the preview lists them, top to bottom. */
export function listed(canvasElement: HTMLElement): string[] {
  return [...canvasElement.querySelectorAll("[data-testid^='print-receipts-row-']")].map(
    (el) => el.getAttribute("data-testid")!.replace("print-receipts-row-", ""),
  );
}

/** One order's print group, as its row carries it — notPrinted, printed or invalid. */
export const groupOf = (canvasElement: HTMLElement, id: bigint) =>
  within(canvasElement).getByTestId(`print-receipts-nav-${id}`).getAttribute("data-group");

/** One order's resi, for a story — returns its restore. */
export function withResi(id: bigint, receiptCode: string): () => void {
  const order = orders.find((o) => o.id === id)!;
  const was = order.receiptCode;
  order.receiptCode = receiptCode;

  return () => {
    order.receiptCode = was;
  };
}

/** A paper's size on the screen, in px. */
export function shown(el: HTMLElement): { width: number; height: number } {
  const box = el.getBoundingClientRect();
  return { width: box.width, height: box.height };
}
