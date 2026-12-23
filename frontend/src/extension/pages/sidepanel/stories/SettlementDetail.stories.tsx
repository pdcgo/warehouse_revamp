import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import i18n from "../../../../i18n/config";
import { formatUnixDateTimeShort } from "../../../../lib/datetime";
import { userEvent } from "../../../../lib/userEventStory";
import type { ShopeeWalletPageAnswer } from "../../../shopee/settlementReader";
import { extensionSession, inPanelFrame, withAuth } from "../../storyKit";
import { SidePanelForTab } from "../index";
import { WALLET_URL, at, openPenyelesaian, part, rowIds, serviceWorker, tx, withServiceWorker } from "./settlementKit";
import type { Lng } from "./settlementKit";

// A TRANSACTION READS AS SHOPEE'S PAGE SHOWS IT (penyelesaian-lists-shopees-income — its 🔄 of that name; owner: "why i
// found {"free_sample_order_id":…}", then "implement view"): each row named by its TYPE in Shopee's own words (the same
// in both panel languages), Shopee's note never drawn raw — its labelled fields in Shopee's words, an unknown key left
// out —, and a tap opening the transaction's detail in place. The live panel's tab over the shared fakes
// (./settlementKit.tsx), one page of MADE-UP transactions: an order's income, a 464 whose note is JSON (with a key
// Shopee does not label), a withdrawal, an adjustment whose note repeats its order and names a tracking number, and a
// type the page does not name with a plain-text note. Every story at 400px, English and Indonesian.

const ORDER_INCOME = "7700000000000010101";
const FREE_SAMPLE = "7700000000000010464";
const WITHDRAWAL = "7700000000000014000";
const ADJUSTMENT = "7700000000000010401";
const UNKNOWN = "7700000000000010478";

const FREE_SAMPLE_ORDER = "1700000000000000464";
const TRACKING = "SPXID0000000000401";
const PLAIN_NOTE = "Catatan contoh untuk tipe baru";

/** The page: one of each kind, newest first, no more after it. */
function wallet(): ShopeeWalletPageAnswer {
  return {
    signedIn: true,
    given: true,
    nextCursor: "",
    hasMore: false,
    transactions: [
      tx(ORDER_INCOME, 101, 2, 98_500, at(10), {
        order_id: 900000011,
        order_sn: "261202SWXD0001",
        user_name: "pembeli.tiga",
        product_name: "Kemeja Flanel Kotak",
        item_length: 3,
      }),
      tx(FREE_SAMPLE, 464, 3, -12_000, at(9), { comment: `{"free_sample_order_id":"${FREE_SAMPLE_ORDER}","internal_flag":"x7"}` }),
      tx(WITHDRAWAL, 4000, 3, -300_000, at(8)),
      tx(ADJUSTMENT, 401, 2, 7_500, at(7), { order_sn: "261202SWXD0002", comment: `{"order_sn":"261202SWXD0002","tracking_number":"${TRACKING}"}` }),
      tx(UNKNOWN, 478, 2, 1_000, at(6), { comment: ` ${PLAIN_NOTE} ` }),
    ],
  };
}

const meta = {
  title: "Extension/Side Panel/Penyelesaian Transaction",
  component: SidePanelForTab,
  decorators: [inPanelFrame, withAuth, withServiceWorker],
  args: { url: WALLET_URL },
  beforeEach: () => {
    extensionSession(true);
    serviceWorker(wallet);
    const warn = spyOn(console, "warn").mockImplementation(() => {});

    return () => warn.mockRestore();
  },
} satisfies Meta<typeof SidePanelForTab>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A detail's own part, by Shopee's transaction id. */
const detail = (canvas: ReturnType<typeof within>, id: string, suffix = "") => canvas.getByTestId(`swx-settlement-detail-${id}${suffix}`);
/** A detail's field, by its key. */
const field = (canvas: ReturnType<typeof within>, id: string, key: string) => detail(canvas, id, `-field-${key}`);

// ── Each row: Shopee's title for its type, the note's first labelled field ────────────────────────────────────────────

