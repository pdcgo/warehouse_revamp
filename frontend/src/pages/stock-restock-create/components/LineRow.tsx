import { useTranslation } from "react-i18next";
import { Badge, Box, Field, Flex, Icon, IconButton, SimpleGrid, Stack } from "@chakra-ui/react";
import { Trash2 } from "lucide-react";

import { CurrencyInput } from "../../../components/inputs/CurrencyInput";
import { QuantityInput } from "../../../components/inputs/QuantityInput";
import { ProductListItem } from "../../../components/products/ProductListItem";
import { useIsMobile } from "../../../layouts/shell";
import { formatRupiah } from "../../../lib/money";
import type { SupplierChannel } from "../../../gen/warehouse/supplier/v1/supplier_channel_pb";
import type { SupplierRecord } from "../../../features/suppliers/adapt";
import { type LineDraft, big, perPiece } from "../draft";
import { SupplierBox } from "./SupplierBox";

// ONE LINE OF THE RESTOCK, a row of the Produk card (never a card inside a card) — the restock form's line, cut to what
// RestockCreateRequest.items carries: the product, its supplier and the store it was bought from, the count and the TOTAL as the invoice prints them. The
// per-piece price is derived for the eye; the total is what is stored.
export function LineRow({
  line,
  index,
  teamId,
  suppliers,
  channels,
  hasAllSupplier,
  onPatch,
  onRemove,
}: {
  line: LineDraft;
  index: number;
  teamId: bigint;
  /** The names of every picked supplier and store, read once for the whole form. */
  suppliers: Record<string, SupplierRecord>;
  channels: Record<string, SupplierChannel>;
  /** The form has a supplier for all products — a line following it says so. */
  hasAllSupplier: boolean;
  onPatch: (patch: Partial<LineDraft>) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const p = "stock.restockCreate";
  const id = `restock-line-${index}`;

  const removeButton = (
    <IconButton
      type="button"
      size="xs"
      variant="ghost"
      colorPalette="error"
      aria-label={t(`${p}.items.remove`)}
      data-testid={`restock-remove-${index}`}
      onClick={onRemove}
    >
      <Icon as={Trash2} boxSize="4" />
    </IconButton>
  );

  const numbers = (
    <>
      <Field.Root required w={isMobile ? "full" : "auto"}>
        <Field.Label>
          {t(`${p}.items.count`)}
          <Field.RequiredIndicator />
        </Field.Label>
        <QuantityInput
          min={1}
          width={isMobile ? "full" : "16"}
          value={line.count}
          testId={`restock-qty-${index}`}
          aria-label={t(`${p}.items.count`)}
          onChange={(count) => onPatch({ count })}
        />
      </Field.Root>

      <Field.Root required w={isMobile ? "full" : "36"}>
        <Field.Label>
          {t(`${p}.items.total`)}
          <Field.RequiredIndicator />
        </Field.Label>
        <CurrencyInput
          value={line.total}
          aria-label={t(`${p}.items.total`)}
          data-testid={`restock-total-${index}`}
          onChange={(total) => onPatch({ total })}
        />
        <Field.HelperText data-testid={`restock-per-piece-${index}`}>
          {big(line.count) > 0n ? t(`${p}.items.perPiece`, { price: formatRupiah(perPiece(line)) }) : t(`${p}.items.totalHelp`)}
        </Field.HelperText>
      </Field.Root>
    </>
  );

  return (
    <Box data-testid={id}>
      <Stack gap="card">
        <ProductListItem
          product={{
            id: line.productId,
            productCode: line.productCode,
            name: line.name,
            defaultImageUrl: line.imageUrl,
            defaultImageThumbnailUrl: line.thumbnailUrl,
          }}
          action={
            isMobile ? (
              removeButton
            ) : (
              <Flex gap="card" align="start" justify="end">
                {numbers}
                <Box pt="6">{removeButton}</Box>
              </Flex>
            )
          }
        />

        {isMobile && (
          <SimpleGrid columns={2} gap="card">
            {numbers}
          </SimpleGrid>
        )}

        <Stack gap="1.5" maxW={{ md: "md" }} data-testid={`${id}-supplier`}>
          <Field.Root required>
            <Field.Label>
              {t(`${p}.items.supplier`)}
              <Field.RequiredIndicator />
            </Field.Label>
          </Field.Root>
          <SupplierBox
            teamId={teamId}
            value={{ supplierId: line.supplierId, supplierChannelId: line.supplierChannelId }}
            suppliers={suppliers}
            channels={channels}
            // A pick of its own — the line stops following the supplier for all products.
            onPick={(pick) => onPatch({ ...pick, followsAll: false })}
            noneText={t(`${p}.supplierNone`)}
            after={
              hasAllSupplier && line.followsAll && line.supplierId > 0n && (
                <Badge size="sm" variant="subtle" colorPalette="info" flexShrink={0} data-testid={`${id}-supplier-follows`}>
                  {t(`${p}.followsAll`)}
                </Badge>
              )
            }
            testId={`${id}-supplier`}
          />
        </Stack>
      </Stack>
    </Box>
  );
}
