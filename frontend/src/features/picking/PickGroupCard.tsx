import type { ReactNode } from "react";
import { Box, Card, Flex, Icon, Stack, StackSeparator, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";

import type { RackStackEntry } from "./RackStack";
import { RackStack } from "./RackStack";
import { ProductListItem, type ProductListItemProps } from "../../components/products/ProductListItem";
import { CountButtons, PickQty } from "./pickParts";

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

/** What heads the card: an order by its AWB, a transfer by its number. */
export interface GroupHead {
  icon: LucideIcon;
  title: string;
  /** The title is a code — an AWB reads in the code's own letters. */
  mono?: boolean;
  /** After the title, muted. */
  sub?: ReactNode;
}

// ONE TRANSACTION'S PRODUCTS, AS ONE CARD — the *Per AWB* view of an order's pick, *Per Transfer* of a transfer's. A card
// per transaction, its products as ROWS, not cards — so one with three products is three lines, not three cards:
//
//   ┌ 🚚 AWB AJ0876206209 · Pesanan #101                                       3 / 4 [Sebagian] ┐
//   │ [img] Kaos Polos Hitam — M · KPH-M   (▦ A-01-1 ①) (▦ A-01-2 ①)          1 / 2  [−][+][Penuhi] │
//   │                                                                  [Sebagian]                   │
//   │ [img] Kaos Polos Putih — L · KPP-L   (▦ Diproses ①)               1 / 1  [−][+][Penuhi] │
//   │                                                                   [Diambil]                   │
//   └────────────────────────────────────────────────────────────────────────────────────────────┘
//
// A row is drawn as a product card is — the count over its state, a pill per rack — and wraps where the card is narrow:
// the product, then its racks, then the count and the buttons. The order's own count heads the card, its state beside it.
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
  const done = have >= need;
  const oid = id.toString();

  return (
    <Card.Root
      size="sm"
      borderColor={done ? "success.emphasized" : "border"}
      transition="border-color 120ms"
      data-testid={`pick-awb-${oid}`}
      data-fulfilled={done ? "true" : undefined}
    >
      <Card.Header>
        <Flex align="center" gap="2" wrap="wrap">
          <Icon as={head.icon} boxSize="4" color="fg.muted" />
          <Text fontWeight="bold" fontFamily={head.mono ? "mono" : undefined}>
            {head.title}
          </Text>
          {head.sub && (
            <Text fontSize="sm" color="fg.muted">
              · {head.sub}
            </Text>
          )}
          <Box ms="auto">
            <PickQty
              inline
              have={have}
              need={need}
              countTestId={`pick-awb-count-${oid}`}
              stateTestId={`pick-awb-state-${oid}`}
            />
          </Box>
        </Flex>
      </Card.Header>
      <Card.Body>
        <Stack gap="0" separator={<StackSeparator />}>
          {lines.map((line) => {
            const pid = line.productId.toString();

            return (
              <Flex
                key={pid}
                align="center"
                columnGap="card"
                rowGap="2"
                wrap="wrap"
                py="2.5"
                data-testid={`pick-awb-line-${oid}-${pid}`}
                data-total={line.need}
                data-done={line.have}
                data-fulfilled={line.have >= line.need ? "true" : undefined}
              >
                <Box flex="1 1 14rem" minW="0">
                  <ProductListItem productCodeCopyable product={line.product} onImageClick={line.onImageClick} />
                </Box>
                <Box flex="1 1 12rem" minW="0">
                  <RackStack
                    racks={line.racks}
                    rackNames={rackNames}
                    unrecorded={line.unrecorded}
                    rackTestId={(rackId) => `pick-awb-shelf-${oid}-${pid}-${rackId}`}
                    noRackTestId={`pick-awb-noshelf-${oid}-${pid}`}
                  />
                </Box>
                <Flex align="center" gap="3" flexShrink={0} ms="auto">
                  <PickQty
                    have={line.have}
                    need={line.need}
                    countTestId={`pick-awb-line-count-${oid}-${pid}`}
                    stateTestId={`pick-awb-line-state-${oid}-${pid}`}
                  />
                  {writer && (
                    <CountButtons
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
                  )}
                </Flex>
              </Flex>
            );
          })}
        </Stack>
      </Card.Body>
    </Card.Root>
  );
}