async function titlesAndNotes(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await openPenyelesaian(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-rows")).toBeVisible(), { timeout: 5000 });
  await expect(rowIds(canvas)).toEqual([ORDER_INCOME, FREE_SAMPLE, WITHDRAWAL, ADJUSTMENT, UNKNOWN]);

  // Each named by its type in Shopee's own words — the same in both languages; a type the page does not name, by its
  // number in the panel's language.
  await expect(part(canvas, ORDER_INCOME, "-label")).toHaveTextContent("Penghasilan dari Pesanan #261202SWXD0001");
  await expect(part(canvas, FREE_SAMPLE, "-label")).toHaveTextContent("Adjustment for Affiliate Free Sample Shipping Fee");
  await expect(part(canvas, WITHDRAWAL, "-label")).toHaveTextContent("Penarikan");
  await expect(part(canvas, ADJUSTMENT, "-label")).toHaveTextContent("Penyesuaian oleh Shopee (Lihat Rincian)");
  await expect(part(canvas, UNKNOWN, "-label")).toHaveTextContent(i18n.t("swx:panel.settlement.type.other", { type: 478, lng }));

  // A short muted line: the note's first labelled field in Shopee's words — a field repeating the row's own order
  // number skipped —, else its plain text; no line without a note.
  await expect(part(canvas, FREE_SAMPLE, "-note")).toHaveTextContent(`Free Sample Order ID: ${FREE_SAMPLE_ORDER}`);
  await expect(part(canvas, ADJUSTMENT, "-note")).toHaveTextContent(`No. Resi: ${TRACKING}`);
  await expect(part(canvas, UNKNOWN, "-note")).toHaveTextContent(PLAIN_NOTE);
  await expect(canvas.queryByTestId(`swx-settlement-row-${ORDER_INCOME}-note`)).toBeNull();
  await expect(canvas.queryByTestId(`swx-settlement-row-${WITHDRAWAL}-note`)).toBeNull();

  // Shopee's JSON note is nowhere raw, and its key Shopee does not label is nowhere at all.
  const rows = canvas.getByTestId("swx-settlement-rows").textContent ?? "";
  await expect(rows).not.toContain("{");
  await expect(rows).not.toContain("free_sample_order_id");
  await expect(rows).not.toContain("internal_flag");
  await expect(rows).not.toContain("x7");

  // Nothing opened yet.
  await expect(canvas.queryByTestId(`swx-settlement-detail-${FREE_SAMPLE}`)).toBeNull();
  await expect(part(canvas, FREE_SAMPLE, "-toggle")).toHaveAttribute("aria-expanded", "false");

  return canvas;
}

export const TitlesAndNotes: Story = {
  name: "Each row in Shopee's words — the note never raw",
  play: async ({ canvasElement }) => {
    await titlesAndNotes(canvasElement, "en");
  },
};

export const TitlesAndNotesId: Story = {
  name: "Tiap baris dengan kata-kata Shopee (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await titlesAndNotes(canvasElement, "id");

    await expect(part(canvas, UNKNOWN, "-label")).toHaveTextContent("Transaksi 478");
  },
};

// ── The detail: a tap opens it in place ───────────────────────────────────────────────────────────────────────────────

