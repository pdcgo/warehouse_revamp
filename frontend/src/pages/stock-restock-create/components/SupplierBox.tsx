import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Box, Button, Flex, HStack, Icon, Text } from "@chakra-ui/react";
import { ArrowLeftRight, Link2 } from "lucide-react";

import type { SupplierChannel } from "../../../gen/warehouse/supplier/v1/supplier_channel_pb";
import type { SupplierRecord } from "../../../features/suppliers/adapt";
import { LineSupplier } from "../../../features/restock/LineSupplier";
import { SupplierChannelPicker, type SupplierChannelPick } from "../../../components/pickers/SupplierChannelPicker";

// WHERE SOMETHING WAS BOUGHT, AS A FIELD — the restock form's box (tampilan-ikut-layar-yang-ada), for the card's
// supplier for all products and for each line: the supplier, and under it the store or "No store — bought offline".
// The form's own copy lives in pages/restock-form, which this page does not touch.
//
//   │ Belum dipilih                [⛓ Pilih Supplier] │    nothing yet
//   │ PT Tekstil Nusantara             [⇄ Ganti] ✕ │    chosen
//   │ Shopee · Tekstil Nusantara ID                 │
export function SupplierBox({
  teamId,
  value,
  suppliers,
  channels,
  onPick,
  noneText,
  after,
  actions,
  testId,
}: {
  teamId: bigint;
  /** What is chosen; `supplierId` 0n = nothing yet, `supplierChannelId` 0n = no store. */
  value: SupplierChannelPick;
  suppliers: Record<string, SupplierRecord>;
  channels: Record<string, SupplierChannel>;
  onPick: (pick: SupplierChannelPick) => void;
  noneText: string;
  /** After the supplier's name — the "Follows all" mark. */
  after?: ReactNode;
  /** More actions at the box's end — ✕. */
  actions?: ReactNode;
  /** `<testId>-field` is the box, `<testId>-shown` what it says, `<testId>-picker` the popup. */
  testId: string;
}) {
  const { t } = useTranslation();
  const chosen = value.supplierId > 0n;

  return (
    <Flex
      gap="2"
      align="center"
      borderWidth="1px"
      borderColor="border.emphasized"
      borderRadius="md"
      px="3"
      h="14"
      minW="0"
      data-testid={`${testId}-field`}
    >
      <Box flex="1" minW="0">
        {chosen ? (
          <LineSupplier
            supplierId={value.supplierId}
            supplierChannelId={value.supplierChannelId}
            suppliers={suppliers}
            channels={channels}
            after={after}
            testId={`${testId}-shown`}
          />
        ) : (
          <Text fontSize="sm" color="fg.muted" lineClamp={1} data-testid={`${testId}-shown`}>
            {noneText}
          </Text>
        )}
      </Box>

      <HStack gap="1" flexShrink={0}>
        <SupplierChannelPicker
          teamId={teamId}
          value={chosen ? value : undefined}
          onChange={onPick}
          testId={`${testId}-picker`}
          trigger={
            <Button type="button" size="xs" variant="outline">
              <Icon as={chosen ? ArrowLeftRight : Link2} boxSize="4" />
              {chosen ? t("stock.restockCreate.changeSupplier") : t("stock.restockCreate.pickSupplier")}
            </Button>
          }
        />
        {actions}
      </HStack>
    </Flex>
  );
}
