import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { moveTheClock } from "../../../../../.storybook/heldClock";
import i18n from "../../../../i18n/config";
import { formatUnixDateTime, formatUnixDateTimeShort } from "../../../../lib/datetime";
import { userEvent } from "../../../../lib/userEventStory";
import type { WalletTransaction } from "../../../shopee/settlement";
import type { ShopeeWalletPageAnswer, ShopeeWalletPageRun } from "../../../shopee/settlementReader";
import { extensionSession, inPanelFrame, withAuth } from "../../storyKit";
import { SidePanelForTab } from "../index";
import { WALLET_URL, at, openPenyelesaian, part, rowIds, scene, serviceWorker, tx, withServiceWorker } from "./settlementKit";
import type { Lng } from "./settlementKit";

// THE PENYELESAIAN TAB (penyelesaian-lists-shopees-income — Seller Centre's wallet, *Saldo Saya*): its transactions in
// the live panel (`SidePanelForTab`, here on the wallet page, which Pesanan shows as not an order), read through the SAME
// routes the service worker serves (`servedRoutes` — ShopeeSettlementService.ExtractSettlementList) over a fake Seller
// Centre tab already open, whose wallet reader answers MADE-UP transactions in the reader's own shape — page 2 only by the
// cursor page 1 answered (the fakes: ./settlementKit.tsx). `scene.runs` records each read the tab was asked (its time,
// types and cursor), so a story pins what each direction, period and "Muat Lagi" ASKS, not only what it draws. A
// transaction's words and its detail: SettlementDetail.stories.tsx. Every story at 400px, English and Indonesian.
// Made-up values only — this repo is public.

const CURSOR_2 = "cur-wallet-page-2-000000000000000000000000000000";

/** A Jakarta day `daysBack` days before today, and its WIB bounds in unix seconds — written here APART from the code
 *  under test (shopee/settlement.ts), so a period asking the wrong time fails the story. */
const wibDay = (daysBack = 0) => new Date(Date.now() + 7 * 3_600_000 - daysBack * 86_400_000).toISOString().slice(0, 10);
const startOf = (day: string) => Date.parse(`${day}T00:00:00Z`) / 1000 - 25_200;
const endOf = (day: string) => Date.parse(`${day}T00:00:00Z`) / 1000 + 86_399 - 25_200;
/** The time each period must ask: Bulan Ini the 1st–today, Minggu Ini Monday–today, 30 Hari today and 29 before. */
const expectedTime = {
  month: () => ({ beginTime: startOf(`${wibDay().slice(0, 8)}01`), endTime: endOf(wibDay()) }),
  week: () => ({ beginTime: startOf(wibDay((new Date(Date.now() + 7 * 3_600_000).getUTCDay() + 6) % 7)), endTime: endOf(wibDay()) }),
  days30: () => ({ beginTime: startOf(wibDay(29)), endTime: endOf(wibDay()) }),
};

/** Page 1 — an order's income, a withdrawal (money out, Shopee's minus), an adjustment with Shopee's words. */
const PAGE_1: WalletTransaction[] = [
  tx("7700000000000000101", 101, 2, 125_500, at(9), { order_id: 900000001, order_sn: "261201SWXW0001", user_name: "pembeli.satu", product_name: "Kaos Polos Katun", item_length: 3 }),
  tx("7700000000000004000", 4000, 3, -250_000, at(8)),
  tx("7700000000000000464", 464, 2, 4_000, at(7), { comment: "Adjustment for Affiliate Free Sample Shipping Fee" }),
];
/** Page 2 — by the cursor only: another order's income and a payment with the balance. */
const PAGE_2: WalletTransaction[] = [
  tx("7700000000000000102", 101, 2, 89_000, at(6), { order_id: 900000002, order_sn: "261201SWXW0002", user_name: "pembeli.dua" }),
  tx("7700000000000004001", 4001, 3, 15_000, at(5)),
];

/** Seller Centre's answers by request, as the real read pages them: page 2 ONLY for the top-level cursor page 1 gave. */
function sellerCentre(run: ShopeeWalletPageRun): ShopeeWalletPageAnswer {
  return run.cursor === CURSOR_2
    ? { signedIn: true, given: true, transactions: PAGE_2, nextCursor: "", hasMore: false }
    : run.cursor === undefined
      ? { signedIn: true, given: true, transactions: PAGE_1, nextCursor: CURSOR_2, hasMore: true }
      : { signedIn: true, given: false, code: 90003, message: "unknown cursor" };
}

