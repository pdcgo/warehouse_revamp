import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { moveTheClock } from "../../../../../.storybook/heldClock";
import i18n from "../../../../i18n/config";
import { formatUnixDateTime, formatUnixDateTimeShort } from "../../../../lib/datetime";
import { userEvent } from "../../../../lib/userEventStory";
import { extensionSession, inPanelFrame, withAuth } from "../../storyKit";
import { SidePanelForTab } from "../index";
import { id, scene, serviceWorker, statementRecord, withServiceWorker } from "./tiktokKit";
import {
  PAGE_URL,
  SETTLED,
  TO_SETTLE,
  answerByTab,
  boundsOf,
  listAsks,
  listed,
  openPenyelesaian,
  row,
  rowId,
  rowIds,
  secondsOf,
} from "./tiktokSettlementKit";
import type { Lng } from "./tiktokSettlementKit";

// PENYELESAIAN ON A TIKTOK SHOP TAB — THE LIST AND A ROW'S DETAIL (the-panel-also-reads-tiktok-shop, step 5 — #311):
// Seller Center's *Transaksi* page, its two tabs Selesai | Untuk Dibayar, over Shopee's periods, read through
// TiktokSettlementService.ExtractSettlementList on the SAME routes the service worker serves (./tiktokKit.tsx — the
// Transaksi reader's answer is the story's fake Seller Center tab, MADE-UP rows in the reader's own shape, mapped by the
// real mapping). Each story asserts what the reader was ASKED (the tab, the page, the period's millisecond bounds —
// counted by the story, ./tiktokSettlementKit.ts) and what the panel draws from the answer. The sync on Selesai rows has
// its own stories (TiktokSettlementSync*.stories.tsx).
// Its empty, failed and signed-out states: TiktokSettlementStates.stories.tsx. 400px (one at 360), English and
// Indonesian.

const meta = {
  title: "Extension/Side Panel/TikTok Settlement",
  component: SidePanelForTab,
  decorators: [inPanelFrame, withAuth, withServiceWorker],
  args: { url: PAGE_URL },
  beforeEach: () => {
    extensionSession(true);
    serviceWorker([]);
  },
} satisfies Meta<typeof SidePanelForTab>;

export default meta;
type Story = StoryObj<typeof meta>;

// ── Selesai ────────────────────────────────────────────────────────────────────────────────────────────────────────

async function settledList(canvasElement: HTMLElement, lng: Lng) {
  answerByTab();
  const canvas = await openPenyelesaian(canvasElement);

  // Opens on Selesai over Bulan Ini: ONE read — Seller Center's settlement_status 2, by the settlement's time, this
  // month in Jakarta milliseconds, from row 0, 20 a page. The preparing notice is gone; Shopee's list never mounts.
  await waitFor(() => expect(canvas.getByTestId("swx-tiktok-settlement-rows")).toBeVisible(), { timeout: 5000 });
  await expect(listAsks()).toEqual([{ settlementStatus: 2, from: 0, size: 20, timeKey: "settlement_time", ...boundsOf("month") }]);
  await expect(canvas.queryByTestId("swx-settlement-tiktok")).toBeNull();
  await expect(canvas.queryByTestId("swx-settlement-shopee")).toBeNull();
  await expect(canvas.getByTestId("swx-tiktok-settlement-status-settled")).toHaveAttribute("data-state", "checked");
  await expect(canvas.getByTestId("swx-tiktok-settlement-period-month")).toHaveAttribute("data-state", "checked");
  await expect(canvas.getByTestId("swx-tiktok-settlement-status-settled")).toHaveTextContent(i18n.t("swx:panel.tiktokSettlement.status.settled", { lng }));
  await expect(canvas.getByTestId("swx-tiktok-settlement-status-toSettle")).toHaveTextContent(i18n.t("swx:panel.tiktokSettlement.status.toSettle", { lng }));
  await expect(canvas.getByTestId("swx-tiktok-settlement-head")).toHaveTextContent(i18n.t("swx:panel.tiktokSettlement.title", { lng }));
  // The head counts TikTok's total for the tab — 3 here.
  await expect(canvas.getByTestId("swx-tiktok-settlement-count")).toHaveTextContent(i18n.t("swx:panel.tiktokSettlement.count", { lng, n: 3 }));

  // Each row in Seller Center's order: the settlement's date, the badge in the page's words, the ID (copy), the amount
  // signed — and no estimate mark.
  await expect(rowIds(canvas)).toEqual([rowId(1), rowId(2), rowId(3)]);
  await expect(row(canvas, 1, "-date")).toHaveTextContent(formatUnixDateTimeShort(secondsOf(SETTLED[0]!.settlement_time)));
  await expect(row(canvas, 1, "-badge")).toHaveTextContent("Pesanan");
  await expect(row(canvas, 1, "-reference")).toHaveTextContent(id(1));
  await expect(row(canvas, 1, "-amount")).toHaveTextContent("+Rp 85.000");
  await expect(row(canvas, 2, "-amount")).toHaveTextContent("+Rp 120.500");
  await expect(canvas.queryByTestId(`swx-tiktok-settlement-row-${rowId(1)}-estimated`)).toBeNull();
  await expect(canvas.queryByTestId(`swx-tiktok-settlement-row-${rowId(1)}-words`)).toBeNull();
  // Shopee's sync never mounts here — TikTok's own is in TiktokSettlementSync*.stories.tsx.
  await expect(canvas.queryByTestId("swx-settlement-sync-shop")).toBeNull();
}

