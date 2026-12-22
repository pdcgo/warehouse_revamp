import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Card, Collapsible, Flex, HStack, Icon, Separator, Stack, Text } from "@chakra-ui/react";
import { ChevronDown } from "lucide-react";

import { formatRupiahNumber } from "../../lib/money";

/** One line as the summary reads it — already counted: a count that is not valid reads 0, a blank amount 0. */
export interface MoneyLine {
  key: string;
  name: string;
  count: number;
  perPiece: number;
  money: number;
}

export interface MoneySummaryProps {
  lines: MoneyLine[];
  /** The shipping the team paid — its row and the goods' row are drawn only when given; without it the total is the goods. */
  shipping?: number;
  /** Under the total — the restock form's word on the courier's charge. */
  foot?: ReactNode;
  /** The card's prefix: `-toggle`, `-count`, `-products-list`, `-lines`, `-products`, `-shipping`, `-total`. */
  testId: string;
}

// MoneySummary — A FORM'S MONEY, LINE BY LINE (the restock form's Ringkasan, and Kirim Ulang's under its note): each line
// at its total with its count × the price of one, the goods, the shipping when the form has one, and the total. Shared by
// the two restock forms, so a restock's money reads the same wherever it is typed.
export function MoneySummary({ lines, shipping, foot, testId }: MoneySummaryProps) {
  const { t } = useTranslation();
  const goods = lines.reduce((sum, l) => sum + l.money, 0);
  const total = goods + (shipping ?? 0);

  // WHILE THE PRODUCTS FOLD OR UNFOLD, NOTHING SCROLLS (the-summary-folds-without-a-scrollbar). The fold animates the
  // list's box from its height to nothing; the list, free to shrink inside it, was squeezed below its rows the whole way
  // and drew a scrollbar for those 200ms — at every width. Its overflow is held hidden from the toggle until the animation
  // ends — or 400ms at most, because with reduced motion there is no animation and so no end to wait for, and a list that
  // never scrolls again is worse.
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    if (!moving) return;
    const done = setTimeout(() => setMoving(false), 400);

    return () => clearTimeout(done);
  }, [moving]);

  // `minH="0"` down the chain lets the card SHRINK inside a height-capped column — a sticky column that caps itself at
  // the window — so that its line list, the one part that scrolls, gives way first. With no cap (a phone's single
  // column) nothing shrinks and nothing scrolls.
  return (
    <Card.Root data-testid={testId} minH="0" flexShrink={1}>
      <Card.Body minH="0" display="flex" flexDirection="column">
        <Stack gap="card" minH="0" flex="1">
          {/* THE PRODUCTS FOLD AWAY (the-summary-folds-its-products) — the heading is the switch; folded, the card is
              the money alone. Open to start with. The fold carries the shrink chain on (`minH="0"`), so the list still
              gives way in a capped column. */}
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
                  {t("restock.form.summary.products")}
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
                    {t("restock.form.summary.none")}
                  </Text>
                ) : (
                  // The card sticks beside the lines, so a long list scrolls INSIDE it — the total, the note and the
                  // button under it must never be pushed past the window's foot. It takes what the window leaves, at
                  // least two lines' worth. The gutter is kept (layerStyle scrollList), so the amounts never jump
                  // sideways when a bar comes or goes.
                  <Stack
                    gap="card"
                    minH="5rem"
                    flexShrink={1}
                    layerStyle="scrollList"
                    overflowY={moving ? "hidden" : "auto"}
                    data-moving={moving || undefined}
                    data-testid={`${testId}-lines`}
                  >
                    {lines.map((line) => (
                      <Flex key={line.key} gap="card" justify="space-between" align="start">
                        <Stack gap="0" flex="1" minW="0">
                          <Text fontSize="sm" lineClamp={1}>
                            {line.name}
                          </Text>
                          <Text fontSize="xs" color="fg.muted">
                            {line.count} × {t("restock.form.perPiece", { price: formatRupiahNumber(line.perPiece) })}
                          </Text>
                        </Stack>
                        <Text fontSize="sm" flexShrink={0}>
                          {formatRupiahNumber(line.money)}
                        </Text>
                      </Flex>
                    ))}
                  </Stack>
                )}
              </Stack>
            </Collapsible.Content>
          </Collapsible.Root>

          <Separator />

          {/* The goods and the shipping, only when there is shipping to add — without it they would say the total twice. */}
          {shipping !== undefined && (
            <>
              <Flex align="center" justify="space-between" gap="card">
                <Text fontSize="sm" color="fg.muted">
                  {t("restock.form.summary.goods")}
                </Text>
                <Text fontSize="sm" fontWeight="bold" data-testid={`${testId}-products`}>
                  {formatRupiahNumber(goods)}
                </Text>
              </Flex>

              <Flex align="center" justify="space-between" gap="card">
                <Text fontSize="sm" color="fg.muted">
                  {t("restock.form.summary.shipping")}
                </Text>
                <Text fontSize="sm" fontWeight="bold" data-testid={`${testId}-shipping`}>
                  {formatRupiahNumber(shipping)}
                </Text>
              </Flex>

              <Separator />
            </>
          )}

          <Flex align="center" justify="space-between" gap="card">
            <Text fontWeight="bold">{t("restock.form.summary.total")}</Text>
            <Text fontSize="lg" fontWeight="bold" data-testid={`${testId}-total`}>
              {formatRupiahNumber(total)}
            </Text>
          </Flex>

          {foot}
        </Stack>
      </Card.Body>
    </Card.Root>
  );
}
