import { Badge, Icon, Span } from "@chakra-ui/react";
import { Grid3x3 } from "lucide-react";

import { SearchMark } from "../../components/chrome/SearchMark";
import { useIsMobile } from "../../layouts/shell";

export const description =
  "One rack as a pill — the racks menu's icon, its code bold, its name beside it when given, its units in a filled circle at its end when given; rounded at both ends, grey — blue where a pick says what to take from it, green where units were put on it — or in the warning tone for the unplaced pile. On a phone the name is left off and kept as the pill's title, unless the screen keeps it (`keepName`).";

// A RACK IS A PILL (a-rack-is-a-pill-with-the-rack-icon):
//
//   (▦ A-01-1 Aisle A bawah ⑤)    the icon · the code, bold · its name · its units in a filled circle
//   (▦ A-01-1)                    a code alone — the batch list, which carries no names and no units
//   (▦ Diproses ①)                the unplaced pile, in the warning tone
//
// WITH UNITS IT TAKES A TONE: a pick's racks are blue (an order's and a transfer's alike), a transfer's put-away green.
//
// ON A PHONE THE CODE ALONE — the name stays its title. A screen whose owner asked for the name on a phone too keeps it (`keepName`: a batch's Penempatan and Riwayat,
// riwayat-on-a-phone-leads-with-the-rack). A JS breakpoint, as every phone arrangement is.
//
// Drawn by RackStack (a pick's cards, an order's Barang), a transfer's products and its lines, the batch list's Rak, a
// batch's Penempatan and its Riwayat.
export function RackPill({
  label,
  rackCode = label,
  name = "",
  quantity,
  warning = false,
  tone = "gray",
  keepName = false,
  small = false,
  term,
  testId,
}: {
  /** What the pill reads — the rack's code, or the unplaced pile's name. */
  label: string;
  /** The rack's code for `data-rack-code` — empty for the unplaced pile. */
  rackCode?: string;
  /** The rack's name, beside its code; empty for a rack with none. */
  name?: string;
  /** Its units, in a filled circle at its end — left off when not given. */
  quantity?: number | bigint;
  warning?: boolean;
  /** Blue — what to take from it; green — what was put on it; grey otherwise. */
  tone?: "gray" | "primary" | "success";
  /** The name stays on a phone too — a screen whose owner asked for it there. */
  keepName?: boolean;
  /** A size down, level with a card's small badges beside it (a goods-missing card's SKU). */
  small?: boolean;
  /** What a search over the racks was given — the piece of the code or the name it matched is marked yellow. */
  term?: string;
  /** The pill's test id; its name is `<testId>-name`, its units `<testId>-count`. */
  testId?: string;
}) {
  const isMobile = useIsMobile();
  const showName = name !== "" && (keepName || !isMobile);

  return (
    <Badge
      variant="surface"
      colorPalette={warning ? "warning" : tone}
      size={small ? "sm" : "md"}
      rounded="full"
      ps={small ? "2" : "2.5"}
      pe={quantity !== undefined ? "0.5" : small ? "2" : "2.5"}
      gap={small ? "1" : "1.5"}
      maxW="full"
      title={name || undefined}
      data-testid={testId}
      data-rack-code={rackCode}
      data-quantity={quantity?.toString()}
    >
      <Icon as={Grid3x3} boxSize={small ? "3" : "3.5"} />
      <Span fontWeight="bold">
        <SearchMark text={label} term={term} />
      </Span>
      {showName && (
        <Span fontSize="xs" color="fg.muted" truncate data-testid={testId ? `${testId}-name` : undefined}>
          <SearchMark text={name} term={term} />
        </Span>
      )}
      {quantity !== undefined && (
        <>
          {/* Not drawn between two flex items, but read: "A-01-1 4", never "A-01-14". */}{" "}
          <UnitsCircle units={quantity} small={small} testId={testId ? `${testId}-count` : undefined} />
        </>
      )}
    </Badge>
  );
}

/** How many, in a circle filled with the pill's own tone. */
export function UnitsCircle({ units, small = false, testId }: { units: number | bigint; small?: boolean; testId?: string }) {
  return (
    <Badge
      variant="solid"
      size={small ? "xs" : "sm"}
      rounded="full"
      minW={small ? "4" : "5"}
      justifyContent="center"
      fontWeight="bold"
      fontVariantNumeric="tabular-nums"
      flexShrink={0}
      data-testid={testId}
    >
      {units.toString()}
    </Badge>
  );
}
