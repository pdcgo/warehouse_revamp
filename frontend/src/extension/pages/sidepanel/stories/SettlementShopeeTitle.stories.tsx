import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import i18n from "../../../../i18n/config";
import { userEvent } from "../../../../lib/userEventStory";
import type { ShopeeWalletPageAnswer } from "../../../shopee/settlementReader";
import { extensionSession, inPanelFrame, withAuth } from "../../storyKit";
import { SidePanelForTab } from "../index";
import { WALLET_URL, at, openPenyelesaian, part, rowIds, scene, serviceWorker, tx, withServiceWorker } from "./settlementKit";
import type { Lng } from "./settlementKit";

// SHOPEE'S OWN TITLE AND REASON ARE READ TOO (penyelesaian-lists-shopees-income — its 🔄 of that name): the wallet
// reader hands back Shopee's `txn_title` — a KEY of the wallet page's catalogue — and `reason`. A row is titled by
// Shopee's own title when the reader found its key's words in the tab's catalogue files (placeholders filled from the
// row, never a brace), else by the panel's table for that key, else by its type as before — the four types the page
// does not name still read "Transaksi <type>"; Shopee's reason shows as "Alasan Penyesuaian" (Shopee's word in both
// languages) in the detail and as the row's muted line when its note has no labelled field. The live panel's tab over
// the shared fakes (./settlementKit.tsx): the fake tab answers the reader's shape, so the found catalogue words arrive
// as the reader's raw `shopee_title`. MADE-UP keys, words and transactions — this repo is public. Every story at 400px,
// English and Indonesian.

const KEYED = "7700000000000020478";
const CATALOGUE = "7700000000000020483";
// Named types whose own title Shopee's key overrides — by the catalogue's words, by the table's.
const OVER_TYPE_BY_CATALOGUE = "7700000000000024000";
const OVER_TYPE_BY_KEY = "7700000000000020461";
const REASON = "7700000000000020401";
const REASON_AND_FIELD = "7700000000000020464";
const UNNAMED: readonly [string, number][] = [
  ["7700000000000030478", 478],
  ["7700000000000030479", 479],
  ["7700000000000030483", 483],
  ["7700000000000030484", 484],
];

const CATALOGUE_ORDER = "261203SWXT0001";
const REASON_TEXT = "Penyesuaian selisih ongkos kirim contoh";
const SECOND_REASON = "Alasan contoh kedua";
const FREE_SAMPLE_ORDER = "1700000000000020464";

/** The page: Shopee's own titles, two reasons, then the four unnamed types with nothing that names them. */
function wallet(): ShopeeWalletPageAnswer {
  return {
    signedIn: true,
    given: true,
    nextCursor: "",
    hasMore: false,
    transactions: [
      // A key the panel's table names — no catalogue needed.
      tx(KEYED, 478, 2, 2_500, at(12), { txn_title: "ps_wallet_adjustment", reason: "" }),
      // A key the table does not name, its words found in the tab's catalogue (one placeholder the row fills, one not).
      tx(CATALOGUE, 483, 3, -15_000, at(11), {
        order_sn: CATALOGUE_ORDER,
        txn_title: "swx_contoh_biaya_kampanye",
        shopee_title: "Biaya Kampanye Contoh #{order_sn} {campaign_name}",
      }),
      // A withdrawal (the table: "Penarikan") whose key's words the catalogue holds — Shopee's own title wins.
      tx(OVER_TYPE_BY_CATALOGUE, 4000, 3, -50_000, at(11), { txn_title: "swx_contoh_penarikan_otomatis", shopee_title: "Penarikan Otomatis Contoh" }),
      // A 461 (the table: "Penyesuaian oleh Shopee") whose key the table names otherwise — the key's title wins.
      tx(OVER_TYPE_BY_KEY, 461, 2, 3_000, at(11), { txn_title: "ps_wallet_adjustment" }),
      // An adjustment with Shopee's reason and no labelled note field.
      tx(REASON, 401, 2, 7_500, at(10), { order_sn: "261203SWXT0002", txn_title: "", reason: ` ${REASON_TEXT} ` }),
      // A reason beside a labelled note field — the field keeps the row's line.
      tx(REASON_AND_FIELD, 464, 3, -12_000, at(9), { comment: `{"free_sample_order_id":"${FREE_SAMPLE_ORDER}"}`, reason: SECOND_REASON }),
      // The four types the page does not name: no key, a key found nowhere, none at all, a blank one.
      tx(UNNAMED[0]![0], UNNAMED[0]![1], 2, 1_000, at(8), { txn_title: "" }),
      tx(UNNAMED[1]![0], UNNAMED[1]![1], 2, 1_100, at(7), { txn_title: "swx_tidak_ditemukan" }),
      tx(UNNAMED[2]![0], UNNAMED[2]![1], 2, 1_200, at(6)),
      tx(UNNAMED[3]![0], UNNAMED[3]![1], 2, 1_300, at(5), { txn_title: "   " }),
    ],
  };
}

