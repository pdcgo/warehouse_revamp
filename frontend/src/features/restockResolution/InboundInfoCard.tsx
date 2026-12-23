import { useTranslation } from "react-i18next";

import { BoxInfoCard } from "../restock/BoxInfoCard";
import { useTeamsByIds } from "../teams/queries";
import type { InboundParcel } from "./resolutions";
import { unitsOf } from "./resolutions";

/** WHAT ARRIVES, for Tandai Tiba — the restock's grey card, with who sends it and the restock it is for. */
export function InboundInfoCard({ parcel, testId }: { parcel: InboundParcel; testId?: string }) {
  const { t } = useTranslation();
  const id = parcel.teamId.toString();
  const team = useTeamsByIds({ ids: [parcel.teamId] }).data?.[id]?.name || t("restock.teamRef", { id });

  return (
    <BoxInfoCard
      facts={[
        { part: "supplier", label: t("restockResolution.inbound.from"), value: parcel.supplierName || t("restockResolution.inbound.supplierUnknown") },
        {
          part: "for",
          label: t("restockResolution.inbound.forLabel"),
          value: `${t("restockResolution.inbound.restockRef", { id: parcel.restockId.toString() })} · ${team}`,
        },
      ]}
      channelId={parcel.shipmentChannelId}
      receipt={parcel.resi}
      products={parcel.lines.length}
      units={unitsOf(parcel)}
      testId={testId}
    />
  );
}