export const Settled: Story = {
  name: "Selesai — this month's settlements, newest first",
  play: async ({ canvasElement }) => {
    await settledList(canvasElement, "en");
  },
};

export const SettledId: Story = {
  name: "Selesai (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await settledList(canvasElement, "id");

    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("swx-tiktok-settlement-status")).toHaveTextContent("Selesai");
    await expect(canvas.getByTestId("swx-tiktok-settlement-status")).toHaveTextContent("Untuk Dibayar");
    await expect(canvas.getByTestId("swx-tiktok-settlement-period-month")).toHaveTextContent("Bulan Ini");
    await expect(canvas.getByTestId("swx-tiktok-settlement-head")).toHaveTextContent("Transaksi");
  },
};

// ── An adjustment ──────────────────────────────────────────────────────────────────────────────────────────────────

export const Adjustment: Story = {
  name: "An adjustment — Penyesuaian and its own words",
  play: async ({ canvasElement }) => {
    answerByTab();
    const canvas = await openPenyelesaian(canvasElement);

    // TikTok's ads fee: the badge Penyesuaian (the page's word, both languages), Seller Center's own words beside it,
    // its ID, the money out "−Rp".
    await waitFor(() => expect(row(canvas, 3)).toBeVisible(), { timeout: 5000 });
    await expect(row(canvas, 3, "-badge")).toHaveTextContent("Penyesuaian");
    await expect(row(canvas, 3, "-words")).toHaveTextContent("Biaya iklan TikTok");
    await expect(row(canvas, 3, "-reference")).toHaveTextContent("ADJ000000000003");
    await expect(row(canvas, 3, "-amount")).toHaveTextContent("\u2212Rp 25.000");
  },
};

export const AdjustmentKindOnly: Story = {
  name: "An adjustment with no words of its own — the page's words for its kind",
  play: async ({ canvasElement }) => {
    scene.statement = () => listed([statementRecord(4, { trade_type: 2, trade_order_id: "", other_fee: { type: 11, starling: { starling_text: "" } } })]);
    const canvas = await openPenyelesaian(canvasElement);

    await waitFor(() => expect(row(canvas, 4, "-words")).toHaveTextContent("Penggantian Biaya Logistik"), { timeout: 5000 });
    await expect(row(canvas, 4, "-badge")).toHaveTextContent("Penyesuaian");
  },
};

// ── Untuk Dibayar ──────────────────────────────────────────────────────────────────────────────────────────────────

