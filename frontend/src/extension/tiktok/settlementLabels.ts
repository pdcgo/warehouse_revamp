// SELLER CENTER'S OWN WORDS FOR THE TRANSAKSI PAGE (the-panel-also-reads-tiktok-shop, its 🔄 *Step 5's probe*) — the
// badges, the adjustment kinds and the reasons an *Untuk Dibayar* row waits, in the page's Indonesian, shown AS THEY ARE
// in both panel languages (as Shopee's wallet titles, shopee/walletLabels.ts). Pure, unit-tested.
//
// SOURCE: the Transaksi page's own catalogue (`__STARLING_DEVTOOLS_I18N`, language id-ID) and its bundle's enums, read
// in the owner's signed-in Seller Center on 2026-12-11 by the #311 probe (labels only — no row value). Each entry names
// the catalogue key it was read from. No English catalogue was loaded by the page (en-US: 0 hits), so there is no
// English copy to switch to.

/** The page's badge for a row's `trade_type`: its type column's words (the page's `Sa` badge — an order *Pesanan*;
 *  every adjustment-like type *Penyesuaian*, the bundle's case list for `earning_list_settled_detail_adjustments_app`:
 *  2 adjustment, 8 negative-balance deduction, 9 GMV payment for ads, 11 GMV payment for FBT, 12 FBT compensation,
 *  16 package purchase deduction, 18 GNE penalty; 3 rebate *Diskon*; 5 / 6 reserve hold / release *Cadangan*). A type
 *  not here has no words — the panel names it by its number. */
export const TRADE_TYPE_LABELS: Readonly<Record<number, string>> = {
  1: "Pesanan", // statement_table_type_order
  2: "Penyesuaian", // settled_statements_table_adjustments
  3: "Diskon", // finance_statement_label_rebate
  5: "Cadangan", // finance_payments_table_type_reserve
  6: "Cadangan", // finance_payments_table_type_reserve
  8: "Penyesuaian", // earning_list_settled_detail_adjustments_app
  9: "Penyesuaian",
  11: "Penyesuaian",
  12: "Penyesuaian",
  16: "Penyesuaian",
  18: "Penyesuaian",
};

/** The trade type of an ORDER row — the one type whose id is an order number. */
export const TRADE_TYPE_ORDER = 1;

/** The page's words for an adjustment's own kind (`other_fee.type` — the page's fee-type filter options), used only
 *  when the row carries no `other_fee.starling.starling_text` of its own. Not resolved — the catalogue held no words the
 *  probe could tie to them: 0 unknown, 5 other adjustment, 19 withholding tax reimbursement, 22 campaign package. */
export const ADJUSTMENT_KIND_WORDS: Readonly<Record<number, string>> = {
  1: "Penyesuaian ongkir", // statement_detail_fee_type_shipping_adjustment
  2: "Kompensasi Customer Service", // statement_detail_fee_type_customer_compensation
  3: "Chargeback", // statement_detail_fee_type_charge_back
  4: "Penyesuaian Promosi", // statement_detail_fee_type_promotion_adjustment
  6: "Kompensasi Platform", // statement_detail_fee_type_platform_compensation
  7: "Penalti Platform", // statement_detail_fee_type_platform_penalty
  8: "Potongan biaya pengiriman", // statement_detail_shipping_fee_rebate
  9: "Biaya layanan gudang", // statement_detail_warehouse_service_fee_fans
  10: "Biaya pengiriman sampel", // statement_detail_sample_shipping_fee
  11: "Penggantian Biaya Logistik", // statement_detail_logistics_reimbursement
  12: "Potongan dana ditanggung penjual", // statement_detail_seller_liability_fund_deduction
  13: "Subsidi kepuasan", // statement_detail_satisfaction_fund
  14: "Biaya iklan", // statement_detail_top_up_ads_from_settled_balance
  15: "Pemotongan pajak dari pihak ketiga", // settled_detail_withholding_tax
  16: "Biaya sanggahan chargeback", // settled_detail_chargeback_appeal_fee
  17: "Pajak biaya sanggahan chargeback", // settled_detail_chargeback_appeal_fee_tax
  18: "Pemotongan deposit", // statement_detail_list_adjustment_from_deposit
  20: "Penyesuaian komisi platform", // statement_detail_platform_commission_adjustment
  21: "Penyesuaian biaya transaksi", // settled_detail_transaction_fee_adjustment
};

/** Why an *Untuk Dibayar* row waits (`to_settle_reason`), in the page's words. ⚠ my reading for 6 / 7 (the probe's
 *  *label generation* pair): 6 the in-transit one, 7 the settlement-in-progress one — the order the catalogue lists
 *  them, mirroring 1 (in transit) and 3 (settlement in progress); the owner's rows carried only 1, 3 and 4. */
export const TO_SETTLE_REASON_WORDS: Readonly<Record<number, string>> = {
  1: "Menunggu tiba", // unsettled_statement_reasons_in_transit_new
  2: "Menunggu penyelesaian pengembalian dana/barang", // unsettled_statement_reasons_return_request_in_progress_new
  3: "Pesanan diterima dan menunggu penyelesaian pembayaran", // unsettled_statement_reasons_settlement_in_progress_new
  4: "Jumlah penyelesaian pembayaran negatif", // unsettled_statement_reasons_negative_settlement_amount
  6: "Menunggu pembuatan label pengiriman", // unsettled_statement_reasons_in_transit_label_generation
  7: "Label pengiriman telah dibuat. Menunggu penyelesaian pembayaran.", // unsettled_statement_reasons_settlement_in_progress_label_generation
};

/** A row's badge words by its trade type — "" for a type the page's table does not name. */
export function tradeTypeLabelOf(tradeType: number): string {
  return TRADE_TYPE_LABELS[tradeType] ?? "";
}

/** An adjustment's words: Seller Center's own text on the row, else the page's words for its kind; else none. */
export function adjustmentWordsOf(row: { otherFeeText?: string; otherFeeType?: number }): string | undefined {
  if (row.otherFeeText !== undefined) {
    return row.otherFeeText;
  }

  return row.otherFeeType === undefined ? undefined : ADJUSTMENT_KIND_WORDS[row.otherFeeType];
}

/** Why an Untuk Dibayar row waits, in the page's words — none for a reason the table does not name. */
export function toSettleReasonWordsOf(reason: number | undefined): string | undefined {
  return reason === undefined ? undefined : TO_SETTLE_REASON_WORDS[reason];
}
