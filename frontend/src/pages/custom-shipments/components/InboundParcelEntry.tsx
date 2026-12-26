import { useTranslation } from "react-i18next";

import { useRowMenuTitle, useRowTagsItem } from "../../../features/customShipment/rowMenu";
import { useInboundActItems } from "../../../features/restockResolution/InboundActions";
import { InboundIdentityCard } from "../../../features/restockResolution/InboundIdentityCard";
import { InboundKindBadge } from "../../../features/restockResolution/InboundRows";
import type { InboundParcel } from "../../../features/restockResolution/resolutions";
import { goodsOf, valueOf } from "../../../features/restockResolution/resolutions";
import { InboundStatusBadge } from "../../../features/restockResolution/ResolutionSection";
import type { ShipmentChannel } from "../../../gen/warehouse/shipment/v1/shipment_pb";
import type { Team } from "../../../gen/warehouse/team/v1/team_pb";
import { ParcelEntry } from "./ParcelEntry";

/** A SUPPLIER'S RESHIPPING COMING IN for a problem restock — from the supplier, to the warehouse, valued at the team's price. */
export function InboundParcelEntry({
  parcel: p,
  phone,
  warehouseName,
  warehouse,
  createdBy,
  courier,
  term,
  onOpen,
}: {
  parcel: InboundParcel;
  phone: boolean;
  warehouseName: string;
  warehouse: Team | undefined;
  createdBy: string;
  courier: ShipmentChannel | undefined;
  /** The list's search term — what it matched is marked yellow. */
  term?: string;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const title = useRowMenuTitle(p.id);
  const tagsItem = useRowTagsItem(p);
  const acts = useInboundActItems(p, "selling");
  const id = p.id.toString();

  return (
    <ParcelEntry
      phone={phone}
      picturesFor={p.teamId}
      term={term}
      onOpen={onOpen}
      facts={{
        id: p.id,
        testId: `custom-shipment-row-in-${id}`,
        status: <InboundStatusBadge status={p.status} />,
        kind: <InboundKindBadge />,
        warehouseName,
        warehouseCode: warehouse?.teamCode,
        warehouseTestId: `inbound-to-${id}`,
        party: p.supplierName || t("restockResolution.inbound.supplierUnknown"),
        partySends: true,
        partyTestId: `inbound-from-${id}`,
        about: t("restockResolution.inbound.restockRef", { id: p.restockId.toString() }),
        goods: goodsOf(p),
        value: valueOf(p),
        valueTestId: `inbound-value-${id}`,
        // The supplier paid the courier; what the warehouse was asked for at the door is billed to the team.
        freight: p.doorCharge > 0 ? { amount: p.doorCharge, payer: t("customShipment.payer.warehouse") } : undefined,
        channelId: p.shipmentChannelId,
        courier,
        resi: p.resi.trim(),
        tagged: p,
        identity: <InboundIdentityCard parcel={p} testId={`custom-shipment-list-tag-parcel-${id}`} />,
        tags: tagsItem.tags,
        createdAtUnix: p.createdAtUnix,
        createdBy,
        menu: { title, items: [tagsItem.item, ...acts.items], dialog: acts.dialog },
        actionsTestId: `inbound-actions-${id}`,
      }}
    />
  );
}
