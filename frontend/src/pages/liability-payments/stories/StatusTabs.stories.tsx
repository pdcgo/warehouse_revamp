import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import i18n from "../../../i18n/config";
import { LiabilityPaymentSide, LiabilityPaymentStatus } from "../../../gen/warehouse/liability/v1/liability_pb";
import { statusOfTab, type PaymentStatusTab } from "../../../features/liability/paymentStatusTabs";
import { userEvent } from "../../../lib/userEventStory";
import {
  PAGE_META,
  asGudangPusatOwner,
  inTheFrame,
  lastPaymentAsk,
  listed,
  onAPhone,
  openStatus,
  rowIds,
  search,
} from "./kit";
import { testsAt } from "../../../../.storybook/testViewport";

// KEWAJIBAN ▸ PEMBAYARAN, EACH TAB SPLIT BY STATUS (owner, each-payment-tab-splits-by-status: *"in my payment and other
// team payment, we have tab all, accepted, rejected, and cancel"*; the mock accepted as drawn; then *"A"* — a fifth,
// *Menunggu*, right after Semua, where the team page's waiting cards land). Under both tabs a second row — Semua ·
// Menunggu · Diterima · Ditolak · Dibatalkan — Semua the default, holding every status, the waiting ones too; the two
// tabs ENCLOSED over it (the transfer list's Keluar · Masuk over its status row). Each status tab is the SERVER's own
// page: the page SENDS `filter.status` (Semua UNSPECIFIED), and the stub answers it — each play checks what was sent.

const tr = (key: string, options?: Record<string, unknown>) => i18n.t(key, options);

const AtPayments = inTheFrame();
const AtRejected = inTheFrame("/liability/payments?status=rejected");
const OnAPhone = onAPhone();

const meta = {
  title: "Pages/Every Team/Liability/Payments/Status Tabs",
  ...PAGE_META,
  render: () => <AtPayments />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The page's last payment read asked the server for `tab`'s status (Semua: every one) on `side`. */
async function asked(tab: PaymentStatusTab, side: LiabilityPaymentSide) {
  await waitFor(() => expect(lastPaymentAsk()?.status ?? LiabilityPaymentStatus.UNSPECIFIED).toBe(statusOfTab(tab)));
  await expect(lastPaymentAsk()?.side).toBe(side);
}

/** The address's `status` — none for Semua. The outer tab, once picked, is in it too (`?tab=`). */
const statusInTheAddress = (canvasElement: HTMLElement) => new URLSearchParams(search(canvasElement)).get("status");

/** Opens a status tab and waits for its rows (or its empty line) — the URL saying it, Semua saying nothing. */
async function openTab(canvasElement: HTMLElement, value: PaymentStatusTab) {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByTestId(`liability-payments-status-${value}`));
  await waitFor(() => expect(openStatus(canvasElement)).toBe(`liability-payments-status-${value}`));
  await waitFor(() => expect(statusInTheAddress(canvasElement)).toBe(value === "all" ? null : value));
  // The tab's focus ring off the picture.
  (document.activeElement as HTMLElement | null)?.blur();
  return canvas;
}

/**
 * 01 · MY PAYMENT, SEMUA — Toko Melati: every payment it made, newest first, the waiting one (602, *Menunggu*) included;
 * the two tabs enclosed above, the status row under them, Semua open — asked of the server as every status.
 */
export const MineAll: Story = {
  name: "My Payment — Semua",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);

    await expect(canvas.getByTestId("liability-payments-tab-mine")).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["613", "612", "611", "603", "602"]));
    await expect(openStatus(canvasElement)).toBe("liability-payments-status-all");
    await asked("all", LiabilityPaymentSide.PAID);
    // The five tabs, in the owner's order — Menunggu after Semua — each the word its rows' badge says.
    const tabs = within(canvas.getByTestId("liability-payments-mine-status-tabs")).getAllByRole("tab");
    await expect(tabs.map((tab) => tab.textContent)).toEqual([
      tr("liabilityDetail.tabAll"),
      tr("liabilityDetail.statusRecorded"),
      tr("liabilityDetail.statusConfirmed"),
      tr("liabilityDetail.statusRejected"),
      tr("liabilityDetail.statusCancelled"),
    ]);
    await expect(canvas.getByTestId("liability-payments-status-602")).toHaveTextContent(tr("liabilityDetail.statusRecorded"));
    await expect(search(canvasElement)).toBe("");
  },
};

