import { LiabilityPaymentStatus } from "../../gen/warehouse/liability/v1/liability_pb";

// A PAYMENT'S STATUS, AS EVERY LIABILITY SCREEN NAMES IT — its words and its badge tone. One place, read by the payment
// rows (PaymentRows) on the team page and on Kewajiban ▸ Pembayaran (liability-is-its-own-menu-of-three).
export function statusKey(status: LiabilityPaymentStatus): string {
  switch (status) {
    case LiabilityPaymentStatus.RECORDED:
      return "liabilityDetail.statusRecorded";
    case LiabilityPaymentStatus.CONFIRMED:
      return "liabilityDetail.statusConfirmed";
    case LiabilityPaymentStatus.REJECTED:
      return "liabilityDetail.statusRejected";
    // The payer took it back before anybody decided (a-pending-payment-is-cancelled-by-its-selling-team).
    case LiabilityPaymentStatus.CANCELLED:
      return "liabilityDetail.statusCancelled";
    default:
      return "liabilityDetail.statusUnknown";
  }
}

export function statusPalette(status: LiabilityPaymentStatus): string {
  switch (status) {
    case LiabilityPaymentStatus.RECORDED:
      return "warning";
    case LiabilityPaymentStatus.CONFIRMED:
      return "success";
    // ⚠ RED. A refusal is an outcome the payer has to act on — re-send the slip, or the money.
    case LiabilityPaymentStatus.REJECTED:
      return "error";
    // The reject badge's tone: a claim that ended without moving money, which the payer may need to make again.
    case LiabilityPaymentStatus.CANCELLED:
      return "error";
    default:
      return "gray";
  }
}
