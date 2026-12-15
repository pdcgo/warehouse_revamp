import { LiabilityPaymentStatus } from "../../gen/warehouse/liability/v1/liability_pb";
import { oneOfCodec } from "../../lib/urlState";
import type { PaymentSideTab } from "./PaymentRows";

// KEWAJIBAN ▸ PEMBAYARAN'S SECOND ROW OF TABS — by status, under BOTH *Pembayaran Saya* and *Pembayaran Tim Lain* (owner,
// each-payment-tab-splits-by-status: *"in my payment and other team payment, we have tab all, accepted, rejected, and
// cancel"*). One place for the tabs, their words, the status each asks the server for, and what an empty one says.

/** A status tab — *Semua* (every status, the waiting ones included) or one decided outcome. */
export type PaymentStatusTab = "all" | "accepted" | "rejected" | "cancelled";

export const PAYMENT_STATUS_TAB_VALUES = ["all", "accepted", "rejected", "cancelled"] as const satisfies readonly PaymentStatusTab[];

/**
 * The tabs in the owner's order. Each says the word its rows' badge says (`paymentStatus.ts`) — *Diterima*, *Ditolak*,
 * *Dibatalkan* — so a tab and the status it shows never read two ways; *Semua* is the team page's own *All*.
 */
export const PAYMENT_STATUS_TABS: { value: PaymentStatusTab; labelKey: string }[] = [
  { value: "all", labelKey: "liabilityDetail.tabAll" },
  { value: "accepted", labelKey: "liabilityDetail.statusConfirmed" },
  { value: "rejected", labelKey: "liabilityDetail.statusRejected" },
  { value: "cancelled", labelKey: "liabilityDetail.statusCancelled" },
];

/**
 * The one status a tab asks the SERVER for (`LiabilityPaymentListFilter.status`) — UNSPECIFIED for *Semua*, every status.
 * ⚠ A waiting payment (RECORDED) has no tab of its own: the owner's four give it none, so it is read under *Semua*
 * (⚠ my spec).
 */
export function statusOfTab(tab: PaymentStatusTab): LiabilityPaymentStatus {
  switch (tab) {
    case "accepted":
      return LiabilityPaymentStatus.CONFIRMED;
    case "rejected":
      return LiabilityPaymentStatus.REJECTED;
    case "cancelled":
      return LiabilityPaymentStatus.CANCELLED;
    default:
      return LiabilityPaymentStatus.UNSPECIFIED;
  }
}

/** What an empty tab says — each in its own words (an-empty-list-shows-a-hint); *Semua* keeps the page's own lines. */
export function emptyKeyOf(side: PaymentSideTab, tab: PaymentStatusTab): string {
  return EMPTY_KEYS[side][tab];
}

// Every key written out, so a reader finds each line by its name (paymentStatusTabs.test.ts checks both locales hold it).
const EMPTY_KEYS: Record<PaymentSideTab, Record<PaymentStatusTab, string>> = {
  mine: {
    all: "liabilityPayments.emptyMine",
    accepted: "liabilityPayments.emptyMineAccepted",
    rejected: "liabilityPayments.emptyMineRejected",
    cancelled: "liabilityPayments.emptyMineCancelled",
  },
  other: {
    all: "liabilityPayments.emptyOther",
    accepted: "liabilityPayments.emptyOtherAccepted",
    rejected: "liabilityPayments.emptyOtherRejected",
    cancelled: "liabilityPayments.emptyOtherCancelled",
  },
};

/** `?status=` — the open status tab in the address; anything else reads as *Semua*, which is written as no parameter. */
export const paymentStatusTabCodec = oneOfCodec(PAYMENT_STATUS_TAB_VALUES);
