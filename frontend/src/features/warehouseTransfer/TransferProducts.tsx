import { useMemo, useState } from "react";
import type { MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Button, CloseButton, Dialog, Flex, Icon, Portal, Span, Stack, Text } from "@chakra-ui/react";
import { Grid3x3, Package } from "lucide-react";

import type { WarehouseTransfer, WarehouseTransferItem } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { WarehouseTransferStatus as S } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { ImagePreview, type PreviewTarget } from "../../components/feedback/ImagePreview";
import { ProductListItem } from "../../components/products/ProductListItem";
import { CountPill } from "../inventory/LineOutcome";
import { useProductsByIds } from "../products/queries";
import { useRacks } from "../racks/queries";
import { unitsSent } from "./summary";

// A TRANSFER'S PRODUCTS, WITH THEIR RACKS — what a warehouse reads before it acts on the box, and the list's own "what is
// in it": each product as it is drawn everywhere (picture, name, a SKU to copy), how many go, and the racks, a pill per
// rack with its units in a circle.
//
//   [▣] Beras Pandan Wangi 5kg                       (Dikirim ⑩)
//       SKU-BERAS-5K ⧉
//       Ambil dari  (A-01-1 ④) (A-01-2 ⑥)
//
// WHICH RACKS depends on which end reads it. The sender reads where to TAKE the units from — the pick list, chosen at
// create. The receiver cannot name the sender's racks (they are another warehouse's), so it reads where the good units
// were PUT, once the box is counted — and no racks before that. NO MONEY: the goods are the selling team's.

type Racks = "picks" | "putAway" | "none";

function racksFor(transfer: WarehouseTransfer, teamId: bigint): Racks {
  if (transfer.fromWarehouseId === teamId) return "picks";
  if (transfer.toWarehouseId === teamId && transfer.status === S.ACCEPTED) return "putAway";

  return "none";
}

/** The list alone — inside a dialog of its own (TransferProductsDialog), or in an act's dialog (Proses). */
export function TransferProductList({
  transfer,
  teamId,
  testId = "transfer-products",
}: {
  transfer: WarehouseTransfer;
  /** The warehouse reading it — which decides the racks named. */
  teamId: bigint;
  testId?: string;
}) {
  const { t } = useTranslation();
  const items = transfer.items;
  const racks = racksFor(transfer, teamId);
  const rackList = useRacks({ warehouseId: teamId, enabled: racks !== "none" }).data;
  const rackOf = useMemo(() => new Map((rackList ?? []).map((rack) => [rack.id.toString(), rack])), [rackList]);
  const covers = useProductsByIds({ teamId, productIds: useMemo(() => items.map((item) => item.productId), [items]) });
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const placesOf = (item: WarehouseTransferItem) =>
    racks === "picks" ? item.picks : racks === "putAway" ? item.placements : [];

  return (
    <Stack gap="0" minW="0" data-testid={testId}>
      {/* What the list is, said once before it. */}
      <Text fontSize="sm" color="fg.muted" pt="3" data-testid={`${testId}-intro`}>
        {t(`warehouseTransfer.products.intro.${racks}`)}
      </Text>
      {items.map((item, i) => {
        const cover = covers.data?.get(item.productId.toString());
        const src = cover?.defaultImageUrl || cover?.defaultImageThumbnailUrl || "";
        const places = placesOf(item);
        const id = `${testId}-${item.id}`;

        return (
          <Stack key={item.id.toString()} gap="2" py="3" borderTopWidth={i === 0 ? "0" : "1px"} borderColor="border" data-testid={id}>
            <Flex align="center" gap="3" minW="0">
              <Box flex="1" minW="0">
                <ProductListItem
                  product={{
                    id: item.productId,
                    productCode: item.productCode,
                    name: item.name,
                    defaultImageUrl: cover?.defaultImageUrl,
                    defaultImageThumbnailUrl: cover?.defaultImageThumbnailUrl,
                  }}
                  productCodeCopyable
                  onImageClick={src ? () => setPreview({ src, title: item.name, caption: item.productCode }) : undefined}
                />
              </Box>
              <CountPill
                label={t("warehouseTransfer.table.sent")}
                figure={item.count}
                palette="gray"
                testId={`${id}-sent-pill`}
                figureTestId={`${id}-sent`}
              />
            </Flex>
            {places.length > 0 && (
              <Flex align="center" gap="2" wrap="wrap" data-testid={`${id}-racks`}>
                {/* Where they were put is named; where to take them from is said once, over the list. */}
                {racks === "putAway" && (
                  <Text fontSize="xs" color="fg.muted">
                    {t("warehouseTransfer.table.putAway")}
                  </Text>
                )}
                {places.map((place) => {
                  const key = place.placementId.toString();

                  const rack = rackOf.get(key);

                  return (
                    <RackChip
                      key={key}
                      code={rack?.code ?? `#${key}`}
                      name={rack?.name ?? ""}
                      units={place.quantity}
                      palette={racks === "picks" ? "primary" : "success"}
                      testId={`${id}-rack`}
                    />
                  );
                })}
              </Flex>
            )}
          </Stack>
        );
      })}

      <ImagePreview target={preview} onClose={() => setPreview(null)} />
    </Stack>
  );
}

