import { Badge } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { RestockStatus } from "../../gen/warehouse/stock/v1/restock_pb";

export const description =
  "A stock_thoni restock's last status as a Badge, coloured as the app's restock badge: a LIFECYCLE STEP, so the colour is categorical — on the way (blue), arrived and waiting to be placed (orange, the warehouse's next job), received (green), cancelled (gray).";

// The same look as the inventory restock badge (tampilan-ikut-layar-yang-ada): a step of the journey, told apart by a
// categorical hue, not a good/bad role.
const LOOK: Record<RestockStatus, { palette: string; key: string }> = {
  [RestockStatus.UNSPECIFIED]: { palette: "gray", key: "" },
  [RestockStatus.ONGOING]: { palette: "blue", key: "ongoing" },
  [RestockStatus.ARRIVED]: { palette: "orange", key: "arrived" },
  [RestockStatus.APPROVED]: { palette: "green", key: "approved" },
  [RestockStatus.CANCELLED]: { palette: "gray", key: "cancelled" },
};

export function RestockStatusBadge({ status, testId }: { status: RestockStatus; testId?: string }) {
  const { t } = useTranslation();
  const look = LOOK[status];

  return (
    <Badge colorPalette={look.palette} data-testid={testId}>
      {look.key ? t(`stock.status.${look.key}`) : "—"}
    </Badge>
  );
}