const meta = {
  title: "Extension/Side Panel/Penyelesaian",
  component: SidePanelForTab,
  decorators: [inPanelFrame, withAuth, withServiceWorker],
  args: { url: WALLET_URL },
  beforeEach: () => {
    extensionSession(true);
    serviceWorker(sellerCentre);
    const warn = spyOn(console, "warn").mockImplementation(() => {});

    return () => warn.mockRestore();
  },
} satisfies Meta<typeof SidePanelForTab>;

export default meta;
type Story = StoryObj<typeof meta>;

// ── Semua, Bulan Ini — the wallet page's own default ───────────────────────────────────────────────────────────────

async function allThisMonth(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await openPenyelesaian(canvasElement);

  // Opens on Semua over Bulan Ini: this month in WIB, every one of the page's 50 types, 20 a page, no cursor.
  await expect(canvas.getByTestId("swx-settlement-flow-all")).toHaveAttribute("data-state", "checked");
  await expect(canvas.getByTestId("swx-settlement-period-month")).toHaveAttribute("data-state", "checked");
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-rows")).toBeVisible(), { timeout: 5000 });
  await expect(scene.runs).toHaveLength(1);
  await expect(scene.runs[0]).toMatchObject({ ...expectedTime.month(), limit: 20 });
  await expect(scene.runs[0]!.types).toHaveLength(50);
  await expect(scene.runs[0]!.types[0]).toBe(101);
  await expect(scene.runs[0]).not.toHaveProperty("cursor");

  // Both ways, in Shopee's order: money in "+Rp", money out "−Rp" — plain rupiah, never divided.
  await expect(rowIds(canvas)).toEqual(["7700000000000000101", "7700000000000004000", "7700000000000000464"]);
  await expect(part(canvas, "7700000000000000101", "-amount")).toHaveTextContent("+Rp 125.500");
  await expect(part(canvas, "7700000000000004000", "-amount")).toHaveTextContent("\u2212Rp 250.000");
  await expect(part(canvas, "7700000000000000464", "-amount")).toHaveTextContent("+Rp 4.000");

  // What each is, in Shopee's own words for its type (the same in both languages): the order's income with its number,
  // the withdrawal, the adjustment — Shopee's note never.
  await expect(part(canvas, "7700000000000000101", "-label")).toHaveTextContent("Penghasilan dari Pesanan #261201SWXW0001");
  await expect(part(canvas, "7700000000000000464", "-label")).toHaveTextContent("Adjustment for Affiliate Free Sample Shipping Fee");
  await expect(part(canvas, "7700000000000004000", "-label")).toHaveTextContent("Penarikan");

  // The order number (copy) and the buyer only on the order's row; the date and time on each.
  await expect(part(canvas, "7700000000000000101", "-order")).toHaveTextContent("261201SWXW0001");
  await expect(part(canvas, "7700000000000000101", "-buyer")).toHaveTextContent("pembeli.satu");
  await expect(canvas.queryByTestId("swx-settlement-row-7700000000000004000-order")).toBeNull();
  await expect(part(canvas, "7700000000000000101", "-date")).toHaveTextContent(formatUnixDateTimeShort(BigInt(at(9))));

  await expect(canvas.getByTestId("swx-settlement-count")).toHaveTextContent(i18n.t("swx:panel.settlement.count", { n: 3, lng }));
  await expect(canvas.getByTestId("swx-settlement-more")).toHaveTextContent(i18n.t("swx:panel.settlement.more", { lng }));

  return canvas;
}

export const AllThisMonth: Story = {
  name: "All, This Month — money in and out",
  play: async ({ canvasElement }) => {
    await allThisMonth(canvasElement, "en");
  },
};

export const AllThisMonthId: Story = {
  name: "Semua, Bulan Ini (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await allThisMonth(canvasElement, "id");

    await expect(canvas.getByTestId("swx-settlement-head")).toHaveTextContent("Transaksi");
    await expect(part(canvas, "7700000000000000101", "-label")).toHaveTextContent("Penghasilan dari Pesanan #261201SWXW0001");
    await expect(canvas.getByTestId("swx-settlement-flow")).toHaveTextContent("SemuaMasukKeluar");
  },
};

