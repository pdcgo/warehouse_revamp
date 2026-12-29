import { Box, Card, Flex, Stack, Text } from "@chakra-ui/react";

import type { RackStackEntry } from "./RackStack";
import { RackStack } from "./RackStack";
import { ProductListItem, type ProductListItemProps } from "../../components/products/ProductListItem";
import { useIsMobile } from "../../layouts/shell";
import { CountButtons, PickPhoneBlock, PickQty, PickStateBadge, pickStateOf } from "./pickParts";

/** The test ids a card carries. */
export interface PickCardTestIds {
  card: string;
  count: string;
  state: string;
  inc: string;
  dec: string;
  fill: string;
  rack: (rackId: bigint) => string;
  noRack: string;
}

// ONE PRODUCT TO TAKE, AS A CARD — the *Produk* view (a-product-is-fulfilled-by-scan-or-by-hand):
//
//   ┌──────────────────────────────────────────────────────────────┐
//   │ [img] Kaos Polos Hitam — M · KPH-M ⧉               [Sebagian] │   Menunggu · Sebagian · Diambil
//   │ untuk 3 pesanan                       [Diminta 4][Dipindai 1] │   a gray box each, amber and green
//   │ (▦ A-01-1 Aisle A bawah ①) (▦ A-01-2 ①) (▦ B-02-1 ②)          │   a pill per rack
//   │                                     [−] [+] [✓✓ Penuhi]       │
//   └──────────────────────────────────────────────────────────────┘
//
// THE COUNT IS TWO FIGURES UNDER ITS STATE, NO BAR (PickQty), THE BUTTONS UNDER THEM; A RACK IS A PILL with the rack icon before it
// (a-rack-is-a-pill-with-the-rack-icon). Fulfilled, quietly: *Diambil* in green and the border with it — no green ground,
// no extra line. The picture opens big (a-small-picture-opens-its-preview). A reader who does not write sees no buttons.
export function PickProductCard({
  product,
  need,
  have,
  racks,
  unrecorded,
  rackNames,
  caption,
  writer,
  onStep,
  onFill,
  onImageClick,
  testIds,
}: {
  product: ProductListItemProps["product"];
  need: number;
  have: number;
  racks: readonly RackStackEntry[];
  unrecorded: number;
  rackNames: ReadonlyMap<string, string>;
  /** A line under the product — *untuk 3 pesanan*. */
  caption?: string;
  writer: boolean;
  onStep: (delta: 1 | -1) => void;
  onFill: () => void;
  onImageClick?: () => void;
  testIds: PickCardTestIds;
}) {
  const isMobile = useIsMobile();
  const done = have >= need;

  const item = <ProductListItem productCodeCopyable product={product} onImageClick={onImageClick} />;
  const under = caption && (
    <Text fontSize="xs" color="fg.muted">
      {caption}
    </Text>
  );
  const state = <PickStateBadge state={pickStateOf(have, need)} testId={testIds.state} />;
  const figures = <PickQty full={isMobile} have={have} need={need} countTestId={testIds.count} />;
  const stack = (
    <RackStack
      racks={racks}
      rackNames={rackNames}
      unrecorded={unrecorded}
      rackTestId={testIds.rack}
      noRackTestId={testIds.noRack}
    />
  );
  const buttons = writer && (
    <CountButtons full={isMobile} have={have} need={need} onStep={onStep} onFill={onFill} testIds={testIds} />
  );

  return (
    <Card.Root
      size="sm"
      borderColor={done ? "success.emphasized" : "border"}
      transition="border-color 120ms"
      data-testid={testIds.card}
      data-total={need}
      data-done={have}
      data-fulfilled={done ? "true" : undefined}
    >
      <Card.Body>
        {isMobile ? (
          <PickPhoneBlock item={item} state={state} caption={under} figures={figures} racks={stack} buttons={buttons} />
        ) : (
          <Stack gap="3">
            <Flex align="flex-start" gap="3">
              <Stack gap="1" flex="1" minW="0">
                {item}
                {under}
              </Stack>
              <Stack gap="1.5" align="flex-end" flexShrink={0}>
                {state}
                {figures}
              </Stack>
            </Flex>
            <Flex align="center" gap="card">
              <Box flex="1" minW="0">
                {stack}
              </Box>
              {buttons}
            </Flex>
          </Stack>
        )}
      </Card.Body>
    </Card.Root>
  );
}
