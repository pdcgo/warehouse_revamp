import { useTranslation } from "react-i18next";
import { Badge, Button, Flex, Icon, IconButton, Stack, Text } from "@chakra-ui/react";
import { CheckCheck, Minus, Plus } from "lucide-react";

// THE PIECES A COUNT IS DRAWN WITH — on a product card, an AWB card and its rows, an order of the list and the progress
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
 * the progress (owner: *"jadikan saja badge di sebelah n/n item, sama kaya card ada waiting sama partial"*).
 */
export function PickStateBadge({ state, testId }: { state: PickState; testId?: string }) {
  const { t } = useTranslation();

  return (
    <Badge colorPalette={STATE_PALETTE[state]} variant="subtle" flexShrink={0} data-testid={testId} data-state={state}>
      {t(`warehousePick.state.${state}`)}
    </Badge>
  );
}

/**
 * HOW MANY OF HOW MANY, AND WHERE THAT STANDS — the count, bold, over its state, at the right (owner, with a picture of it:
 * *"buat seperti ini saja qty di produknya, tidak perlu progress per card"*). No bar: the count and the badge say it.
 * `inline` puts the state beside the count, for a card's header.
 */
export function PickQty({
  have,
  need,
  inline = false,
  countTestId,
  stateTestId,
}: {
  have: number;
  need: number;
  inline?: boolean;
  countTestId?: string;
  stateTestId?: string;
}) {
  // `data-exact` once all of it is counted — what the tester's specs read on a product's count (`pick-scan-line-*`).
  const count = (
    <Text
      fontWeight="bold"
      lineHeight="1.25"
      whiteSpace="nowrap"
      fontVariantNumeric="tabular-nums"
      data-testid={countTestId}
      data-exact={need > 0 && have >= need ? "true" : undefined}
    >
      {Math.min(have, need)} / {need}
    </Text>
  );
  const badge = <PickStateBadge state={pickStateOf(have, need)} testId={stateTestId} />;

  return inline ? (
    <Flex align="center" gap="2" flexShrink={0}>
      {count}
      {badge}
    </Flex>
  ) : (
    <Stack gap="1" align="flex-end" flexShrink={0}>
      {count}
      {badge}
    </Stack>
  );
}

/** BY HAND — one less, one more, and all of it (Penuhi). Buttons, never a typed box: a scanner's keys would land in it. */
export function CountButtons({
  have,
  need,
  onStep,
  onFill,
  testIds,
}: {
  have: number;
  need: number;
  onStep: (delta: 1 | -1) => void;
  onFill: () => void;
  testIds: { inc: string; dec: string; fill: string };
}) {
  const { t } = useTranslation();
  const done = have >= need;

  return (
    <Flex gap="1" flexShrink={0}>
      <IconButton
        size="xs"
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
        size="xs"
        variant="outline"
        aria-label={t("warehousePick.card.inc")}
        title={t("warehousePick.card.inc")}
        disabled={done}
        onClick={() => onStep(1)}
        data-testid={testIds.inc}
      >
        <Icon as={Plus} boxSize="4" />
      </IconButton>
      <Button size="xs" variant="outline" disabled={done} onClick={onFill} data-testid={testIds.fill}>
        <Icon as={CheckCheck} boxSize="4" />
        {t("warehousePick.card.fill")}
      </Button>
    </Flex>
  );
}
