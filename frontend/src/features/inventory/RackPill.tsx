import { Badge, Icon, Span } from "@chakra-ui/react";
import { Grid3x3 } from "lucide-react";

import { useIsMobile } from "../../layouts/shell";

export const description =
  "One rack as a pill — the racks menu's icon, its code bold, its name beside it when given, ×units when given; rounded at both ends, grey, or in the warning tone for the unplaced pile. On a phone the name is left off and kept as the pill's title, unless the screen keeps it (`keepName`).";

// A RACK IS A PILL (a-rack-is-a-pill-with-the-rack-icon — owner, on the pick page: *"untuk rack buat pill per rack dengan icon
// rack di depannya"*; on the order's Barang: *"rak buat pill icon rak seperti dipick"*; on the batch list: *"rak badge"*,
// then the batch's own page: *"iya sekalian"*):
//
//   (▦ A-01-1 Aisle A bawah ×5)   the icon · the code, bold · its name · ×units
//   (▦ A-01-1)                    a code alone — the batch list, which carries no names and no units
//   (▦ Diproses ×1)               the unplaced pile, in the warning tone
//
// ON A PHONE THE CODE ALONE (owner: *"di rack tidak pakai nama saat di mobile baik di rack dan detail"*) — the name stays
// its title. A screen whose owner asked for the name on a phone too keeps it (`keepName`: a batch's Penempatan and Riwayat,
// riwayat-on-a-phone-leads-with-the-rack). A JS breakpoint, as every phone arrangement is.
//
// Drawn by RackStack (a pick's cards, an order's Barang), the batch list's Rak, a batch's Penempatan and its Riwayat.
export function RackPill({
  label,
  rackCode = label,
  name = "",
  quantity,
  warning = false,
  keepName = false,
  testId,
}: {
  /** What the pill reads — the rack's code, or the unplaced pile's name. */
  label: string;
  /** The rack's code for `data-rack-code` — empty for the unplaced pile. */
  rackCode?: string;
  /** The rack's name, beside its code; empty for a rack with none. */
  name?: string;
  /** ×units after it — left off when not given. */
  quantity?: number | bigint;
  warning?: boolean;
  /** The name stays on a phone too — a screen whose owner asked for it there. */
  keepName?: boolean;
  /** The pill's test id; its name is `<testId>-name`. */
  testId?: string;
}) {
  const isMobile = useIsMobile();
  const showName = name !== "" && (keepName || !isMobile);

  return (
    <Badge
      variant="surface"
      colorPalette={warning ? "warning" : "gray"}
      size="md"
      rounded="full"
      px="2.5"
      gap="1.5"
      title={name || undefined}
      data-testid={testId}
      data-rack-code={rackCode}
      data-quantity={quantity?.toString()}
    >
      <Icon as={Grid3x3} boxSize="3.5" />
      <Span fontWeight="bold">{label}</Span>
      {showName && (
        <Span fontSize="xs" color="fg.muted" data-testid={testId ? `${testId}-name` : undefined}>
          {name}
        </Span>
      )}
      {quantity !== undefined && <Span color="fg.muted">×{quantity.toString()}</Span>}
    </Badge>
  );
}