// ONE RACK AND ITS UNITS — in a tone of its own, so the racks stand out from the product's other pills: the rack's
// icon, its code bold over its name (when it has one), and the units in a filled circle.
//
//   ╭ ▦  A-01-1        ④ ╮
//   ╰    Aisle A bawah    ╯
function RackChip({
  code,
  name,
  units,
  palette,
  testId,
}: {
  code: string;
  name: string;
  units: bigint;
  palette: "primary" | "success";
  testId: string;
}) {
  return (
    <Flex
      align="center"
      gap="2"
      ps="2.5"
      pe="1.5"
      py="1"
      borderRadius="l2"
      borderWidth="1px"
      colorPalette={palette}
      bg="colorPalette.subtle"
      borderColor="colorPalette.muted"
      maxW="full"
      minW="0"
      data-testid={testId}
      data-rack-code={code}
    >
      <Icon as={Grid3x3} boxSize="4" color="colorPalette.fg" flexShrink={0} />
      <Stack gap="0" minW="0">
        <Span fontSize="sm" fontWeight="bold" color="colorPalette.fg" lineHeight="short" data-testid={`${testId}-code`}>
          {code}
        </Span>
        {name !== "" && (
          <Span fontSize="2xs" color="fg.muted" lineHeight="short" truncate data-testid={`${testId}-name`}>
            {name}
          </Span>
        )}
      </Stack>
      <Badge variant="solid" size="sm" rounded="full" minW="5" justifyContent="center" fontWeight="bold" flexShrink={0} data-testid={`${testId}-count`}>
        {units.toString()}
      </Badge>
    </Flex>
  );
}

// A row is clickable, and a portalled dialog's clicks still bubble through React to it — so every click here stops.
const stop = (e: MouseEvent) => e.stopPropagation();

/** The products in a dialog of their own — opened from a list row, or from an act's dialog to check the box against. */
export function TransferProductsDialog({
  transfer,
  teamId,
  open,
  onOpenChange,
  testId = "transfer-products",
}: {
  transfer: WarehouseTransfer;
  teamId: bigint;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  testId?: string;
}) {
  const { t } = useTranslation();

  return (
    <Dialog.Root open={open} onOpenChange={(e) => onOpenChange(e.open)} size="lg" lazyMount unmountOnExit scrollBehavior="inside">
      <Portal>
        <Dialog.Backdrop onClick={stop} />
        <Dialog.Positioner onClick={stop}>
          <Dialog.Content data-testid={`${testId}-dialog`}>
            <Dialog.Header>
              <Stack gap="0">
                <Dialog.Title>{t("warehouseTransfer.products.title", { id: transfer.id.toString() })}</Dialog.Title>
                <Text fontSize="sm" color="fg.muted">
                  {t("warehouseTransfer.table.itemsSummary", {
                    count: transfer.items.length,
                    pieces: unitsSent(transfer.items).toString(),
                  })}
                </Text>
              </Stack>
            </Dialog.Header>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>
            <Dialog.Body pt="0" pb="6">
              <TransferProductList transfer={transfer} teamId={teamId} testId={testId} />
            </Dialog.Body>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

/**
 * THE WAREHOUSE LIST'S PRODUCT CELL — the size of the box, then its first SKU as the way into the dialog. Always a way
 * in, one product too: the racks are in there.
 */
export function TransferProductsCell({ transfer, teamId }: { transfer: WarehouseTransfer; teamId: bigint }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [first, ...rest] = transfer.items;
  const id = transfer.id.toString();

  if (!first) {
    return (
      <Span fontSize="xs" color="fg.muted">
        {t("warehouseTransfer.table.noProducts")}
      </Span>
    );
  }

  return (
    <Stack gap="0" minW="0">
      <Span fontWeight="medium">
        {t("warehouseTransfer.table.itemsSummary", { count: transfer.items.length, pieces: unitsSent(transfer.items).toString() })}
      </Span>
      <Button
        variant="plain"
        size="xs"
        h="auto"
        px="0"
        alignSelf="flex-start"
        justifyContent="flex-start"
        fontWeight="normal"
        color="fg.muted"
        textDecoration="underline"
        textDecorationStyle="dotted"
        data-testid={`transfer-products-open-${id}`}
        onClick={(e) => {
          stop(e);
          setOpen(true);
        }}
      >
        {rest.length === 0
          ? first.productCode
          : t("warehouseTransfer.table.firstAndMore", { productCode: first.productCode, count: rest.length })}
      </Button>
      <TransferProductsDialog transfer={transfer} teamId={teamId} open={open} onOpenChange={setOpen} testId={`transfer-products-${id}`} />
    </Stack>
  );
}

/** A button that opens the products to check the box against — in an act's dialog (Kirim). */
export function TransferProductsButton({ transfer, teamId, testId }: { transfer: WarehouseTransfer; teamId: bigint; testId: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant="outline" size="sm" alignSelf="flex-start" data-testid={testId} onClick={() => setOpen(true)}>
        <Icon as={Package} boxSize="4" />
        {t("warehouseTransfer.products.open")}
      </Button>
      <TransferProductsDialog transfer={transfer} teamId={teamId} open={open} onOpenChange={setOpen} testId={`${testId}-list`} />
    </>
  );
}
