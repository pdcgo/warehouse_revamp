import { Badge, Box, Button, Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { SquareCheck } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useIsMobile } from "../../layouts/shell";
import { PhoneFoot } from "./PhoneFoot";

export const description =
  "What can be done to several rows of a list at once — a card above the list, on screen from the start. With nothing " +
  "ticked: its title over an instruction, and no buttons, not even disabled ones. With a tick the title stays, the count " +
  "and what it is counted against take the instruction's place, and the actions are at the right. The card keeps its " +
  "height, so the list under it never moves when the first row is ticked. Ticks are let go by their boxes. " +
  "On a phone there is no card: from the first pick on, the count, Clear Selection and the actions are at the foot of " +
  "the screen, in the tab bar's place.";

/**
 * WHAT CAN BE DONE TO SEVERAL ROWS AT ONCE — the order list's bulk card (the-bulk-bar-instructs-until-a-tick), shared
 * since the warehouse's restock list took the same shape (owner, 2026-12-15: *"checkbox action seperti di order,
 * actionnya bukan di atas"*, the-warehouse-restock-prints-from-the-bulk-card).
 *
 *   nothing ticked
 *   ╭──────────────────────────────────────────────────────────────────────────────────────╮
 *   │ ☑ Pilih order untuk aksi massal                                                      │
 *   │   Centang order yang ingin diproses …                                                │
 *   ╰──────────────────────────────────────────────────────────────────────────────────────╯
 *   3 ticked (owner, 2026-12-24)
 *   ╭──────────────────────────────────────────────────────────────────────────────────────╮
 *   │ ☑ Pilih order untuk aksi massal          [→ Ubah Status] [Ambil Pesanan] [Cetak Resi] │
 *   │   (3 dipilih) dari 9 order                                                           │
 *   ╰──────────────────────────────────────────────────────────────────────────────────────╯
 *
 * ON A PHONE THERE IS NO CARD — the line over the cards says how to pick (PickAllLine). From the first pick on the bar is at
 * the foot of the screen, in the tab bar's place (PhoneFoot); with the last one let go it leaves and the tab bar is back:
 *
 *   ├──────────────────────────────────────────┤
 *   │ (3 dipilih) dari maks. 50   Batalkan Pilihan │
 *   │ [               Cetak Label             ] │
 *   └──────────────────────────────────────────┘
 *
 * ⚠ So a phone draws it at the END of the page's root, which carries `FILLS_PHONE` — PhoneFoot sticks to the foot only from
 * there; a desktop draws it above the list.
 *
 * The list owns the words (its noun is in the title, the hint and `of`) and the actions (`children`, drawn only while
 * something is ticked); the card owns the shape, the count's badge and, on a phone, Batalkan Pilihan. Test ids hang off `testId`:
 * `-bar`, `-title`, `-hint`, `-count` (the badge alone), `-of`, `-clear` (a phone's).
 */
export function BulkBar({
  count,
  of,
  title,
  hint,
  note,
  onClear,
  children,
  testId,
}: {
  /** How many rows are ticked. */
  count: number;
  /** What the count is read against, after the badge — *dari 9 order*. Nothing when there is nothing to say. */
  of?: ReactNode;
  /** The card's title — *Pilih order untuk aksi massal*. */
  title: ReactNode;
  /** The instruction under it — *Centang order yang ingin diproses secara bersamaan.* */
  hint: ReactNode;
  /** Said about the picks — *Maksimal 50 restok*: under the card, or over a phone's buttons. */
  note?: ReactNode;
  /** Lets every pick go — a phone's button; on a desktop the boxes do it. */
  onClear: () => void;
  /** The actions, drawn only while something is ticked. */
  children?: ReactNode;
  /** The prefix of every test id the card draws. */
  testId: string;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const ticked = count > 0;

  // WHAT IS PICKED — the count, and what it is counted against.
  const picked = (
    <Flex align="center" gap="2" flexShrink="0">
      <Badge colorPalette="primary" variant="subtle" data-testid={`${testId}-count`}>
        {t("common.selectedCount", { count })}
      </Badge>
      {of != null && (
        <Text textStyle="xs" color="fg.muted" whiteSpace="nowrap" data-testid={`${testId}-of`}>
          {of}
        </Text>
      )}
    </Flex>
  );

  if (phone) {
    return ticked ? (
      <PhoneFoot testId={`${testId}-bar`}>
        <Stack gap="2">
          <Flex align="center" justify="space-between" gap="2" wrap="wrap">
            {picked}
            <Button variant="plain" size="sm" px="0" colorPalette="error" color="error.fg" data-testid={`${testId}-clear`} onClick={onClear}>
              {t("common.clearSelection")}
            </Button>
          </Flex>
          {note}
          {/* The buttons share the width — one is a bar across the screen. */}
          <Flex gap="2" wrap="wrap" css={{ "& > *": { flex: "1 1 auto" } }}>
            {children}
          </Flex>
        </Stack>
      </PhoneFoot>
    ) : null;
  }

  return (
    <Stack gap="1.5">
      <Box
        borderWidth="1px"
        borderColor="border"
        borderRadius="l3"
        px="4"
        py="3"
        data-testid={`${testId}-bar`}
        data-ticked={ticked ? "true" : undefined}
      >
        {/* The actions go under the words only where they do not fit beside them. */}
        <Flex align="center" gap="4" rowGap="3" wrap="wrap">
          <Flex align="center" gap="3" minW="0">
            <Icon as={SquareCheck} boxSize="5" color="fg.muted" flexShrink={0} />
            <Stack gap="0.5" minW="0">
              <Text textStyle="sm" fontWeight="bold" data-testid={`${testId}-title`}>
                {title}
              </Text>
              {/* One height for the instruction and the count, so a tick moves nothing. */}
              <Flex align="center" minH="5">
                {ticked ? (
                  picked
                ) : (
                  <Text textStyle="xs" color="fg.muted" data-testid={`${testId}-hint`}>
                    {hint}
                  </Text>
                )}
              </Flex>
            </Stack>
          </Flex>
          {ticked && (
            <Flex align="center" justify="flex-end" gap="2" wrap="wrap" ms="auto">
              {children}
            </Flex>
          )}
        </Flex>
      </Box>
      {note}
    </Stack>
  );
}