/**
 * 01b · MY PAYMENT, MENUNGGU — what Melati paid that its creditor has not decided yet (602); the server is asked for
 * RECORDED, and the address says it.
 */
export const MineWaiting: Story = {
  name: "My Payment — Menunggu",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await openTab(canvasElement, "waiting");
    await asked("waiting", LiabilityPaymentSide.PAID);
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["602"]));
    await expect(canvas.getByTestId("liability-payments-status-602")).toHaveTextContent(tr("liabilityDetail.statusRecorded"));
  },
};

/** 02 · MY PAYMENT, DITERIMA — the two Melati's creditors accepted; the server is asked for CONFIRMED. */
export const MineAccepted: Story = {
  name: "My Payment — Diterima",
  play: async ({ canvasElement }) => {
    await listed(canvasElement);
    await openTab(canvasElement, "accepted");
    await asked("accepted", LiabilityPaymentSide.PAID);
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["612", "611"]));
  },
};

/** 03 · MY PAYMENT, DITOLAK — the one Gudang Pusat refused, its reason under the note. */
export const MineRejected: Story = {
  name: "My Payment — Ditolak",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await openTab(canvasElement, "rejected");
    await asked("rejected", LiabilityPaymentSide.PAID);
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["603"]));
    await expect(canvas.getByTestId("liability-payments-reason-603")).toBeVisible();
  },
};

/** 04 · MY PAYMENT, DIBATALKAN — the one Melati took back before Kenanga decided. */
export const MineCancelled: Story = {
  name: "My Payment — Dibatalkan",
  play: async ({ canvasElement }) => {
    await listed(canvasElement);
    await openTab(canvasElement, "cancelled");
    await asked("cancelled", LiabilityPaymentSide.PAID);
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["613"]));
  },
};

/**
 * 05 · OTHER TEAM PAYMENT, SEMUA — Gudang Pusat: the page opens here while one payment waits (its 1 on the tab and the
 * purple badge); every team's payments to it, the waiting one with its *Terima*.
 */
export const OtherAll: Story = {
  name: "Other Team Payment — Semua",
  beforeEach: asGudangPusatOwner,
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);

    await expect(canvas.getByTestId("liability-payments-tab-other")).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getByTestId("liability-payments-tab-other-count")).toHaveTextContent("1");
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["616", "615", "612", "603", "602"]));
    await expect(openStatus(canvasElement)).toBe("liability-payments-status-all");
    await asked("all", LiabilityPaymentSide.RECEIVED);
    await expect(canvas.getByTestId("liability-payments-step-602")).toBeVisible();
    // No Buat Pembayaran here — it is My Payment's.
    await expect(canvas.queryByTestId("liability-payments-add")).toBeNull();
  },
};

/** 05b · OTHER TEAM PAYMENT, MENUNGGU — what waits for Gudang Pusat's accept, its *Terima* on the row. */
export const OtherWaiting: Story = {
  name: "Other Team Payment — Menunggu",
  beforeEach: asGudangPusatOwner,
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await openTab(canvasElement, "waiting");
    await asked("waiting", LiabilityPaymentSide.RECEIVED);
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["602"]));
    await expect(canvas.getByTestId("liability-payments-step-602")).toBeVisible();
  },
};

/** 06 · OTHER TEAM PAYMENT, DITERIMA — what Gudang Pusat accepted; the waiting count stays on the tab. */
export const OtherAccepted: Story = {
  name: "Other Team Payment — Diterima",
  beforeEach: asGudangPusatOwner,
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await openTab(canvasElement, "accepted");
    await asked("accepted", LiabilityPaymentSide.RECEIVED);
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["615", "612"]));
    await expect(canvas.getByTestId("liability-payments-tab-other-count")).toHaveTextContent("1");
  },
};

/** 07 · OTHER TEAM PAYMENT, DITOLAK — what Gudang Pusat refused, its own reason under the note. */
export const OtherRejected: Story = {
  name: "Other Team Payment — Ditolak",
  beforeEach: asGudangPusatOwner,
  play: async ({ canvasElement }) => {
    await listed(canvasElement);
    await openTab(canvasElement, "rejected");
    await asked("rejected", LiabilityPaymentSide.RECEIVED);
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["603"]));
  },
};

