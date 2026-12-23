import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { RestockStatusBadge } from "../../components/badges/RestockStatusBadge";
import { LabelsView } from "../../features/labels/LabelsView";
import type { SourceId } from "../../features/labels/labelSet";
import { useLabelSources } from "../../features/labels/useLabelSources";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { INBOUND_LABEL_PREFIX, LABELS_MAX_RESTOCKS, inboundOfLabel, labelsPath } from "../../features/restock/labelsPath";
import { InboundNumber } from "../../features/restockResolution/InboundRows";
import { InboundStatusBadge } from "../../features/restockResolution/ResolutionSection";
import { inboundParcelPath } from "../../features/restockResolution/resolutions";
import { useTeam } from "../../features/team/TeamContext";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { AddRestockSelect } from "./components/AddRestockSelect";
import { useLabelSets } from "./labelSets";
import { RESTOCK_LABELS_PENDING } from "./pending";

const RESTOCKS_PATH = "/inventories/restock";

// CETAK LABEL FOR RESTOCKS — `/inventories/restock/labels?ids=503,502`, one address for one restock or several
// (the-labels-have-one-address); the old `/inventories/restock/503/labels` redirects here (router.tsx). The page is
// LabelsView; here are the restock's data and words: an accepted one's labels are the server's, an arrived one's are its
// own lines, as many as were ordered (labelSets.ts).
//
// A SUPPLIER'S RESHIPPING IS PRINTED HERE TOO (`in-902` in the address), beside the restocks it is ticked with: named by its
// own number mark, its labels made of its own lines.
export function RestockLabelsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { current } = useTeam();
  const teamId = current?.teamType === TeamType.WAREHOUSE ? current.teamId : undefined;
  const pageOf = (id: SourceId) => {
    const parcel = inboundOfLabel(id);

    return parcel === null ? `${RESTOCKS_PATH}/${id}` : inboundParcelPath(parcel);
  };
  const { ids, add, remove, backTo } = useLabelSources({
    pathOf: labelsPath,
    pageOf,
    listPath: RESTOCKS_PATH,
    prefix: INBOUND_LABEL_PREFIX,
  });
  const sets = useLabelSets(teamId, ids);
  /** The words of a restock, or of a reshipping — each by its own number. */
  const say = (id: SourceId, restock: string, inbound: string) => {
    const parcel = inboundOfLabel(id);

    return parcel === null ? t(restock, { id }) : t(inbound, { id: parcel.toString() });
  };

  return (
    <LabelsView
      kind="restock"
      ids={ids}
      sets={sets}
      sourceOf={(id) => {
        const set = sets.find((one) => one.id === id);
        const parcel = inboundOfLabel(id);
        if (parcel !== null) {
          const read = set && "parcel" in set ? set.parcel : null;

          return {
            number: <InboundNumber id={parcel} />,
            status: read ? <InboundStatusBadge status={read.status} /> : null,
            receipt: read?.resi ?? "",
          };
        }
        const restock = set && "restock" in set ? set.restock : null;

        return { status: restock ? <RestockStatusBadge status={restock.status} /> : null, receipt: restock?.receipt ?? "" };
      }}
      marks={ids.some((id) => inboundOfLabel(id) !== null) && <NotImplementedSummary list={RESTOCK_LABELS_PENDING} />}
      picker={(full) => <AddRestockSelect teamId={teamId} taken={ids} onAdd={add} disabled={full} />}
      words={{
        selectTeam: t("restock.selectTeam"),
        warehouseOnly: t("restock.labels.warehouseOnly"),
        heading: (id) => say(id, "restock.labels.heading", "restock.labels.inbound.heading"),
        headingMany: (count) => t("restock.labels.headingMany", { count }),
        back: (id) => say(id, "restock.labels.back", "restock.labels.inbound.back"),
        notPrintable: {
          title: (id) => say(id, "restock.labels.notAcceptedTitle", "restock.labels.inbound.notPrintableTitle"),
          text: say(ids[0] ?? "", "restock.labels.notAccepted", "restock.labels.inbound.notPrintable"),
          open: say(ids[0] ?? "", "restock.accept.openRestock", "restock.labels.inbound.open"),
        },
        arrivedNote: (id) => say(id, "restock.labels.arrivedNote", "restock.labels.inbound.arrivedNote"),
        expected: (count, id) =>
          t(inboundOfLabel(id) === null ? "restock.labels.settings.ordered" : "warehouseTransfer.labels.sent", { count }),
        list: {
          title: t("restock.labels.restocks.title"),
          remove: (id) => say(id, "restock.labels.restocks.remove", "restock.labels.inbound.remove"),
          jump: (id) => say(id, "restock.labels.restocks.jump", "restock.labels.inbound.jump"),
          full: t("restock.labels.restocks.full", { max: LABELS_MAX_RESTOCKS }),
        },
      }}
      onRemove={remove}
      onOpen={(id) => navigate(pageOf(id))}
      onBack={() => navigate(backTo)}
    />
  );
}
