import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { productCodeScenario, scanCodesForStory } from "../../../../.storybook/productCodeScenario";
import { asAdminTeam, statusChangeScenario } from "../../../../.storybook/sessionScenario";
import { userEvent } from "../../../lib/userEventStory";
import { PICK_META, WITH_101_CONFIRMED, loaded, scan } from "./kit";

// THE PICK PAGE — the count: by a scanner heard without a field, or by hand; the progress over it
// (a-product-is-fulfilled-by-scan-or-by-hand). The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/Pick/Scan",
  ...PICK_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A SCANNER IS HEARD WITHOUT A FIELD (owner: *"untuk scan tidak perlu input, dia check lewat event scan otomatis"*) —
// nothing focused, the code typed in a burst and Enter: the product counts one more, its card and the progress follow.
// Nothing is saved per scan.
export const AScannerIsHeardWithoutAField: Story = {
  name: "Scanner without a field",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByRole("textbox")).toBeNull();
    await scan("KPH-M");
    await waitFor(() => expect(canvas.getByTestId("pick-scan-line-301")).toHaveTextContent("1 / 4"));
    await expect(canvas.getByTestId("pick-line-state-301")).toHaveTextContent("Partial");
    await expect(canvas.getByTestId("pick-progress-value")).toHaveTextContent("1 / 6 items");
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

// THE SCAN'S HINT SITS UNDER THE PRODUCTS' LINE, IN A BOX, ITS ICON PULSING (owner: *"tulisan scan qr taruh di bawah produk
// submodul dengan backgrod, lalu iconnya ada bg dengan bg animasi pulse"*, the-scan-hint-pulses-under-the-products-line) —
// under *The products to pick in this session*, over the first card, on a ground of its own; the icon on a round ground
// whose ring loops. The tests run with reduced motion, which stops the ring — so the story reads that it LOOPS, not that
// it moves.
export const TheScanHint: Story = {
  name: "Scan hint",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const hint = canvas.getByTestId("pick-scan-hint");

    await expect(hint).toHaveTextContent("Scan the QR code on a product to fill it in automatically, or fill it in by hand below.");
    await expect(canvas.getByTestId("pick-products")).toContainElement(hint);
    await expect(hint.getBoundingClientRect().top).toBeGreaterThan(
      canvas.getByTestId("pick-products-line").getBoundingClientRect().bottom - 1,
    );
    await expect(hint.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      canvas.getByTestId("pick-line-301").getBoundingClientRect().top,
    );
    await expect(getComputedStyle(hint).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");

    const ring = canvas.getByTestId("pick-scan-hint-pulse");
    await expect(parseFloat(getComputedStyle(ring).borderTopLeftRadius)).toBeGreaterThanOrEqual(ring.offsetHeight / 2);
    await expect(getComputedStyle(ring).animationIterationCount).toBe("infinite");
    await expect(hint.querySelector("svg")).not.toBeNull();

    // By AWB too — the hint belongs to the products, whichever way they are read.
    await userEvent.click(canvas.getByTestId("pick-view-awb"));
    await waitFor(() => expect(canvas.getByTestId("pick-list-table")).toHaveAttribute("data-layout", "awb"));
    await expect(canvas.getByTestId("pick-scan-hint")).toBeInTheDocument();
  },
};

// …AND NOT A PERSON'S SLOW TYPING — keys further apart than a scanner's burst never build into a code.
export const SlowTypingIsNoScan: Story = {
  name: "Slow typing is no scan",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.keyboard("KPH-M{Enter}", { delay: 200 });
    await expect(canvas.getByTestId("pick-scan-line-301")).toHaveTextContent("0 / 4");
    await expect(canvas.queryByTestId("pick-scan-problem")).toBeNull();
  },
};