// ── Masuk / Keluar, the period, and Muat Lagi ─────────────────────────────────────────────────────────────────────────

async function filtersAndMore(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await openPenyelesaian(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-rows")).toBeVisible(), { timeout: 5000 });

  // Muat Lagi on Semua: page 2 by the cursor page 1 answered, under the rows — then no more.
  await userEvent.click(canvas.getByTestId("swx-settlement-more"));
  await waitFor(() => expect(part(canvas, "7700000000000004001")).toBeVisible(), { timeout: 5000 });
  await expect(scene.runs.at(-1)).toMatchObject({ ...expectedTime.month(), cursor: CURSOR_2 });
  await expect(rowIds(canvas)).toEqual([
    "7700000000000000101",
    "7700000000000004000",
    "7700000000000000464",
    "7700000000000000102",
    "7700000000000004001",
  ]);
  await expect(part(canvas, "7700000000000004001", "-amount")).toHaveTextContent("\u2212Rp 15.000");
  await waitFor(() => expect(canvas.queryByTestId("swx-settlement-more")).toBeNull());
  await expect(canvas.getByTestId("swx-settlement-count")).toHaveTextContent(i18n.t("swx:panel.settlement.count", { n: 5, lng }));

  // Keluar: money out only — from page 1 again (Muat Lagi back for its cursor).
  await userEvent.click(canvas.getByTestId("swx-settlement-flow-out"));
  await waitFor(() => expect(rowIds(canvas)).toEqual(["7700000000000004000"]), { timeout: 5000 });
  await expect(scene.runs.at(-1)).not.toHaveProperty("cursor");
  await expect(canvas.getByTestId("swx-settlement-more")).toBeVisible();

  // Masuk: money in only.
  await userEvent.click(canvas.getByTestId("swx-settlement-flow-in"));
  await waitFor(() => expect(rowIds(canvas)).toEqual(["7700000000000000101", "7700000000000000464"]), { timeout: 5000 });

  // Minggu Ini: Monday to today, in WIB; 30 Hari: today and the 29 days before.
  await userEvent.click(canvas.getByTestId("swx-settlement-period-week"));
  await waitFor(() => expect(scene.runs.at(-1)).toMatchObject(expectedTime.week()), { timeout: 5000 });
  await userEvent.click(canvas.getByTestId("swx-settlement-period-days30"));
  await waitFor(() => expect(scene.runs.at(-1)).toMatchObject(expectedTime.days30()), { timeout: 5000 });
  await expect(scene.runs.at(-1)).not.toHaveProperty("cursor");

  return canvas;
}

export const FiltersAndMore: Story = {
  name: "Load More, then In / Out and a period",
  play: async ({ canvasElement }) => {
    const canvas = await filtersAndMore(canvasElement, "en");

    await expect(canvas.getByTestId("swx-settlement-period")).toHaveTextContent("This MonthThis Week30 Days");
  },
};

export const FiltersAndMoreId: Story = {
  name: "Muat Lagi, lalu Masuk / Keluar dan periode (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await filtersAndMore(canvasElement, "id");

    await expect(canvas.getByTestId("swx-settlement-period")).toHaveTextContent("Bulan IniMinggu Ini30 Hari");
  },
};

export const OutNoneOnFirstPage: Story = {
  name: "Out — none on the first page, Load More finds it",
  play: async ({ canvasElement }) => {
    // Page 1 holds money in only; the withdrawal is on page 2.
    scene.answer = (run) =>
      run.cursor === CURSOR_2
        ? { signedIn: true, given: true, transactions: [PAGE_1[1]!], nextCursor: "", hasMore: false }
        : { signedIn: true, given: true, transactions: [PAGE_1[0]!, PAGE_1[2]!], nextCursor: CURSOR_2, hasMore: true };
    const canvas = await openPenyelesaian(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("swx-settlement-rows")).toBeVisible(), { timeout: 5000 });

    await userEvent.click(canvas.getByTestId("swx-settlement-flow-out"));

    // Not the empty state: a line says none so far, and Muat Lagi looks further.
    await waitFor(() => expect(canvas.getByTestId("swx-settlement-none-yet")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("swx-settlement-empty")).toBeNull();
    await userEvent.click(canvas.getByTestId("swx-settlement-more"));
    await waitFor(() => expect(part(canvas, "7700000000000004000")).toBeVisible(), { timeout: 5000 });
    await expect(scene.runs.at(-1)).toMatchObject({ cursor: CURSOR_2 });
    await expect(canvas.queryByTestId("swx-settlement-none-yet")).toBeNull();
    await waitFor(() => expect(canvas.queryByTestId("swx-settlement-more")).toBeNull());
  },
};

