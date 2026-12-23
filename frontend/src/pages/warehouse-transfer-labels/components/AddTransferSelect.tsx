import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { WarehouseTransferStatusBadge } from "../../../components/badges/WarehouseTransferStatusBadge";
import { AddLabelSourceSelect } from "../../../features/labels/AddLabelSourceSelect";
import type { SourceId } from "../../../features/labels/labelSet";
import { useLabelableTransfers } from "../../../features/warehouseTransfer/queries";
import { useDebounced } from "../../../lib/useDebounced";

// TAMBAH TRANSFER — one more transfer onto Cetak Label: the ones coming to this warehouse that are Tiba or Diterima, the
// newest first, searched by the number, the resi, a line's SKU or name.
export function AddTransferSelect({
  warehouseId,
  taken,
  onAdd,
  disabled,
}: {
  warehouseId: bigint | undefined;
  /** The transfers already on the page. */
  taken: SourceId[];
  onAdd: (id: SourceId) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState("");
  const results = useLabelableTransfers({ warehouseId, q: useDebounced(typed.trim()) });
  const options = useMemo(
    () =>
      results.data?.map((transfer) => ({
        id: transfer.id,
        status: <WarehouseTransferStatusBadge status={transfer.status} />,
        line: [transfer.items.map((item) => item.name).join(", "), transfer.receipt].filter(Boolean).join(" · "),
      })),
    [results.data],
  );

  return (
    <AddLabelSourceSelect
      kind="transfer"
      options={options}
      loading={results.isPending}
      onSearch={setTyped}
      taken={taken}
      onAdd={onAdd}
      disabled={disabled}
      words={{
        placeholder: t("warehouseTransfer.labels.list.add"),
        label: t("warehouseTransfer.labels.list.addLabel"),
        none: t("warehouseTransfer.labels.list.noMatch"),
      }}
    />
  );
}
