import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { RestockStatusBadge } from "../../../components/badges/RestockStatusBadge";
import { AddLabelSourceSelect } from "../../../features/labels/AddLabelSourceSelect";
import type { SourceId } from "../../../features/labels/labelSet";
import { useLabelableRestocks } from "../../../features/restock/queries";
import { useDebounced } from "../../../lib/useDebounced";

// TAMBAH RESTOK — one more restock onto Cetak Label: this warehouse's Tiba and Diterima ones, the newest first, searched by
// the number, the resi, the Order ID, a line's SKU or name.
export function AddRestockSelect({
  teamId,
  taken,
  onAdd,
  disabled,
}: {
  teamId: bigint | undefined;
  /** The restocks already on the page. */
  taken: SourceId[];
  onAdd: (id: SourceId) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState("");
  const results = useLabelableRestocks({ teamId, q: useDebounced(typed.trim()) });
  const options = useMemo(
    () =>
      results.data?.map((r) => ({
        id: r.id,
        status: <RestockStatusBadge status={r.status} />,
        line: [r.items.map((l) => l.name).join(", "), r.receipt].filter(Boolean).join(" · "),
      })),
    [results.data],
  );

  return (
    <AddLabelSourceSelect
      kind="restock"
      options={options}
      loading={results.isPending}
      onSearch={setTyped}
      taken={taken}
      onAdd={onAdd}
      disabled={disabled}
      words={{
        placeholder: t("restock.labels.restocks.add"),
        label: t("restock.labels.restocks.addLabel"),
        none: t("restock.labels.restocks.noMatch"),
      }}
    />
  );
}