async function toSettle(canvasElement: HTMLElement, lng: Lng) {
  answerByTab();
  const canvas = await openPenyelesaian(canvasElement);
  await waitFor(() => expect(row(canvas, 1)).toBeVisible(), { timeout: 5000 });

  // Untuk Dibayar: a new read — settlement_status 1, by the ORDER's time — its rows dated by the order, the amount
  // marked as TikTok's estimate, why each waits in the page's words.
  await userEvent.click(canvas.getByTestId("swx-tiktok-settlement-status-toSettle"));
  await waitFor(() => expect(row(canvas, 11)).toBeVisible(), { timeout: 5000 });
  await expect(listAsks()[1]).toEqual({ settlementStatus: 1, from: 0, size: 20, timeKey: "place_time", ...boundsOf("month") });
  await expect(canvas.getByTestId("swx-tiktok-settlement")).toHaveAttribute("data-status", "toSettle");
  await expect(rowIds(canvas)).toEqual([rowId(11), rowId(12)]);
  await expect(row(canvas, 11, "-date")).toHaveTextContent(formatUnixDateTimeShort(secondsOf(TO_SETTLE[0]!.placed_time)));
  await expect(row(canvas, 11, "-estimated")).toHaveTextContent(i18n.t("swx:panel.tiktokSettlement.estimated", { lng }));
  await expect(row(canvas, 11, "-reason")).toHaveTextContent("Menunggu tiba");
  await expect(row(canvas, 12, "-reason")).toHaveTextContent("Pesanan diterima dan menunggu penyelesaian pembayaran");
  await expect(row(canvas, 12, "-amount")).toHaveTextContent("+Rp 64.000");

  // The pick is kept while the panel stays open: Pesanan and back, still Untuk Dibayar (read again — rule 10).
  await userEvent.click(canvas.getByTestId("swx-tab-order"));
  await userEvent.click(canvas.getByTestId("swx-tab-settlement"));
  await waitFor(() => expect(listAsks()).toHaveLength(3), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-tiktok-settlement-status-toSettle")).toHaveAttribute("data-state", "checked");
  await expect(listAsks()[2]).toMatchObject({ settlementStatus: 1 });
}

export const ToSettle: Story = {
  name: "Untuk Dibayar — by the order's date, estimated, with why it waits",
  play: async ({ canvasElement }) => {
    await toSettle(canvasElement, "en");
  },
};

export const ToSettleId: Story = {
  name: "Untuk Dibayar (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await toSettle(canvasElement, "id");
    await expect(within(canvasElement).getByTestId(`swx-tiktok-settlement-row-${rowId(11)}-estimated`)).toHaveTextContent("Perkiraan");
  },
};

// ── The period ─────────────────────────────────────────────────────────────────────────────────────────────────────

export const PeriodSwitch: Story = {
  name: "Another period reads again — Minggu Ini, then 30 Hari",
  play: async ({ canvasElement }) => {
    answerByTab();
    const canvas = await openPenyelesaian(canvasElement);
    await waitFor(() => expect(row(canvas, 1)).toBeVisible(), { timeout: 5000 });

    await userEvent.click(canvas.getByTestId("swx-tiktok-settlement-period-week"));
    await waitFor(() => expect(listAsks()).toHaveLength(2), { timeout: 5000 });
    await expect(listAsks()[1]).toEqual({ settlementStatus: 2, from: 0, size: 20, timeKey: "settlement_time", ...boundsOf("week") });

    await userEvent.click(canvas.getByTestId("swx-tiktok-settlement-period-days30"));
    await waitFor(() => expect(listAsks()).toHaveLength(3), { timeout: 5000 });
    await expect(listAsks()[2]).toEqual({ settlementStatus: 2, from: 0, size: 20, timeKey: "settlement_time", ...boundsOf("days30") });
    await expect(canvas.getByTestId("swx-tiktok-settlement")).toHaveAttribute("data-period", "days30");
  },
};

// ── Muat Lagi ──────────────────────────────────────────────────────────────────────────────────────────────────────

