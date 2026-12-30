import { Flex, Icon } from "@chakra-ui/react";
import { Truck } from "lucide-react";

import { BrandLogo, courierLogo } from "../../components/badges/BrandLogo";
import type { ShipmentChannel } from "../../gen/warehouse/shipment/v1/shipment_pb";

/** A PARCEL'S COURIER AS A PICTURE — its logo in a grey square, a truck when it has none. Its name is said on hover. */
export function CourierPicture({ courier, size = "11" }: { courier: ShipmentChannel | undefined; size?: "9" | "11" }) {
  return (
    <Flex boxSize={size} flexShrink={0} align="center" justify="center" borderRadius="l2" bg="bg.muted" title={courier?.name}>
      {courier && courierLogo(courier.code) ? (
        <BrandLogo courier={courier.code} />
      ) : (
        <Icon as={Truck} boxSize="5" color="fg.muted" />
      )}
    </Flex>
  );
}
