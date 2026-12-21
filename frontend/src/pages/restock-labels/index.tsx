import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { RestockStatusBadge } from "../../components/badges/RestockStatusBadge";
import { LabelsView } from "../../features/labels/LabelsView";
import { useLabelSources } from "../../features/labels/useLabelSources";
import { LABELS_MAX_RESTOCKS, labelsPath } from "../../features/restock/labelsPath";
import { useTeam } from "../../features/team/TeamContext";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { AddRestockSelect } from "./components/AddRestockSelect";
import { useLabelSets } from "./labelSets";

const RESTOCKS_PATH = "/inventories/restock";

// CETAK LABEL FOR RESTOCKS — `/inventories/restock/labels?ids=503,502`, one address for one restock or several
// (the-labels-have-one-address); the old `/inventories/restock/503/labels` redirects here (router.tsx). The page is
// LabelsView; here are the restock's data and words: an accepted one's labels are the server's, an arrived one's are its
// own lines, as many as were ordered (labelSets.ts).
export function RestockLabelsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { current } = useTeam();
  const teamId = current?.teamType === TeamType.WAREHOUSE ? current.teamId : undefined;
  const pageOf = (id: bigint) => `${RESTOCKS_PATH}/${id.toString()}`;
  const { ids, add, remove, backTo } = useLabelSources({ pathOf: labelsPath, pageOf, listPath: RESTOCKS_PATH });
  const sets = useLabelSets(teamId, ids);

  return (
    <LabelsView
      kind="restock"
      ids={ids}
      sets={sets}
      sourceOf={(id) => {
        const restock = sets.find((set) => set.id === id)?.restock;
        return { status: restock ? <RestockStatusBadge status={restock.status} /> : null, receipt: restock?.receipt ?? "" };
      }}
      picker={(full) => <AddRestockSelect teamId={teamId} taken={ids} onAdd={add} disabled={full} />}
      words={{
        selectTeam: t("restock.selectTeam"),
        warehouseOnly: t("restock.labels.warehouseOnly"),
        heading: (id) => t("restock.labels.heading", { id }),
        headingMany: (count) => t("restock.labels.headingMany", { count }),
        back: (id) => t("restock.labels.back", { id }),
        notPrintable: {
          title: (id) => t("restock.labels.notAcceptedTitle", { id }),
          text: t("restock.labels.notAccepted"),
          open: t("restock.accept.openRestock"),
        },
        arrivedNote: t("restock.labels.arrivedNote"),
        expected: (count) => t("restock.labels.settings.ordered", { count }),
        list: {
          title: t("restock.labels.restocks.title"),
          remove: (id) => t("restock.labels.restocks.remove", { id }),
          jump: (id) => t("restock.labels.restocks.jump", { id }),
          full: t("restock.labels.restocks.full", { max: LABELS_MAX_RESTOCKS }),
        },
      }}
      onRemove={remove}
      onOpen={(id) => navigate(pageOf(id))}
      onBack={() => navigate(backTo)}
    />
  );
}