export const LoadMore: Story = {
  name: "Muat Lagi — the next 20 from TikTok's next offset",
  play: async ({ canvasElement }) => {
    const first = Array.from({ length: 20 }, (_, i) => statementRecord(i + 1));
    const second = Array.from({ length: 5 }, (_, i) => statementRecord(i + 21));
    scene.statement = (run) => ("list" in run.ask && run.ask.list.from === 20 ? listed(second, 25, false) : listed(first, 25, true));
    const canvas = await openPenyelesaian(canvasElement);

    await waitFor(() => expect(rowIds(canvas)).toHaveLength(20), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-tiktok-settlement-count")).toHaveTextContent("25");
    await userEvent.click(canvas.getByTestId("swx-tiktok-settlement-more"));

    await waitFor(() => expect(rowIds(canvas)).toHaveLength(25), { timeout: 5000 });
    await expect(listAsks().map((ask) => ask.from)).toEqual([0, 20]);
    await expect(rowIds(canvas).slice(19, 21)).toEqual([rowId(20), rowId(21)]);
    await expect(canvas.queryByTestId("swx-tiktok-settlement-more")).toBeNull();
  },
};

// ── The detail ─────────────────────────────────────────────────────────────────────────────────────────────────────

async function detail(canvasElement: HTMLElement, lng: Lng) {
  answerByTab();
  const canvas = await openPenyelesaian(canvasElement);
  await waitFor(() => expect(row(canvas, 1)).toBeVisible(), { timeout: 5000 });

  // A settled order's detail: its ID, type, the order's and the settlement's dates, Pendapatan, Biaya, the settlement
  // amount, the order number.
  await userEvent.click(row(canvas, 1, "-toggle"));
  const d = `swx-tiktok-settlement-detail-${rowId(1)}`;
  await waitFor(() => expect(canvas.getByTestId(d)).toBeVisible(), { timeout: 5000 });
  const field = (name: string) => canvas.getByTestId(`${d}-field-${name}`);
  await expect(field("reference")).toHaveTextContent(id(1));
  await expect(field("type")).toHaveTextContent("Pesanan");
  await expect(field("placed")).toHaveTextContent(formatUnixDateTimeShort(secondsOf(SETTLED[0]!.placed_time)));
  await expect(field("settled")).toHaveTextContent(formatUnixDateTimeShort(secondsOf(SETTLED[0]!.settlement_time)));
  await expect(field("earning")).toHaveTextContent("+Rp 100.000");
  await expect(field("fees")).toHaveTextContent("\u2212Rp 15.000");
  await expect(field("amount")).toHaveTextContent(i18n.t("swx:panel.tiktokSettlement.detail.amount", { lng }));
  await expect(field("amount")).toHaveTextContent("+Rp 85.000");
  await expect(field("order")).toHaveTextContent(id(1));
  await expect(canvas.queryByTestId(`${d}-field-estimated`)).toBeNull();
  await expect(canvas.queryByTestId(`${d}-field-reason`)).toBeNull();
  // The adjustment's detail names its kind and has no order.
  await userEvent.click(row(canvas, 3, "-toggle"));
  const a = `swx-tiktok-settlement-detail-${rowId(3)}`;
  await waitFor(() => expect(canvas.getByTestId(a)).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId(`${a}-field-type`)).toHaveTextContent("Penyesuaian · Biaya iklan TikTok");
  await expect(canvas.queryByTestId(`${a}-field-order`)).toBeNull();
  // Tapping the row again closes it.
  await userEvent.click(row(canvas, 1, "-toggle"));
  await waitFor(() => expect(canvas.queryByTestId(d)).toBeNull(), { timeout: 5000 });

  // An Untuk Dibayar row's detail: the ESTIMATED date and amount, and why it waits.
  await userEvent.click(canvas.getByTestId("swx-tiktok-settlement-status-toSettle"));
  await waitFor(() => expect(row(canvas, 11)).toBeVisible(), { timeout: 5000 });
  await userEvent.click(row(canvas, 11, "-toggle"));
  const e = `swx-tiktok-settlement-detail-${rowId(11)}`;
  await waitFor(() => expect(canvas.getByTestId(e)).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId(`${e}-field-estimated`)).toHaveTextContent(formatUnixDateTimeShort(secondsOf(TO_SETTLE[0]!.estimate_settle_time)));
  await expect(canvas.getByTestId(`${e}-field-reason`)).toHaveTextContent("Menunggu tiba");
  await expect(canvas.getByTestId(`${e}-field-amount`)).toHaveTextContent(i18n.t("swx:panel.tiktokSettlement.detail.estimatedAmount", { lng }));
  await expect(canvas.queryByTestId(`${e}-field-settled`)).toBeNull();
}

export const Detail: Story = {
  name: "A row's detail — Pendapatan, Biaya and the settlement amount",
  play: async ({ canvasElement }) => {
    await detail(canvasElement, "en");
  },
};

export const DetailId: Story = {
  name: "A row's detail (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await detail(canvasElement, "id");

    const canvas = within(canvasElement);
    await expect(canvas.getByTestId(`swx-tiktok-settlement-detail-${rowId(11)}-field-amount`)).toHaveTextContent("Perkiraan jumlah penyelesaian pembayaran");
  },
};

