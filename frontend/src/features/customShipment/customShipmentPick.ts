import { type PickSource, sortRacks } from "../picking/bulkPick";
import type { CustomShipment, CustomShipmentPick, CustomShipmentStatus } from "./customShipments";
import { CUSTOM_SHIPMENTS_PATH } from "./customShipments";

// A PARCEL AS THE PICK PAGE READS IT — its lines, each with the racks its sample's take drew (StockPickLocations by the
// parcel's take). The page is the orders' (PickListView). A reship's units were never on a rack
// (a-restocks-broken-units-are-just-broken-for-now), so its lines name none.

/** The parcels' pick list — `?ids=801,802`, read back as the orders' is (bulkPickIdsOf). */
export function customShipmentPickPath(ids: readonly (bigint | string)[]): string {
  return `${CUSTOM_SHIPMENTS_PATH}/pick?ids=${ids.join(",")}`;
}

/** Only a parcel just asked for is picked. */
export const toPick = (status: CustomShipmentStatus) => status === "REQUESTED";

/** One parcel with the racks of its take. */
export interface PickedParcel {
  shipment: CustomShipment;
  picks: CustomShipmentPick[];
}

export function pickSourceOf({ shipment, picks }: PickedParcel): PickSource {
  const lines = shipment.items.map((item) => {
    const racks = sortRacks(
      picks
        .filter((pick) => pick.productId === item.productId)
        .map((pick) => ({ rackId: pick.rackId, rackCode: pick.rackCode, quantity: Number(pick.quantity) })),
    );
    const quantity = Number(item.quantity);

    return {
      productId: item.productId,
      name: item.name,
      productCode: item.productCode,
      quantity,
      racks,
      unrecorded: Math.max(0, quantity - racks.reduce((n, rack) => n + rack.quantity, 0)),
    };
  });

  return {
    id: shipment.id,
    pickable: toPick(shipment.status),
    lines,
    units: lines.reduce((n, line) => n + line.quantity, 0),
  };
}
