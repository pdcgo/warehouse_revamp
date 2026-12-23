import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Card, Collapsible, Flex, HStack, Icon, Separator, Stack, Text } from "@chakra-ui/react";
import { ChevronDown, Info } from "lucide-react";

/** One line as the summary reads it — a count that is not valid reads 0. */
export interface SummaryLine {
  key: string;
  name: string;
  count: bigint;
}

// THE RINGKASAN OF A FORM THAT ASKS NO PRICE — a transfer's, a custom shipment's: the restock form's (MoneySummary)
// without its prices. The system fills the value from the batches at create (the-system-fills-a-transfers-prices,
// a-sample-is-a-stock-out-at-batch-value), so the form adds up what the TEAM decides — each product and how many, and the
// pieces together — and says so in a grey alert under them (`hint`). No shipping: it is its own card's, beside it. The
// products fold away under their heading, and in a column capped at the window the list is the part that gives way
// (`minH="0"` down the chain), as the restock's.
export function GoodsSummary({
  lines,
  hint,
  testId,
  piecesTestId,
}: {
  lines: SummaryLine[];
  /** Why no price is shown — where the value comes from. */
  hint: string;
  testId: string;
  /** The total's own id — the pieces together. */
  piecesTestId: string;
}) {
  const { t } = useTranslation();
  const pieces = lines.reduce((sum, l) => sum + l.count, 0n);

  // While the products fold or unfold, nothing scrolls (the-summary-folds-without-a-scrollbar) — the restock summary's way.
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    if (!moving) return;
    const done = setTimeout(() => setMoving(false), 400);

    return () => clearTimeout(done);
  }, [moving]);

  return (
    <Card.Root data-testid={testId} minH="0" flexShrink={1}>
      <Card.Body minH="0" display="flex" flexDirection="column">
        <Stack gap="card" minH="0" flex="1">
          <Collapsible.Root
            defaultOpen
            onOpenChange={() => setMoving(true)}
            display="flex"
            flexDirection="column"
            minH="0"
            flexShrink={1}
          >
            <Collapsible.Trigger
              display="flex"
              alignItems="center"
              justifyContent="space-between"
              gap="card"
              w="full"
              cursor="pointer"
              css={{ "&[data-state=open] .summary-chevron": { transform: "rotate(180deg)" } }}
              data-testid={`${testId}-toggle`}
            >
              <HStack gap="1.5">
                <Text fontSize="sm" fontWeight="bold" color="fg.muted">
                  {t("warehouseTransfer.form.summary.products")}
                </Text>
                <Icon as={ChevronDown} boxSize="4" color="fg.muted" className="summary-chevron" transition="transform 120ms" />
              </HStack>
              <Text fontSize="sm" fontWeight="bold" data-testid={`${testId}-count`}>
                {lines.length}
              </Text>
            </Collapsible.Trigger>

            <Collapsible.Content
              display="flex"
              flexDirection="column"
              minH="0"
              onAnimationEnd={() => setMoving(false)}
              data-testid={`${testId}-products-list`}
            >
              <Stack gap="card" pt="card" minH="0">
                <Separator />

                {lines.length === 0 ? (
                  <Text fontSize="sm" color="fg.muted">
                    {t("warehouseTransfer.form.summary.none")}
                  </Text>
                ) : (
                  <Stack
                    gap="card"
                    minH="5rem"
                    flexShrink={1}
                    layerStyle="scrollList"
                    overflowY={moving ? "hidden" : "auto"}
                    data-testid={`${testId}-lines`}
                  >
                    {lines.map((line) => (
                      <Flex key={line.key} gap="card" justify="space-between" align="start">
                        <Text fontSize="sm" lineClamp={1} flex="1" minW="0">
                          {line.name}
                        </Text>
                        <Text fontSize="sm" flexShrink={0}>
                          {t("warehouseTransfer.form.summary.pcs", { count: line.count.toString() })}
                        </Text>
                      </Flex>
                    ))}
                  </Stack>
                )}
              </Stack>
            </Collapsible.Content>
          </Collapsible.Root>

          <Separator />

          <Flex align="center" justify="space-between" gap="card">
            <Text fontWeight="bold">{t("warehouseTransfer.form.summary.units")}</Text>
            <Text fontSize="lg" fontWeight="bold" data-testid={piecesTestId}>
              {t("warehouseTransfer.form.summary.pcs", { count: pieces.toString() })}
            </Text>
          </Flex>

          {/* NO PRICE ON THE FORM — said once, under the figures, a grey alert by its info icon. */}
          <Alert.Root status="neutral" bg="bg.muted" color="fg" alignItems="flex-start" data-testid={`${testId}-value-hint`}>
            <Alert.Indicator color="fg.muted">
              <Icon as={Info} />
            </Alert.Indicator>
            <Alert.Description fontSize="xs">{hint}</Alert.Description>
          </Alert.Root>
        </Stack>
      </Card.Body>
    </Card.Root>
  );
}
