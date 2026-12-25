import { useTranslation } from "react-i18next";

import { CustomShipmentKindBadge, CustomShipmentStatusBadge, payerKey } from "../../../features/customShipment/CustomShipmentBadges";
import { CustomShipmentIdentityCard } from "../../../features/customShipment/CustomShipmentIdentityCard";
import type { CustomShipment } from "../../../features/customShipment/customShipments";
import { GoodsMissingBlockLine } from "../../../features/customShipment/GoodsMissing";
import { useCustomShipmentRowMenu } from "../../../features/customShipment/rowMenu";
import type { ShipmentChannel } from "../../../gen/warehouse/shipment/v1/shipment_pb";
import type { Team } from "../../../gen/warehouse/team/v1/team_pb";
import { ParcelEntry } from "./ParcelEntry";

/** A PARCEL THE WAREHOUSE SENDS FOR THE TEAM — a sample to someone, or a problem restock's goods back to its supplier. */
export function OutboundParcel({
  shipment: s,
  phone,
  warehouseName,
  warehouse,
  createdBy,
  courier,
  term,
  onOpen,
}: {
  shipment: CustomShipment;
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
  const menu = useCustomShipmentRowMenu(s, "selling");
  const id = s.id.toString();

  return (
    <ParcelEntry
      phone={phone}
      picturesFor={s.teamId}
      term={term}
      onOpen={onOpen}
      facts={{
        id: s.id,
        testId: `custom-shipment-row-${id}`,
        status: <CustomShipmentStatusBadge status={s.status} />,
        problem: <GoodsMissingBlockLine shipment={s} />,
        kind: <CustomShipmentKindBadge kind={s.kind} />,
        warehouseName,
        warehouseCode: warehouse?.teamCode,
        warehouseTestId: `custom-shipment-other-${id}`,
        party: s.recipient.name,
        partyTestId: `custom-shipment-recipient-${id}`,
        about: s.kind === "RESTOCK_RESHIP" ? t("customShipment.detail.fromRestock", { id: s.restockId.toString() }) : s.recipient.phone,
        goods: s,
        // A reship took nothing from a rack, so its goods have no value of their own.
        value: s.kind === "SAMPLE" ? (s.total ?? 0) : undefined,
        valueTestId: `custom-shipment-value-${id}`,
        freight: {
          amount: s.payer === "NONE" ? undefined : (s.shippingCost ?? 0),
          awaited: s.status === "REQUESTED" || s.status === "PICKED",
          payer: t(payerKey(s.payer, "selling")),
        },
        channelId: s.shipmentChannelId,
        courier,
        resi: s.resi.trim(),
        tagged: s,
        identity: <CustomShipmentIdentityCard shipment={s} testId={`custom-shipment-list-tag-parcel-${id}`} />,
        tags: menu.tags,
        createdAtUnix: s.createdAtUnix,
        createdBy,
        menu,
        actionsTestId: `custom-shipment-actions-${id}`,
      }}
    />
  );
}
