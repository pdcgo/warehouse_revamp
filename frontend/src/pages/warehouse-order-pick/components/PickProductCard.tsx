import { Box, Card, Flex, Stack, Text } from "@chakra-ui/react";

import type { RackStackEntry } from "../../../features/picking/RackStack";
import { RackStack } from "../../../features/picking/RackStack";
import { ProductListItem, type ProductListItemProps } from "../../../components/products/ProductListItem";
import { CountButtons, PickQty } from "./pickParts";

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
//   │ [img] Kaos Polos Hitam — M · KPH-M ⧉                    1 / 4 │   the count over its state
//   │       untuk 3 pesanan                              [Sebagian] │   (Menunggu · Sebagian · Diambil)
//   │ (▦ A-01-1 Aisle A bawah ×1) (▦ A-01-2 ×1) (▦ B-02-1 ×2)        │   a pill per rack
//   │                                     [−] [+] [✓✓ Penuhi]       │
//   └──────────────────────────────────────────────────────────────┘
//
// THE COUNT IS A NUMBER OVER ITS STATE, NO BAR (owner, with a picture of it: *"buat seperti ini saja qty di produknya, tidak
// perlu progress per card"*); A RACK IS A PILL with the rack icon before it (*"untuk rack buat pill per rack dengan icon
// rack di depannya"*). Fulfilled, quietly: *Diambil* in green and the border with it — no green ground, no extra line. The
// picture opens big (a-small-picture-opens-its-preview). A reader who does not write sees no buttons.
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
  const done = have >= need;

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
        <Stack gap="3">
          <Flex align="flex-start" gap="3">
            <Stack gap="1" flex="1" minW="0">
              <ProductListItem productCodeCopyable product={product} onImageClick={onImageClick} />
              {caption && (
                <Text fontSize="xs" color="fg.muted">
                  {caption}
                </Text>
              )}
            </Stack>
            <PickQty have={have} need={need} countTestId={testIds.count} stateTestId={testIds.state} />
          </Flex>

          <Flex align="center" columnGap="card" rowGap="2" wrap="wrap">
            <Box flex="1 1 16rem" minW="0">
              <RackStack
                pills
                racks={racks}
                rackNames={rackNames}
                unrecorded={unrecorded}
                rackTestId={testIds.rack}
                noRackTestId={testIds.noRack}
              />
            </Box>
            {writer && (
              <Box ms="auto">
                <CountButtons
                  have={have}
                  need={need}
                  onStep={onStep}
                  onFill={onFill}
                  testIds={{ inc: testIds.inc, dec: testIds.dec, fill: testIds.fill }}
                />
              </Box>
            )}
          </Flex>
        </Stack>
      </Card.Body>
    </Card.Root>
  );
}