/** The picture's state: Keluar, page 1 and Muat Lagi under it. */
async function outPicture(canvasElement: HTMLElement) {
  const canvas = await openPenyelesaian(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-rows")).toBeVisible(), { timeout: 5000 });
  await userEvent.click(canvas.getByTestId("swx-settlement-flow-out"));
  await waitFor(() => expect(rowIds(canvas)).toEqual(["7700000000000004000"]), { timeout: 5000 });
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-more")).toBeVisible(), { timeout: 5000 });
}

export const OutPicture: Story = {
  name: "Out — money out only",
  play: async ({ canvasElement }) => {
    await outPicture(canvasElement);
  },
};

export const OutPictureId: Story = {
  name: "Keluar (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await outPicture(canvasElement);
  },
};

// ── The states ─────────────────────────────────────────────────────────────────────────────────────────────────────

async function empty(canvasElement: HTMLElement, lng: Lng) {
  // No transaction, and Shopee says no more (its cursor aside): the empty state, no Muat Lagi.
  scene.answer = () => ({ signedIn: true, given: true, transactions: [], nextCursor: "cur-again", hasMore: false });
  const canvas = await openPenyelesaian(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("swx-settlement-empty")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-settlement-empty")).toHaveTextContent(i18n.t("swx:panel.settlement.empty.title", { lng }));
  await expect(canvas.getByTestId("swx-settlement-empty")).toHaveTextContent(i18n.t("swx:panel.settlement.empty.description", { lng }));
  await expect(canvas.queryByTestId("swx-settlement-more")).toBeNull();
  await expect(canvas.queryByTestId("swx-settlement-count")).toBeNull();

  return canvas;
}

export const Empty: Story = {
  name: "No transactions",
  play: async ({ canvasElement }) => {
    await empty(canvasElement, "en");
  },
};

export const EmptyId: Story = {
  name: "No transactions (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await empty(canvasElement, "id");

    await expect(canvas.getByTestId("swx-settlement-empty")).toHaveTextContent("Belum ada transaksi");
  },
};

async function failedThenRetry(canvasElement: HTMLElement, lng: Lng) {
  // Seller Centre refuses the read once (failed_precondition, in its own words — not the sign-in), then answers.
  scene.answer = (run) => (scene.runs.length === 1 ? { signedIn: true, given: false, code: 90001, message: "wallet busy" } : sellerCentre(run));
  const canvas = await openPenyelesaian(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("swx-settlement-failed")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-settlement-failed")).toHaveTextContent(i18n.t("swx:panel.settlement.failed.title", { lng }));
  await expect(canvas.queryByTestId("swx-settlement-not-signed-in")).toBeNull();
  await expect(canvas.getByTestId("swx-settlement-retry")).toHaveTextContent(i18n.t("swx:panel.list.failed.retry", { lng }));

  // Coba Lagi reads once more: the list.
  await userEvent.click(canvas.getByTestId("swx-settlement-retry"));
  await waitFor(() => expect(part(canvas, "7700000000000000101")).toBeVisible(), { timeout: 5000 });
  await expect(scene.runs).toHaveLength(2);
  await expect(canvas.queryByTestId("swx-settlement-failed")).toBeNull();
}

export const FailedThenRetry: Story = {
  name: "Seller Centre refuses — Try Again",
  play: async ({ canvasElement }) => {
    await failedThenRetry(canvasElement, "en");
  },
};

export const FailedThenRetryId: Story = {
  name: "Seller Centre refuses — Coba Lagi (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await failedThenRetry(canvasElement, "id");
  },
};

