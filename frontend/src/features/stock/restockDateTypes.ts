import { useTranslation } from "react-i18next";

import { RestockDateType } from "../../gen/warehouse/stock/v1/restock_pb";
import { oneOfCodec } from "../../lib/urlState";

// WHICH DATE a restock list's window reads (owner: *"tambahkan tipe tanggalnya tanggal dibuat, tanggal tiba, tanggal
// diterima, tanggal batal"*) — when it was raised, or when it ENTERED arrived, received or cancelled. Picked as pills
// inside the date panel (a-date-type-is-picked-inside-the-range-panel); `created` is the default.
export const RESTOCK_DATE_TYPES = [
  "created",
  "arrived",
  "approved",
  "cancelled",
] as const;
export type RestockDateTypeKey = (typeof RESTOCK_DATE_TYPES)[number];
export const RESTOCK_DATE_TYPE_CODEC = oneOfCodec<RestockDateTypeKey>([
  ...RESTOCK_DATE_TYPES,
]);

export const restockDateTypeProto: Record<RestockDateTypeKey, RestockDateType> =
  {
    created: RestockDateType.CREATED,
    arrived: RestockDateType.ARRIVED,
    approved: RestockDateType.APPROVED,
    cancelled: RestockDateType.CANCELLED,
  };

/** The `fields` of a restock list's DateRangePicker. */
export function useRestockDateFields() {
  const { t } = useTranslation();
  return RESTOCK_DATE_TYPES.map((value) => ({
    value,
    label: t(`stock.restockList.dateType.${value}`),
  }));
}
