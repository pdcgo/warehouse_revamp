import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Button, Flex, Icon, IconButton, Stack, Text } from "@chakra-ui/react";
import { CheckCheck, Minus, Plus } from "lucide-react";

// THE PIECES A COUNT IS DRAWN WITH — on a product card, a resi's card and its rows, an order of the list and the progress
// alike, so every one of them reads the same (a-product-is-fulfilled-by-scan-or-by-hand).

/** Where a count stands: nothing taken yet, some of it, all of it. */
export type PickState = "waiting" | "partial" | "picked";

export function pickStateOf(have: number, need: number): PickState {
  if (need > 0 && have >= need) return "picked";
  return have > 0 ? "partial" : "waiting";
}

const STATE_PALETTE: Record<PickState, string> = { waiting: "gray", partial: "warning", picked: "success" };

/**
 * THE STATE, AS A BADGE — *Menunggu* gray, *Sebagian* the warning tone, *Diambil* green; the same three on a card and on
 * the progress.
 */
export function PickStateBadge({
  state,
  pickedLabel,
  onGray = false,
  testId,
}: {
  state: PickState;
  /** What a full count is called, where it is not *Diambil* — Validasi's. */
  pickedLabel?: string;
  /** It stands on a gray ground — *Menunggu*, gray itself, takes the page's ground there. */
  onGray?: boolean;
  testId?: string;
}) {
  const { t } = useTranslation();

  return (
    <Badge
      colorPalette={STATE_PALETTE[state]}
      variant="subtle"
      bg={onGray && state === "waiting" ? "bg" : undefined}
      flexShrink={0}
      data-testid={testId}
      data-state={state}
    >
      {state === "picked" && pickedLabel ? pickedLabel : t(`warehousePick.state.${state}`)}
    </Badge>
  );
}

/**
 * ASKED AND SCANNED — the two figures, large, each in a gray box of its own under its name: *Diminta* in amber,
 * *Dipindai* in green. `full` — the two share the whole line, a phone's.
 */
export function PickQty({
  have,
  need,
  full = false,
  countTestId,
}: {
  have: number;
  need: number;
  full?: boolean;
  countTestId?: string;
}) {
  const { t } = useTranslation();
  const counted = Math.min(have, need);

  const figure = (label: string, value: number, color: string) => (
    <Flex
      direction="column"
      align="center"
      gap="1"
      flex={full ? "1" : undefined}
      minW="4.5rem"
      px="2"
      py={full ? "2" : "1.5"}
      bg="gray.subtle"
      rounded="l2"
    >
      <Text fontSize="xs" lineHeight="1" color="fg.muted" whiteSpace="nowrap">
        {label}
      </Text>
      <Text fontSize="2xl" fontWeight="black" lineHeight="1" color={color} fontVariantNumeric="tabular-nums">
        {value}
      </Text>
    </Flex>
  );

  // `data-exact` once all of it is counted.
  return (
    <Flex
      gap="2"
      flexShrink={0}
      data-testid={countTestId}
      data-need={need}
      data-have={counted}
      data-exact={need > 0 && have >= need ? "true" : undefined}
    >
      {figure(t("warehousePick.qty.asked"), need, "warning.solid")}
      {figure(t("warehousePick.qty.scanned"), counted, "success.fg")}
    </Flex>
  );
}

interface CountButtonsProps {
  have: number;
  need: number;
  /** The whole line, a thumb high — a phone's. */
  full?: boolean;
  onStep: (delta: 1 | -1) => void;
  onFill: () => void;
  testIds: { inc: string; dec: string; fill: string };
}

/** BY HAND — one less, one more, and all of it (Penuhi). Buttons, never a typed box: a scanner's keys would land in it. */
export function CountButtons({ have, need, full = false, onStep, onFill, testIds }: CountButtonsProps) {
  const { t } = useTranslation();
  const done = have >= need;
  const size = full ? "md" : "xs";
  const step = full ? { w: "14" } : undefined;

  return (
    <Flex gap={full ? "2" : "1"} flexShrink={0}>
      <IconButton
        size={size}
        {...step}
        variant="outline"
        aria-label={t("warehousePick.card.dec")}
        title={t("warehousePick.card.dec")}
        disabled={have <= 0}
        onClick={() => onStep(-1)}
        data-testid={testIds.dec}
      >
        <Icon as={Minus} boxSize="4" />
      </IconButton>
      <IconButton
        size={size}
        {...step}
        variant="outline"
        aria-label={t("warehousePick.card.inc")}
        title={t("warehousePick.card.inc")}
        disabled={done}
        onClick={() => onStep(1)}
        data-testid={testIds.inc}
      >
        <Icon as={Plus} boxSize="4" />
      </IconButton>
      <Button size={size} flex={full ? "1" : undefined} variant="outline" disabled={done} onClick={onFill} data-testid={testIds.fill}>
        <Icon as={CheckCheck} boxSize="4" />
        {t("warehousePick.card.fill")}
      </Button>
    </Flex>
  );
}

/**
 * ONE PRODUCT ON A PHONE — the same block in both views, a line each, the whole width:
 *
 *   [img] Kaos Polos Hitam — M · KPH-M        [Sebagian]
 *   untuk 3 pesanan                                        (the product view alone)
 *   [      Diminta 4      ] [      Dipindai 1     ]
 *   (▦ A-01-1 ①) (▦ A-01-2 ①)
 *   [ − ] [ + ] [            ✓✓ Penuhi            ]
 */
export function PickPhoneBlock({
  item,
  state,
  caption,
  figures,
  racks,
  buttons,
}: {
  item: ReactNode;
  state: ReactNode;
  caption?: ReactNode;
  figures: ReactNode;
  racks: ReactNode;
  buttons: ReactNode;
}) {
  return (
    <Stack gap="2.5">
      <Flex align="flex-start" gap="3">
        <Box flex="1" minW="0">
          {item}
        </Box>
        {state}
      </Flex>
      {caption}
      {figures}
      {racks}
      {buttons}
    </Stack>
  );
}