async function notSignedIn(canvasElement: HTMLElement, lng: Lng) {
  scene.answer = () => ({ signedIn: false, reason: "the shop does not read (2 not login)" });
  const canvas = await openPenyelesaian(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("swx-settlement-not-signed-in")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-settlement-not-signed-in")).toHaveTextContent(i18n.t("swx:panel.list.notSignedIn.title", { lng }));
  await expect(canvas.getByTestId("swx-settlement-not-signed-in")).toHaveTextContent(i18n.t("swx:panel.settlement.notSignedIn", { lng }));
  await expect(canvas.queryByTestId("swx-settlement-failed")).toBeNull();
}

export const NotSignedIn: Story = {
  name: "Not signed in to Seller Centre",
  play: async ({ canvasElement }) => {
    await notSignedIn(canvasElement, "en");
  },
};

export const NotSignedInId: Story = {
  name: "Not signed in to Seller Centre (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await notSignedIn(canvasElement, "id");
  },
};

// ── When it reads ──────────────────────────────────────────────────────────────────────────────────────────────────

export const ReadsOnlyWhenOpened: Story = {
  name: "Reads only once its tab is picked — again on each pick",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The panel opens on Pesanan: Penyelesaian asks nothing.
    await waitFor(() => expect(canvas.getByTestId("swx-panel-not-order")).toBeVisible(), { timeout: 5000 });
    await new Promise((r) => setTimeout(r, 400));
    await expect(scene.runs).toEqual([]);

    // Picked: it reads.
    await userEvent.click(canvas.getByTestId("swx-tab-settlement"));
    await waitFor(() => expect(part(canvas, "7700000000000000101")).toBeVisible(), { timeout: 5000 });
    await expect(scene.runs).toHaveLength(1);

    // Back on Pesanan nothing more is read; picked again, it reads again (always fresh), its rows kept meanwhile.
    await userEvent.click(canvas.getByTestId("swx-tab-order"));
    await waitFor(() => expect(canvas.getByTestId("swx-panel-not-order")).toBeVisible(), { timeout: 5000 });
    await new Promise((r) => setTimeout(r, 200));
    await expect(scene.runs).toHaveLength(1);
    await userEvent.click(canvas.getByTestId("swx-tab-settlement"));
    await waitFor(() => expect(scene.runs).toHaveLength(2), { timeout: 5000 });
    await expect(part(canvas, "7700000000000000101")).toBeVisible();
  },
};

// ── A date past 6 months ───────────────────────────────────────────────────────────────────────────────────────────

// PAST THE 6-MONTH LINE a row's date drops its clock for its year (a-table-date-is-short-and-every-time-is-wib, 🔄
// 2026-12-12), and gives the full moment back on hover (#403). Today held at 10:00 WIB on 2 Jan 2027: last week's
// withdrawal is inside the line, June's is past it.
const OLD = Date.parse("2026-06-14T02:10:00Z") / 1000; // 14 Jun 2026 09:10 WIB
const RECENT = Date.parse("2026-12-30T03:00:00Z") / 1000; // 30 Dec 2026 10:00 WIB

export const AnOldTransactionGivesItsClockOnHover: Story = {
  name: "A date past 6 months — its year, the clock on hover",
  beforeEach: () => moveTheClock("2027-01-02T03:00:00Z"),
  play: async ({ canvasElement }) => {
    scene.answer = () => ({
      signedIn: true,
      given: true,
      transactions: [tx("7700000000000004101", 4000, 3, -50_000, RECENT), tx("7700000000000004102", 4000, 3, -75_000, OLD)],
      nextCursor: "",
      hasMore: false,
    });
    const canvas = await openPenyelesaian(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("swx-settlement-rows")).toBeVisible(), { timeout: 5000 });

    const old = part(canvas, "7700000000000004102", "-date");
    await expect(old).toHaveTextContent(/^14 Jun 2026$/);
    await expect(old).toHaveAttribute("title", formatUnixDateTime(BigInt(OLD)));
    await expect(formatUnixDateTime(BigInt(OLD))).toMatch(/09:10/);

    const recent = part(canvas, "7700000000000004101", "-date");
    await expect(recent).toHaveTextContent(/^30 Dec 10:00$/);
    await expect(recent).not.toHaveAttribute("title");
  },
};
