import { useIsMobile } from "../../layouts/shell";
import { ParcelIdentityCard } from "../customShipment/CustomShipmentIdentityCard";
import { InboundKindBadge } from "./InboundRows";
import { InboundStatusBadge } from "./ResolutionSection";
import type { InboundParcel } from "./resolutions";

/** WHICH INCOMING PARCEL a dialog is about — the custom shipment's identity card, with an inbound parcel's kind and step. */
export function InboundIdentityCard({ parcel, testId }: { parcel: InboundParcel; testId: string }) {
  const isMobile = useIsMobile();

  return (
    <ParcelIdentityCard
      id={parcel.id}
      kind={<InboundKindBadge />}
      status={<InboundStatusBadge status={parcel.status} />}
      channelId={parcel.shipmentChannelId}
      resi={parcel.resi}
      statusByNumber={isMobile}
      testId={testId}
    />
  );
}
