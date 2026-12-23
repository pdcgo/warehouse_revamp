import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { WarehouseTransferStatusBadge } from "../../components/badges/WarehouseTransferStatusBadge";
import { LabelsView } from "../../features/labels/LabelsView";
import { LABELS_MAX_SOURCES } from "../../features/labels/labelSet";
import type { SourceId } from "../../features/labels/labelSet";
import { useLabelSources } from "../../features/labels/useLabelSources";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { useTeam } from "../../features/team/TeamContext";
import { TRANSFER_LIST_PATH, TRANSFER_PATH } from "../../features/warehouseTransfer/summary";
import { transferLabelsPath } from "../../features/warehouseTransfer/transferPick";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { AddTransferSelect } from "./components/AddTransferSelect";
import { useTransferLabelSets } from "./labelSets";
import { WAREHOUSE_TRANSFER_LABELS_PENDING } from "./pending";

// CETAK LABEL FOR THE TRANSFERS COMING IN — the restocks' page (LabelsView) for the stock transfers this warehouse receives:
//
//   /inventories/transfer/labels?ids=604,605   *Cetak* — Masuk's bulk card, a row's ⋯, the transfer's page, Pindai Paket
//
// Only what is printed differs: a transfer's labels are its own lines and placements (labelSets.ts).
export function WarehouseTransferLabelsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { current } = useTeam();
  const warehouseId = current?.teamType === TeamType.WAREHOUSE ? current.teamId : undefined;
  const pageOf = (id: SourceId) => `${TRANSFER_PATH}/${id}`;
  const { ids, add, remove, backTo } = useLabelSources({
    pathOf: transferLabelsPath,
    pageOf,
    listPath: TRANSFER_LIST_PATH.incoming,
  });
  const sets = useTransferLabelSets(warehouseId, ids);

  return (
    <LabelsView
      kind="transfer"
      ids={ids}
      sets={sets}
      sourceOf={(id) => {
        const transfer = sets.find((set) => set.id === id)?.transfer;
        return {
          status: transfer ? <WarehouseTransferStatusBadge status={transfer.status} /> : null,
          receipt: transfer?.receipt ?? "",
        };
      }}
      marks={<NotImplementedSummary list={WAREHOUSE_TRANSFER_LABELS_PENDING} />}
      picker={(full) => <AddTransferSelect warehouseId={warehouseId} taken={ids} onAdd={add} disabled={full} />}
      words={{
        selectTeam: t("warehouseTransfer.selectTeam"),
        warehouseOnly: t("warehouseTransfer.labels.warehouseOnly"),
        heading: (id) => t("warehouseTransfer.labels.heading", { id }),
        headingMany: (count) => t("warehouseTransfer.labels.headingMany", { count }),
        back: (id) => t("warehouseTransfer.labels.back", { id }),
        notPrintable: {
          title: (id) => t("warehouseTransfer.labels.notPrintableTitle", { id }),
          text: t("warehouseTransfer.labels.notPrintable"),
          open: t("warehouseTransfer.labels.open"),
        },
        arrivedNote: () => t("warehouseTransfer.labels.arrivedNote"),
        expected: (count) => t("warehouseTransfer.labels.sent", { count }),
        list: {
          title: t("warehouseTransfer.labels.list.title"),
          remove: (id) => t("warehouseTransfer.labels.list.remove", { id }),
          jump: (id) => t("warehouseTransfer.labels.list.jump", { id }),
          full: t("warehouseTransfer.labels.list.full", { max: LABELS_MAX_SOURCES }),
        },
      }}
      onRemove={remove}
      onOpen={(id) => navigate(pageOf(id))}
      onBack={() => navigate(backTo)}
    />
  );
}