async function detailOpened(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await openPenyelesaian(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-rows")).toBeVisible(), { timeout: 5000 });
  const label = (key: string) => i18n.t(`swx:panel.settlement.detail.${key}`, { lng });

  // Copying the order number copies — it opens nothing.
  await userEvent.click(part(canvas, ORDER_INCOME, "-order"));
  await expect(canvas.queryByTestId(`swx-settlement-detail-${ORDER_INCOME}`)).toBeNull();

  // The order's income: No. Transaksi (copy), its title, when, how much, the order (copy), buyer and product.
  await userEvent.click(part(canvas, ORDER_INCOME, "-label"));
  await waitFor(() => expect(detail(canvas, ORDER_INCOME)).toBeVisible(), { timeout: 5000 });
  await expect(part(canvas, ORDER_INCOME, "-toggle")).toHaveAttribute("aria-expanded", "true");
  await expect(field(canvas, ORDER_INCOME, "transaction")).toHaveTextContent(i18n.t("swx:panel.settlement.detail.transaction", { lng }));
  await expect(detail(canvas, ORDER_INCOME, "-field-transaction-copy")).toHaveTextContent(ORDER_INCOME);
  await expect(field(canvas, ORDER_INCOME, "type")).toHaveTextContent(`${label("type")}Penghasilan dari Pesanan #261202SWXD0001`);
  await expect(field(canvas, ORDER_INCOME, "time")).toHaveTextContent(`${label("time")}${formatUnixDateTimeShort(BigInt(at(10)))}`);
  await expect(field(canvas, ORDER_INCOME, "amount")).toHaveTextContent(`${label("amount")}+Rp 98.500`);
  await expect(detail(canvas, ORDER_INCOME, "-field-order-copy")).toHaveTextContent("261202SWXD0001");
  await expect(field(canvas, ORDER_INCOME, "buyer")).toHaveTextContent(`${label("buyer")}pembeli.tiga`);
  await expect(field(canvas, ORDER_INCOME, "product")).toHaveTextContent(
    `${label("product")}Kemeja Flanel Kotak ${i18n.t("swx:panel.list.more", { n: 2, lng })}`,
  );

  // Tapped again, it closes.
  await userEvent.click(part(canvas, ORDER_INCOME, "-label"));
  await waitFor(() => expect(canvas.queryByTestId(`swx-settlement-detail-${ORDER_INCOME}`)).toBeNull());

  // The adjustment, from the keyboard: the note's tracking number under Shopee's label; its order once, as the row's.
  part(canvas, ADJUSTMENT, "-toggle").focus();
  await userEvent.keyboard("{Enter}");
  await waitFor(() => expect(detail(canvas, ADJUSTMENT)).toBeVisible(), { timeout: 5000 });
  await expect(field(canvas, ADJUSTMENT, "tracking_number")).toHaveTextContent(`No. Resi${TRACKING}`);
  await expect(detail(canvas, ADJUSTMENT, "-field-order-copy")).toHaveTextContent("261202SWXD0002");
  await expect(canvas.queryByTestId(`swx-settlement-detail-${ADJUSTMENT}-field-order_sn`)).toBeNull();
  await userEvent.keyboard(" ");
  await waitFor(() => expect(canvas.queryByTestId(`swx-settlement-detail-${ADJUSTMENT}`)).toBeNull());

  // A type the page does not name: its number, and its plain-text note under the panel's Note.
  await userEvent.click(part(canvas, UNKNOWN, "-label"));
  await waitFor(() => expect(detail(canvas, UNKNOWN)).toBeVisible(), { timeout: 5000 });
  await expect(field(canvas, UNKNOWN, "type")).toHaveTextContent(i18n.t("swx:panel.settlement.type.other", { type: 478, lng }));
  await expect(field(canvas, UNKNOWN, "note")).toHaveTextContent(`${label("note")}${PLAIN_NOTE}`);
  await userEvent.click(part(canvas, UNKNOWN, "-label"));
  await waitFor(() => expect(canvas.queryByTestId(`swx-settlement-detail-${UNKNOWN}`)).toBeNull());

  // The 464 — left open (the picture): the note's field under Shopee's own label, its unknown key nowhere, nothing raw;
  // no order, buyer or product of its own.
  await userEvent.click(part(canvas, FREE_SAMPLE, "-label"));
  await waitFor(() => expect(detail(canvas, FREE_SAMPLE)).toBeVisible(), { timeout: 5000 });
  await expect(detail(canvas, FREE_SAMPLE, "-field-transaction-copy")).toHaveTextContent(FREE_SAMPLE);
  await expect(field(canvas, FREE_SAMPLE, "type")).toHaveTextContent("Adjustment for Affiliate Free Sample Shipping Fee");
  await expect(field(canvas, FREE_SAMPLE, "amount")).toHaveTextContent("\u2212Rp 12.000");
  await expect(field(canvas, FREE_SAMPLE, "free_sample_order_id")).toHaveTextContent(`Free Sample Order ID${FREE_SAMPLE_ORDER}`);
  await expect(canvas.queryByTestId(`swx-settlement-detail-${FREE_SAMPLE}-field-internal_flag`)).toBeNull();
  for (const absent of ["order", "buyer", "product", "note"]) {
    await expect(canvas.queryByTestId(`swx-settlement-detail-${FREE_SAMPLE}-field-${absent}`)).toBeNull();
  }
  const text = detail(canvas, FREE_SAMPLE).textContent ?? "";
  await expect(text).not.toContain("{");
  await expect(text).not.toContain("internal_flag");
  await expect(part(canvas, FREE_SAMPLE).textContent ?? "").not.toContain("{");

  return canvas;
}

export const DetailOpened: Story = {
  name: "A tap opens a transaction's detail",
  play: async ({ canvasElement }) => {
    const canvas = await detailOpened(canvasElement, "en");

    await expect(field(canvas, FREE_SAMPLE, "transaction")).toHaveTextContent("Transaction No.");
  },
};

export const DetailOpenedId: Story = {
  name: "Ketuk membuka rincian transaksi (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await detailOpened(canvasElement, "id");

    await expect(field(canvas, FREE_SAMPLE, "transaction")).toHaveTextContent("No. Transaksi");
  },
};