// ── The narrow column ──────────────────────────────────────────────────────────────────────────────────────────────

export const At360: Story = {
  name: "At 360 — long words wrap, nothing overflows",
  parameters: { panelWidth: 360 },
  play: async ({ canvasElement }) => {
    scene.statement = () =>
      listed([
        statementRecord(5, {
          trade_type: 2,
          trade_order_id: "0",
          other_fee: { type: 12, starling: { starling_text: "Potongan dana ditanggung penjual karena keterlambatan pengiriman pesanan" } },
        }),
        statementRecord(6, { settlement_status: 1, settlement_time: undefined, to_settle_reason: 3 }),
      ]);
    const canvas = await openPenyelesaian(canvasElement);
    await waitFor(() => expect(row(canvas, 5)).toBeVisible(), { timeout: 5000 });
    await userEvent.click(row(canvas, 5, "-toggle"));
    await waitFor(() => expect(canvas.getByTestId(`swx-tiktok-settlement-detail-${rowId(5)}`)).toBeVisible(), { timeout: 5000 });

    for (const testId of ["swx-panel", "swx-panel-settlement", "swx-tiktok-settlement", "swx-tiktok-settlement-status", "swx-tiktok-settlement-period", "swx-tiktok-settlement-rows"]) {
      const el = canvas.getByTestId(testId);
      await expect(el.scrollWidth, testId).toBeLessThanOrEqual(el.clientWidth);
    }
  },
};

// ── A date past 6 months ───────────────────────────────────────────────────────────────────────────────────────────

// PAST THE 6-MONTH LINE a row's date drops its clock for its year (a-table-date-is-short-and-every-time-is-wib, 🔄
// 2026-12-12), and gives the full moment back on hover (#403). Today held at 10:00 WIB on 2 Jan 2027: last week's
// settlement is inside the line, June's is past it. Seller Center's times are milliseconds.
const OLD_MS = Date.parse("2026-06-14T02:10:00Z"); // 14 Jun 2026 09:10 WIB
const RECENT_MS = Date.parse("2026-12-30T03:00:00Z"); // 30 Dec 2026 10:00 WIB

export const AnOldSettlementGivesItsClockOnHover: Story = {
  name: "A date past 6 months — its year, the clock on hover",
  beforeEach: () => moveTheClock("2027-01-02T03:00:00Z"),
  play: async ({ canvasElement }) => {
    scene.statement = () =>
      listed([statementRecord(21, { settlement_time: String(RECENT_MS) }), statementRecord(22, { settlement_time: String(OLD_MS) })]);
    const canvas = await openPenyelesaian(canvasElement);
    await waitFor(() => expect(row(canvas, 22)).toBeVisible(), { timeout: 5000 });

    const old = row(canvas, 22, "-date");
    await expect(old).toHaveTextContent(/^14 Jun 2026$/);
    await expect(old).toHaveAttribute("title", formatUnixDateTime(secondsOf(OLD_MS)));
    await expect(formatUnixDateTime(secondsOf(OLD_MS))).toMatch(/09:10/);

    const recent = row(canvas, 21, "-date");
    await expect(recent).toHaveTextContent(/^30 Dec 10:00$/);
    await expect(recent).not.toHaveAttribute("title");
  },
};
