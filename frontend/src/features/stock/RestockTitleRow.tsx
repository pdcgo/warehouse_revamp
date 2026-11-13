import type { ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Box, Flex, HStack, Heading, Icon, IconButton, Span, Stack } from "@chakra-ui/react";
import { ArrowLeft } from "lucide-react";

import type { Restock } from "../../gen/warehouse/stock/v1/restock_pb";
import { CopyText } from "../../components/chrome/CopyText";

// A STOCK RESTOCK PAGE'S TITLE ROW — the restock pages' shape (tampilan-ikut-layar-yang-ada):
//
//   ←  INV/2026/11/0042 ⧉   [On the way]                                   [⊘ Cancel Restock]
//      Receipt JNE0012345678 ⧉
//
//   ←  JNE0012345678 ⧉   [On the way]          ← the warehouse's page, or no order id: the receipt leads, alone
//
// Back is its icon alone; the order id is the title, copyable, the receipt under it. ONE builder, drawn twice: as the
// page's title and as the sticky bar once the title has scrolled behind it (`stuck`).
export function RestockTitleRow({
  stuck,
  restock,
  onBack,
  titleRef,
  badges,
  actions,
  withOrderId = true,
}: {
  stuck: boolean;
  restock: Restock;
  onBack: () => void;
  titleRef?: RefObject<HTMLDivElement>;
  badges?: ReactNode;
  actions?: ReactNode;
  /** False on the warehouse's page — the receipt finds the box at the door. */
  withOrderId?: boolean;
}) {
  const { t } = useTranslation();
  const orderId = withOrderId ? (restock.orderId ?? "").trim() : "";
  const receipt = restock.receipt.trim();
  const id = (base: string) => (stuck ? undefined : base);
  const lead = orderId !== "" ? "orderId" : receipt !== "" ? "receipt" : "number";

  return (
    <Flex ref={stuck ? undefined : titleRef} align="center" gap={stuck ? "2" : { base: "2", md: "card" }} minW="0">
      <IconButton
        size="sm"
        variant="ghost"
        flexShrink={0}
        aria-label={t("stock.restockDetail.back")}
        title={t("stock.restockDetail.back")}
        data-testid={stuck ? "restock-detail-sticky-back" : "restock-detail-back"}
        onClick={onBack}
      >
        <Icon as={ArrowLeft} boxSize="4" />
      </IconButton>

      <Stack gap={stuck ? "0" : "1"} minW="0" flex="1">
        <HStack gap="2" minW="0" wrap={stuck ? "nowrap" : "wrap"}>
          <Heading size={stuck ? "md" : "lg"} minW="0" maxW="full" data-testid={id("restock-detail-title")}>
            {lead === "number" ? (
              <Span>#{restock.id.toString()}</Span>
            ) : (
              <Box minW="0">
                <CopyText
                  value={lead === "orderId" ? orderId : receipt}
                  mono={lead === "receipt"}
                  fontSize="inherit"
                  maxW={stuck ? "14rem" : "full"}
                  testId={id(lead === "orderId" ? "restock-detail-order-id" : "restock-detail-receipt")}
                />
              </Box>
            )}
          </Heading>
          {badges}
        </HStack>

        {lead === "orderId" && (
          <HStack gap="1.5" fontSize="sm" color="fg.muted" minW="0">
            <Span fontSize="xs" flexShrink={0}>
              {t("stock.restockList.receiptLabel")}
            </Span>
            <CopyText value={receipt} mono maxW={stuck ? "12rem" : "full"} testId={id("restock-detail-receipt")} />
          </HStack>
        )}
      </Stack>

      {actions}
    </Flex>
  );
}