// A CODE OF NOTHING HERE, OR ONE TOO MANY, IS REFUSED — with the wrong sound and a sentence naming it; the count stays.
export const AWrongOrExtraItemIsRefused: Story = {
  name: "Wrong or extra refused",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await scan("NOT-HERE");
    await waitFor(() => expect(canvas.getByTestId("pick-scan-problem")).toHaveTextContent("NOT-HERE"));
    await scan("KPP-L");
    await scan("KPP-L");
    await waitFor(() => expect(canvas.getByTestId("pick-scan-problem")).toHaveTextContent("more than ordered"));
    await expect(canvas.getByTestId("pick-scan-line-302")).toHaveTextContent("1 / 1");
  },
};

// BY HAND — a card's + counts one more, − one less, and *Penuhi* the whole of it (owner: *"ada 2 cara untuk memenuhinya,
// dengan scan atau manual, tandai card yang sudah memenuhi"*). The count says where it stands — Menunggu, Sebagian, Diambil
// (owner: *"sama kaya card ada waiting sama partial"*); fulfilled, QUIETLY — the state and the border turn green, no extra
// line, so the card keeps its height (owner: *"tulisan terpenuhi membuat cardnya jadi besar"*).
export const ByHand: Story = {
  name: "By hand",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const card = canvas.getByTestId("pick-line-301");
    const state = canvas.getByTestId("pick-line-state-301");

    await expect(state).toHaveAttribute("data-state", "waiting");
    await userEvent.click(canvas.getByTestId("pick-line-inc-301"));
    await userEvent.click(canvas.getByTestId("pick-line-inc-301"));
    await userEvent.click(canvas.getByTestId("pick-line-dec-301"));
    await expect(canvas.getByTestId("pick-scan-line-301")).toHaveTextContent("1 / 4");
    await expect(canvas.getByTestId("pick-scan-line-301")).not.toHaveAttribute("data-exact");
    await expect(canvas.getByTestId("pick-line-state-301")).toHaveAttribute("data-state", "partial");
    await expect(canvas.getByTestId("pick-line-state-301")).toHaveTextContent("Partial");
    await expect(card).not.toHaveAttribute("data-fulfilled");

    const height = card.getBoundingClientRect().height;
    await userEvent.click(canvas.getByTestId("pick-line-fill-301"));
    await waitFor(() => expect(card).toHaveAttribute("data-fulfilled", "true"));
    await expect(canvas.getByTestId("pick-line-state-301")).toHaveTextContent("Picked");
    await expect(canvas.getByTestId("pick-line-state-301")).toHaveAttribute("data-state", "picked");
    await expect(Math.round(card.getBoundingClientRect().height)).toBe(Math.round(height));
    await expect(canvas.getByTestId("pick-scan-line-301")).toHaveTextContent(/^4 \/ 4$/);
    await expect(canvas.getByTestId("pick-scan-line-301")).toHaveAttribute("data-exact", "true");
    await expect(canvas.getByTestId("pick-line-inc-301")).toBeDisabled();
    await expect(canvas.getByTestId("pick-progress-value")).toHaveTextContent("4 / 6 items");
  },
};