const meta = {
  title: "Extension/Side Panel/Penyelesaian Shopee's Title",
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

// ── A row titled by Shopee's own key ─────────────────────────────────────────────────────────────────────────────────

async function titledByShopee(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await openPenyelesaian(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-rows")).toBeVisible(), { timeout: 5000 });
  await expect(rowIds(canvas)).toEqual([KEYED, CATALOGUE, OVER_TYPE_BY_CATALOGUE, OVER_TYPE_BY_KEY, REASON, REASON_AND_FIELD, ...UNNAMED.map(([id]) => id)]);

  // The read told the tab which keys the panel's table names (only the others are looked up in its catalogue files).
  await expect(scene.runs[0]!.knownTitleKeys).toContain("ps_wallet_adjustment");

  // An unnamed type titled by the table's words for Shopee's key — the same in both languages.
  await expect(part(canvas, KEYED, "-label")).toHaveTextContent("Penyesuaian oleh Shopee (Lihat Rincian)");
  // Shopee's own title from its catalogue: the order number filled in, the placeholder the row cannot fill left out.
  await expect(part(canvas, CATALOGUE, "-label")).toHaveTextContent(`Biaya Kampanye Contoh #${CATALOGUE_ORDER}`);
  await expect(part(canvas, CATALOGUE, "-label").textContent).toBe(`Biaya Kampanye Contoh #${CATALOGUE_ORDER}`);
  // The type's title as before when Shopee's key is blank.
  await expect(part(canvas, REASON, "-label")).toHaveTextContent("Penyesuaian oleh Shopee (Lihat Rincian)");
  // A named type's own title gives way to Shopee's key — its catalogue words, else the table's title for it.
  await expect(part(canvas, OVER_TYPE_BY_CATALOGUE, "-label").textContent).toBe("Penarikan Otomatis Contoh");
  await expect(part(canvas, OVER_TYPE_BY_KEY, "-label").textContent).toBe("Penyesuaian oleh Shopee (Lihat Rincian)");

  // The four types the page does not name still fall back to their number, in the panel's language.
  for (const [id, type] of UNNAMED) {
    await expect(part(canvas, id, "-label")).toHaveTextContent(i18n.t("swx:panel.settlement.type.other", { type, lng }));
  }

  // No brace and no catalogue key anywhere on the list.
  const rows = canvas.getByTestId("swx-settlement-rows").textContent ?? "";
  await expect(rows).not.toMatch(/[{}]/);
  await expect(rows).not.toContain("swx_contoh_biaya_kampanye");
  await expect(rows).not.toContain("ps_wallet_adjustment");
  await expect(rows).not.toContain("swx_tidak_ditemukan");

  // The catalogue's title is the detail's Tipe too — left open (the picture).
  await userEvent.click(part(canvas, CATALOGUE, "-label"));
  await waitFor(() => expect(detail(canvas, CATALOGUE)).toBeVisible(), { timeout: 5000 });
  await expect(detail(canvas, CATALOGUE, "-field-type")).toHaveTextContent(`Biaya Kampanye Contoh #${CATALOGUE_ORDER}`);
  await expect(canvas.queryByTestId(`swx-settlement-detail-${CATALOGUE}-field-reason`)).toBeNull();

  return canvas;
}

export const TitledByShopee: Story = {
  name: "A row titled by Shopee's own key",
  play: async ({ canvasElement }) => {
    const canvas = await titledByShopee(canvasElement, "en");

    await expect(part(canvas, UNNAMED[3]![0], "-label")).toHaveTextContent("Transaction 484");
  },
};

export const TitledByShopeeId: Story = {
  name: "Baris dengan judul dari kunci Shopee (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await titledByShopee(canvasElement, "id");

    await expect(part(canvas, UNNAMED[3]![0], "-label")).toHaveTextContent("Transaksi 484");
  },
};

// ── Shopee's reason: "Alasan Penyesuaian" ────────────────────────────────────────────────────────────────────────────

async function reasonShown(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await openPenyelesaian(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-rows")).toBeVisible(), { timeout: 5000 });
  const label = i18n.t("swx:panel.settlement.detail.reason", { lng });

  // Shopee's word in both languages.
  await expect(label).toBe("Alasan Penyesuaian");

  // The row's muted line: the reason under its label when the note has no labelled field …
  await expect(part(canvas, REASON, "-note")).toHaveTextContent(`Alasan Penyesuaian: ${REASON_TEXT}`);
  // … while a labelled field keeps the line.
  await expect(part(canvas, REASON_AND_FIELD, "-note")).toHaveTextContent(`Free Sample Order ID: ${FREE_SAMPLE_ORDER}`);
  // A row with no reason and no note has no line.
  await expect(canvas.queryByTestId(`swx-settlement-row-${KEYED}-note`)).toBeNull();

  // The detail: the reason under "Alasan Penyesuaian", beside the note's labelled field.
  await userEvent.click(part(canvas, REASON_AND_FIELD, "-label"));
  await waitFor(() => expect(detail(canvas, REASON_AND_FIELD)).toBeVisible(), { timeout: 5000 });
  await expect(detail(canvas, REASON_AND_FIELD, "-field-free_sample_order_id")).toHaveTextContent(`Free Sample Order ID${FREE_SAMPLE_ORDER}`);
  await expect(detail(canvas, REASON_AND_FIELD, "-field-reason")).toHaveTextContent(`Alasan Penyesuaian${SECOND_REASON}`);
  await userEvent.click(part(canvas, REASON_AND_FIELD, "-label"));
  await waitFor(() => expect(canvas.queryByTestId(`swx-settlement-detail-${REASON_AND_FIELD}`)).toBeNull());

  // A row with no reason: no Alasan Penyesuaian line.
  await userEvent.click(part(canvas, KEYED, "-label"));
  await waitFor(() => expect(detail(canvas, KEYED)).toBeVisible(), { timeout: 5000 });
  await expect(canvas.queryByTestId(`swx-settlement-detail-${KEYED}-field-reason`)).toBeNull();
  await userEvent.click(part(canvas, KEYED, "-label"));
  await waitFor(() => expect(canvas.queryByTestId(`swx-settlement-detail-${KEYED}`)).toBeNull());

  // The adjustment — left open (the picture): its reason trimmed, under Shopee's word.
  await userEvent.click(part(canvas, REASON, "-label"));
  await waitFor(() => expect(detail(canvas, REASON)).toBeVisible(), { timeout: 5000 });
  await expect(detail(canvas, REASON, "-field-reason")).toHaveTextContent(`Alasan Penyesuaian${REASON_TEXT}`);
  await expect(detail(canvas, REASON, "-field-type")).toHaveTextContent("Penyesuaian oleh Shopee (Lihat Rincian)");

  return canvas;
}

export const ReasonShown: Story = {
  name: "An adjustment with Alasan Penyesuaian",
  play: async ({ canvasElement }) => {
    const canvas = await reasonShown(canvasElement, "en");

    await expect(detail(canvas, REASON, "-field-type")).toHaveTextContent("Type");
  },
};

export const ReasonShownId: Story = {
  name: "Penyesuaian dengan Alasan Penyesuaian (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await reasonShown(canvasElement, "id");

    await expect(detail(canvas, REASON, "-field-type")).toHaveTextContent("Tipe");
  },
};
