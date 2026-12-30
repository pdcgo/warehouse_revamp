import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Box, Card, Flex, Icon, Stack, StackSeparator, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";

import type { RackStackEntry } from "./RackStack";
import { RackStack } from "./RackStack";
import { CopyText } from "../../components/chrome/CopyText";
import { IconHint } from "../../components/feedback/IconHint";
import { ProductListItem, type ProductListItemProps } from "../../components/products/ProductListItem";
import { useIsMobile } from "../../layouts/shell";
import { CountButtons, PickPhoneBlock, PickQty, PickStateBadge, pickStateOf } from "./pickParts";

/** One product of the transaction, as its row needs it. */
export interface GroupLine {
  productId: bigint;
  product: ProductListItemProps["product"];
  onImageClick?: () => void;
  need: number;
  have: number;
  racks: readonly RackStackEntry[];
  unrecorded: number;
}

/** What heads the card: an order by its resi and its order ID, a transfer by its number. */
export type GroupHead = { refs: GroupRef[] } | { icon: LucideIcon; title: string; /** After the title, muted. */ sub?: ReactNode };

/** A number the card is known by — its icon says which (the words in the icon's tooltip), a click copies it. */
export interface GroupRef {
  icon: LucideIcon;
  label: string;
  value: string;
  /** A code read character by character — a resi. */
  mono?: boolean;
  /** The first of them, bold. */
  lead?: boolean;
  /** Not a number to paste elsewhere — *Tanpa resi*, our own #id. */
  plain?: boolean;
  testId: string;
}

