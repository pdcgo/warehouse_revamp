import { Badge, Box, Button, Flex, Icon, Separator, Spacer, Stack, Text, useBreakpointValue } from "@chakra-ui/react";
import { SquareCheck, X } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useIsMobile } from "../../layouts/shell";
import { PhoneFoot } from "./PhoneFoot";

export const description =
  "What can be done to several rows of a list at once — a card above the list, on screen from the start. With nothing " +
  "ticked: its title and an instruction, and no buttons, not even disabled ones. With a tick: the count as a badge, " +
  "what it is counted against, the actions, and Clear Selection at the end with an ✕. One line from xl up; below, two " +
  "rows split by a line, each 36px in both states, so the list under the card never moves when the first row is ticked. " +
  "On a phone there is no card: from the first pick on, the count, Clear Selection and the actions are at the foot of " +
  "the screen, in the tab bar's place.";

/**
 * WHAT CAN BE DONE TO SEVERAL ROWS AT ONCE — the order list's bulk card (the-bulk-bar-instructs-until-a-tick), shared
 * since the warehouse's restock list took the same shape (owner, 2026-12-15: *"checkbox action seperti di order,
 * actionnya bukan di atas"*, the-warehouse-restock-prints-from-the-bulk-card).
 *
 *   nothing ticked                                   3 ticked
 *   ╭──────────────────────────────────────────╮     ╭──────────────────────────────────────────────╮
 *   │ ☑ Pilih order untuk aksi massal          │     │ (3 dipilih) dari 9 order    ✕ Batalkan Pilihan│
 *   ├──────────────────────────────────────────┤     ├──────────────────────────────────────────────┤
 *   │ Centang order yang ingin diproses …      │     │ [→ Ubah Status] [Ambil Pesanan] [Cetak Resi]  │
 *   ╰──────────────────────────────────────────╯     ╰──────────────────────────────────────────────╯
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
 * something is ticked); the card owns the shape, the count's badge and Batalkan Pilihan. Test ids hang off `testId`:
 * `-bar`, `-title`, `-hint`, `-count` (the badge alone), `-of`, `-clear`.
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
  /** The card's title while nothing is ticked — *Pilih order untuk aksi massal*. */
  title: ReactNode;
  /** The instruction under it — *Centang order yang ingin diproses secara bersamaan.* */
  hint: ReactNode;
  /** Said about the picks — *Maksimal 50 restok*: under the card, or over a phone's buttons. */
  note?: ReactNode;
  onClear: () => void;
  /** The actions, drawn only while something is ticked. */
  children?: ReactNode;
  /** The prefix of every test id the card draws. */
  testId: string;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const wide = useBreakpointValue({ base: false, xl: true }) ?? false;
  const ticked = count > 0;

  // WHAT IS PICKED — the instruction's title, or the count and what it is counted against.
  const head = ticked ? (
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
  ) : (
    <Flex align="center" gap="2" flexShrink="0">
      <Icon as={SquareCheck} boxSize="4" color="fg.muted" />
      <Text textStyle="sm" fontWeight="bold" data-testid={`${testId}-title`}>
        {title}
      </Text>
    </Flex>
  );

  if (phone) {
    return ticked ? (
      <PhoneFoot testId={`${testId}-bar`}>
        <Stack gap="2">
          <Flex align="center" justify="space-between" gap="2" wrap="wrap">
            {head}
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

  // AT THE END — the way to let the ticks go; nothing while none is ticked (the-empty-bulk-bar-counts-nothing).
  const end = ticked ? (
    <Button variant="ghost" colorPalette="error" flexShrink="0" data-testid={`${testId}-clear`} onClick={onClear}>
      <Icon as={X} boxSize="4" />
      {t("common.clearSelection")}
    </Button>
  ) : null;

  // WHAT TO DO — the instruction, or the list's actions.
  const body = ticked ? (
    <Flex align="center" gap="2" wrap="wrap">
      {children}
    </Flex>
  ) : (
    <Text textStyle="xs" color="fg.muted" data-testid={`${testId}-hint`}>
      {hint}
    </Text>
  );

  const card = (
    <Box
      borderWidth="1px"
      borderColor="border"
      borderRadius="l3"
      px="4"
      py="3"
      data-testid={`${testId}-bar`}
      data-ticked={ticked ? "true" : undefined}
    >
      {wide ? (
        // ONE LINE on a wide screen — 36px, whether a button is in it or not.
        <Flex align="center" gap="4" minH="9">
          {head}
          {body}
          <Spacer />
          {end}
        </Flex>
      ) : (
        // TWO ROWS split by a line — each 36px in both states, so the card keeps its height when the first row is ticked.
        // The first row wraps only where it cannot fit (a 320px phone): Batalkan Pilihan then goes under the count.
        <Stack gap="3">
          <Flex align="center" gap="2" minH="9" wrap="wrap">
            {head}
            <Spacer />
            {end}
          </Flex>
          <Separator />
          <Flex align="center" minH="9">
            {body}
          </Flex>
        </Stack>
      )}
    </Box>
  );

  return (
    <Stack gap="1.5">
      {card}
      {note}
    </Stack>
  );
}