// THE PROGRESS IS ABOVE THE SUMMARY, WITH NO CARD AND NO BUTTON (owner: *"progress taruh atasnya summary tanpa card dan
// tanpa action, progress kiri proses ambil yang kanan adalah n/total items"*) — its state a badge BESIDE n / total, the
// same three a card says, and no sentence when it is all taken (owner: *"Semua produk sudah terpenuhi tidak perlu,
// jadikan saja badge di sebelah n/n item"*). The hint says how to fill it (owner: *"Scan qrcode pada produk untuk mengisi
// otomatis atau silahkan penuhi secara manual di bawah"*).
export const TheProgressLine: Story = {
  name: "Progress",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const progress = canvas.getByTestId("pick-progress");
    const value = canvas.getByTestId("pick-progress-value");
    const state = canvas.getByTestId("pick-progress-state");

    await expect(progress).toHaveTextContent("Picking progress");
    // The scan's hint is under the products' line now, not here (the-scan-hint-pulses-under-the-products-line).
    await expect(progress).not.toHaveTextContent("Scan the QR code");
    // A scan matches the SKU — what the sticker's QR carries — so nothing on the page is marked unbuilt
    // (the-scan-matches-the-sku).
    await expect(canvas.queryByTestId("not-implemented-barcode")).toBeNull();
    await expect(canvas.queryByTestId("not-implemented-summary")).toBeNull();
    // Rounded at its ends (owner: *"progress di atas roundednya kurang"*).
    const track = progress.querySelector<HTMLElement>("[data-part='track']")!;
    await expect(parseFloat(getComputedStyle(track).borderTopLeftRadius)).toBeGreaterThanOrEqual(track.offsetHeight / 2);
    await expect(progress.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      canvas.getByTestId("pick-summary").getBoundingClientRect().top,
    );
    await expect(within(progress).queryByRole("button")).toBeNull();

    // Beside n / total, on its line.
    await expect(state).toHaveTextContent("Waiting");
    await expect(state.getBoundingClientRect().left).toBeGreaterThan(value.getBoundingClientRect().right - 1);
    await expect(Math.abs(state.getBoundingClientRect().top - value.getBoundingClientRect().top)).toBeLessThan(8);
    await expect(canvas.queryByTestId("pick-scan-complete")).toBeNull();

    await userEvent.click(canvas.getByTestId("pick-line-fill-302"));
    await waitFor(() => expect(canvas.getByTestId("pick-progress-state")).toHaveTextContent("Partial"));

    for (const pid of ["301", "303"]) await userEvent.click(canvas.getByTestId(`pick-line-fill-${pid}`));
    await waitFor(() => expect(canvas.getByTestId("pick-progress-state")).toHaveTextContent("Picked"));
    await expect(canvas.getByTestId("pick-progress-value")).toHaveTextContent("6 / 6 items");
    await expect(canvas.getByTestId("pick-scan-complete")).toBeInTheDocument();
    await expect(progress).not.toHaveTextContent("Every product is fulfilled");
  },
};

// A PRODUCT'S FORMER CODE STILL FINDS IT (backlog #152) — the shelves wear the old sticker until the warehouse reprints. The
// codes are asked ONCE for the page's products, beside the racks, never per scan.
export const AFormerCodeStillFindsIt: Story = {
  name: "A former code finds it",
  beforeEach: () => {
    asTeam(11n)();
    WITH_101_CONFIRMED();
    return scanCodesForStory(301n, "KPH-M", "ABC-KPH-M")();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await scan("abc-kph-m");
    await waitFor(() => expect(canvas.getByTestId("pick-scan-line-301")).toHaveTextContent("1 / 4"));
    await expect(canvas.queryByTestId("pick-scan-problem")).toBeNull();
    await expect(productCodeScenario.calls).toEqual([{ teamId: 11n, productIds: [301n, 302n, 303n] }]);
  },
};

// A MONITOR READS THE WALK — no progress, no − + Penuhi, no box, and a scan counts nothing
// (the-admin-team-monitors-read-only).
export const AMonitorReadsTheWalk: Story = {
  name: "Monitor: reads only",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(11n)();
    WITH_101_CONFIRMED();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("pick-list-table")).toBeInTheDocument();
    await expect(canvas.queryByTestId("pick-progress")).toBeNull();
    await expect(canvas.queryByTestId("pick-scan-hint")).toBeNull();
    await expect(canvas.queryByTestId("pick-line-inc-301")).toBeNull();
    await expect(canvas.queryByTestId("pick-order-check-101")).toBeNull();
    await expect(canvas.queryByTestId("pick-order-set-packed")).toBeNull();

    await scan("KPH-M");
    await expect(canvas.getByTestId("pick-scan-line-301")).toHaveTextContent("0 / 4");
  },
};