/** 08 · OTHER TEAM PAYMENT, DIBATALKAN — Kenanga's payment, taken back before Gudang Pusat decided. */
export const OtherCancelled: Story = {
  name: "Other Team Payment — Dibatalkan",
  beforeEach: asGudangPusatOwner,
  play: async ({ canvasElement }) => {
    await listed(canvasElement);
    await openTab(canvasElement, "cancelled");
    await asked("cancelled", LiabilityPaymentSide.RECEIVED);
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["616"]));
  },
};

/** 09 · AN EMPTY STATUS TAB — nobody cancelled a payment to Melati: the tab says so in its own words. */
export const AnEmptyStatusTab: Story = {
  name: "An empty status tab",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await userEvent.click(canvas.getByTestId("liability-payments-tab-other"));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["614", "601"]));
    await openTab(canvasElement, "cancelled");
    await asked("cancelled", LiabilityPaymentSide.RECEIVED);
    await expect(await canvas.findByTestId("liability-payments-empty")).toHaveTextContent(
      tr("liabilityPayments.emptyOtherCancelled"),
    );
  },
};

/**
 * 10 · THE STATUS TAB IS IN THE ADDRESS — opened at `?status=rejected`, Ditolak is open and asked for; it stays across
 * the two tabs; Semua takes it out of the address again.
 */
export const TheStatusIsInTheAddress: Story = {
  name: "The status tab is in the address",
  render: () => <AtRejected />,
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await expect(openStatus(canvasElement)).toBe("liability-payments-status-rejected");
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["603"]));
    await asked("rejected", LiabilityPaymentSide.PAID);

    await userEvent.click(canvas.getByTestId("liability-payments-tab-other"));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["614"]));
    await asked("rejected", LiabilityPaymentSide.RECEIVED);
    await expect(openStatus(canvasElement)).toBe("liability-payments-status-rejected");
    // The status stays; the outer tab picked joins it in the address.
    await waitFor(() =>
      expect(Object.fromEntries(new URLSearchParams(search(canvasElement)))).toEqual({ status: "rejected", tab: "other" }),
    );

    await openTab(canvasElement, "all");
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["614", "601"]));
    await asked("all", LiabilityPaymentSide.RECEIVED);
  },
};

/** 11 · A PHONE — the two tabs side by side, the status row under them scrolling sideways; each payment a block. */
export const Phone: Story = {
  name: "Phone · My Payment",
  render: () => <OnAPhone />,
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await expect(canvas.getByTestId("liability-payments-list")).toHaveAttribute("data-layout", "blocks");
    await openTab(canvasElement, "accepted");
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["612", "611"]));
  },
};

/** 12 · A PHONE, OTHER TEAM PAYMENT — Gudang Pusat: the waiting one's *Terima* at its block's foot. */
export const PhoneOther: Story = {
  name: "Phone · Other Team Payment",
  render: () => <OnAPhone />,
  globals: { viewport: { value: "mobile2" } },
  beforeEach: asGudangPusatOwner,
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await expect(canvas.getByTestId("liability-payments-tab-other")).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(canvas.getByTestId("liability-payments-step-602")).toBeVisible());
  },
};

/** 13 · IN INDONESIAN — the owner's words: *Pembayaran Saya · Pembayaran Tim Lain*, *Semua · Menunggu · Diterima · Ditolak · Dibatalkan*. */
export const InIndonesian: Story = {
  name: "In Indonesian",
  globals: { ...testsAt("desktop1440"), locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await expect(canvas.getByTestId("liability-payments-tab-mine")).toHaveTextContent("Pembayaran Saya");
    await expect(canvas.getByTestId("liability-payments-tab-other")).toHaveTextContent("Pembayaran Tim Lain");
    const tabs = within(canvas.getByTestId("liability-payments-mine-status-tabs")).getAllByRole("tab");
    await expect(tabs.map((tab) => tab.textContent)).toEqual(["Semua", "Menunggu", "Diterima", "Ditolak", "Dibatalkan"]);
    await waitFor(() => expect(canvas.getByTestId("liability-payments-add")).toHaveTextContent("Buat Pembayaran"));
  },
};