// ONE TRANSACTION'S PRODUCTS, AS ONE CARD — the *Per Resi & ID* view of an order's pick, *Per Transfer* of a transfer's. A card
// per transaction, its products as ROWS, not cards — so one with three products is three lines, not three cards:
//
//   ┌ ▥ AJ0876206209 ⧉   🧾 2512ABC ⧉                                      3 / 4 item [Sebagian] ┐
//   │ [img] Kaos Polos Hitam — M   (▦ A-01-1 ①) (▦ A-01-2 ①) [Diminta][Dipindai]     [Sebagian] │
//   │       KPH-M                                             [   2   ][   1    ] [−][+][Penuhi] │
//   └─────────────────────────────────────────────────────────────────────────────────────────────┘
//
// A row holds what a product card does — a pill per rack, the two figures, the state over the buttons — and wraps where the
// card is narrow; on a phone it is the block a product card is there (PickPhoneBlock). The head, on gray, says how many of
// the order's items are counted and its state — on a phone the resi and the order ID alone, the state is each product's; so are
// the two figures. A line under the head and one between
// the products, edge to edge.
// The card's border turns green once every product of the order is taken, as a product card's does.
export function PickGroupCard({
  id,
  head,
  lines,
  have,
  need,
  rackNames,
  writer,
  onStep,
  onFill,
}: {
  id: bigint;
  head: GroupHead;
  lines: GroupLine[];
  have: number;
  need: number;
  rackNames: ReadonlyMap<string, string>;
  writer: boolean;
  onStep: (productId: bigint, delta: 1 | -1) => void;
  onFill: (productId: bigint) => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const done = have >= need;
  const oid = id.toString();

  return (
    <Card.Root
      size="sm"
      borderColor={done ? "success.emphasized" : "border"}
      transition="border-color 120ms"
      data-testid={`pick-awb-${oid}`}
      data-total={need}
      data-done={have}
      data-fulfilled={done ? "true" : undefined}
    >
      <Card.Header py="3" bg="gray.subtle" roundedTop="l3" borderBottomWidth="1px">
        <Flex align="center" gap="2">
          {"refs" in head ? (
            // One line where both fit, the order ID under the resi where they do not.
            <Flex flex="1" minW="0" align="center" columnGap="5" rowGap="1" wrap="wrap">
              {head.refs.map((ref) => (
                <HeadRef key={ref.testId} {...ref} />
              ))}
            </Flex>
          ) : (
            <>
              <Icon as={head.icon} boxSize="4" color="fg.muted" flexShrink={0} />
              <Flex flex="1" minW="0" align="center" columnGap="2" wrap="wrap">
                <Text fontWeight="bold">{head.title}</Text>
                {head.sub && (
                  <Text fontSize="sm" color="fg.muted">
                    · {head.sub}
                  </Text>
                )}
              </Flex>
            </>
          )}
          {!isMobile && (
            <>
              <Text fontWeight="bold" whiteSpace="nowrap" data-testid={`pick-awb-count-${oid}`}>
                {t("warehousePick.progress.value", { done: Math.min(have, need), total: need })}
              </Text>
              <PickStateBadge onGray state={pickStateOf(have, need)} testId={`pick-awb-state-${oid}`} />
            </>
          )}
        </Flex>
      </Card.Header>
      {/* No padding of its own: the lines between the products run from edge to edge, as the head's does. */}
      <Card.Body p="0">
        <Stack gap="0" separator={<StackSeparator />}>
          {lines.map((line) => {
            const pid = line.productId.toString();

            const item = <ProductListItem productCodeCopyable product={line.product} onImageClick={line.onImageClick} />;
            const state = (
              <PickStateBadge state={pickStateOf(line.have, line.need)} testId={`pick-awb-line-state-${oid}-${pid}`} />
            );
            const figures = (
              <PickQty
                full={isMobile}
                have={line.have}
                need={line.need}
                countTestId={`pick-awb-line-count-${oid}-${pid}`}
              />
            );
            const stack = (
              <RackStack
                racks={line.racks}
                rackNames={rackNames}
                unrecorded={line.unrecorded}
                rackTestId={(rackId) => `pick-awb-shelf-${oid}-${pid}-${rackId}`}
                noRackTestId={`pick-awb-noshelf-${oid}-${pid}`}
              />
            );
            const buttons = writer && (
              <CountButtons
                full={isMobile}
                have={line.have}
                need={line.need}
                onStep={(delta) => onStep(line.productId, delta)}
                onFill={() => onFill(line.productId)}
                testIds={{
                  inc: `pick-awb-inc-${oid}-${pid}`,
                  dec: `pick-awb-dec-${oid}-${pid}`,
                  fill: `pick-awb-fill-${oid}-${pid}`,
                }}
              />
            );

            return (
              <Box
                key={pid}
                px="var(--card-padding)"
                py="3"
                data-testid={`pick-awb-line-${oid}-${pid}`}
                data-total={line.need}
                data-done={line.have}
                data-fulfilled={line.have >= line.need ? "true" : undefined}
              >
                {isMobile ? (
                  <PickPhoneBlock item={item} state={state} figures={figures} racks={stack} buttons={buttons} />
                ) : (
                  <Flex align="center" columnGap="card" rowGap="2" wrap="wrap">
                    <Box flex="1 1 14rem" minW="0">
                      {item}
                    </Box>
                    <Box flex="1 1 12rem" minW="0">
                      {stack}
                    </Box>
                    <Flex align="center" gap="card" flexShrink={0} ms="auto">
                      {figures}
                      {/* The state over the buttons — a reader who does not write sees the state alone. */}
                      <Stack gap="1.5" align="flex-end" flexShrink={0}>
                        {state}
                        {buttons}
                      </Stack>
                    </Flex>
                  </Flex>
                )}
              </Box>
            );
          })}
        </Stack>
      </Card.Body>
    </Card.Root>
  );
}

function HeadRef({ icon, label, value, mono = false, lead = false, plain = false, testId }: GroupRef) {
  return (
    <Flex align="center" gap="2" minW="0" maxW="full" fontWeight={lead ? "bold" : undefined} data-testid={testId}>
      <IconHint hint={label}>
        <Icon as={icon} boxSize="4" color="fg.muted" flexShrink={0} aria-label={label} />
      </IconHint>
      {plain ? (
        <Text truncate>{value}</Text>
      ) : (
        <CopyText value={value} mono={mono} fontSize="sm" maxW="full" testId={`${testId}-copy`} />
      )}
    </Flex>
  );
}
