import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Card, Collapsible, Flex, HStack, Icon, Separator, Stack, Text } from "@chakra-ui/react";
import { ChevronDown } from "lucide-react";

import { formatRupiah } from "../../../lib/money";
import { type LineDraft, big, perPiece, totals } from "../draft";

// THE MONEY, as the selling team pays it: each line at its typed total, the goods, the shipping fee, and their sum. The
// restock form's summary — the products fold away under their heading, and the list scrolls inside a sticky column.
// Nothing about the courier's charge at the door: in this flow that is the warehouse's, recorded at Mark Arrived.
export function SummaryCard({ lines, shippingFee }: { lines: LineDraft[]; shippingFee: string }) {
  const { t } = useTranslation();
  const p = "stock.restockCreate.summary";
  const { goods, shipping, total, units } = totals(lines, shippingFee);

  // While the products fold or unfold the list never draws a scrollbar (see the restock form's SummaryCard).
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    if (!moving) return;
    const done = setTimeout(() => setMoving(false), 400);
    return () => clearTimeout(done);
  }, [moving]);

  const row = (label: string, value: string, testId: string) => (
    <Flex align="center" justify="space-between" gap="card">
      <Text fontSize="sm" color="fg.muted">
        {label}
      </Text>
      <Text fontSize="sm" fontWeight="bold" data-testid={testId}>
        {value}
      </Text>
    </Flex>
  );

  return (
    <Card.Root data-testid="restock-summary" minH="0" flexShrink={1}>
      <Card.Body minH="0" display="flex" flexDirection="column">
        <Stack gap="card" minH="0" flex="1">
          <Collapsible.Root defaultOpen onOpenChange={() => setMoving(true)} display="flex" flexDirection="column" minH="0" flexShrink={1}>
            <Collapsible.Trigger
              display="flex"
              alignItems="center"
              justifyContent="space-between"
              gap="card"
              w="full"
              cursor="pointer"
              css={{ "&[data-state=open] .summary-chevron": { transform: "rotate(180deg)" } }}
              data-testid="restock-summary-toggle"
            >
              <HStack gap="1.5">
                <Text fontSize="sm" fontWeight="bold" color="fg.muted">
                  {t(`${p}.products`)}
                </Text>
                <Icon as={ChevronDown} boxSize="4" color="fg.muted" className="summary-chevron" transition="transform 120ms" />
              </HStack>
              <Text fontSize="sm" fontWeight="bold" data-testid="restock-summary-count">
                {lines.length}
              </Text>
            </Collapsible.Trigger>

            <Collapsible.Content display="flex" flexDirection="column" minH="0" onAnimationEnd={() => setMoving(false)}>
              <Stack gap="card" pt="card" minH="0">
                <Separator />
                {lines.length === 0 ? (
                  <Text fontSize="sm" color="fg.muted">
                    {t(`${p}.none`)}
                  </Text>
                ) : (
                  <Stack
                    gap="card"
                    minH="5rem"
                    flexShrink={1}
                    layerStyle="scrollList"
                    overflowY={moving ? "hidden" : "auto"}
                    data-testid="restock-summary-lines"
                  >
                    {lines.map((line) => (
                      <Flex key={line.productId.toString()} gap="card" justify="space-between" align="start">
                        <Stack gap="0" flex="1" minW="0">
                          <Text fontSize="sm" lineClamp={1}>
                            {line.name || line.productCode}
                          </Text>
                          <Text fontSize="xs" color="fg.muted">
                            {big(line.count).toString()} × {formatRupiah(perPiece(line))}
                          </Text>
                        </Stack>
                        <Text fontSize="sm" flexShrink={0}>
                          {formatRupiah(big(line.total))}
                        </Text>
                      </Flex>
                    ))}
                  </Stack>
                )}
              </Stack>
            </Collapsible.Content>
          </Collapsible.Root>

          <Separator />
          {row(t(`${p}.units`), units.toLocaleString("id-ID"), "summary-units")}
          {row(t(`${p}.itemsTotal`), formatRupiah(goods), "summary-items-total")}
          {row(t(`${p}.shipping`), formatRupiah(shipping), "summary-shipping")}
          <Separator />
          <Flex align="center" justify="space-between" gap="card">
            <Text fontWeight="bold">{t(`${p}.grandTotal`)}</Text>
            <Text fontSize="lg" fontWeight="bold" data-testid="summary-grand-total">
              {formatRupiah(total)}
            </Text>
          </Flex>
        </Stack>
      </Card.Body>
    </Card.Root>
  );
}
