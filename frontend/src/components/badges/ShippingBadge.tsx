import { Badge, Text } from "@chakra-ui/react";
import { courierName, useShippingCatalogue } from "../../features/shipping/catalogue";
import { BrandLogo } from "./BrandLogo";

// A COURIER IS ITS LOGO AND ITS NAME, ON A NEUTRAL BADGE (a-marketplace-and-a-courier-carry-their-logo). The badge
// wore a brand-ish colour per courier (#126 — JNE blue, SiCepat orange, …) while there was no picture; once the logo
// came, the two disagreed (owner: *"warna di awb tidak sesuai, karena gambar sebelumnya memang tidak ada"*), so the
// colour went and the badge is the theme's gray. The logo is keyed by the courier CODE (BrandLogo), the stable key a
// shipment stores — the name is server data an admin can edit from the channels page.

// ShippingBadge renders a shipment's courier as a Chakra Badge: its logo, then its name.
// This is THE way to show a shipment type — never render the courier code as bare text.
export const description =
  "A shipment's courier as a gray Chakra Badge — its logo before the name (BrandLogo), the logo being the courier's only colour; no courier renders “—”.";

export function ShippingBadge({ code }: { code: string }) {
  const { couriers } = useShippingCatalogue();

  // A shipment can legitimately have no courier — a restock request need not be shipped. Show the
  // same muted "—" the call sites showed before, never an empty badge.
  if (!code) {
    return (
      <Text as="span" color="fg.muted">
        —
      </Text>
    );
  }

  return (
    <Badge colorPalette="gray" data-testid={`shipping-badge-${code}`}>
      <BrandLogo courier={code} />
      {courierName(couriers, code)}
    </Badge>
  );
}
