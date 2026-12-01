import { useTranslation } from "react-i18next";
import { Badge, Button, Card, Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { PackageCheck, ScanLine } from "lucide-react";

import type { OrderItem } from "../../gen/warehouse/selling/v1/order_pb";
import { ScanInput } from "./ScanInput";
import type { ScanCodes } from "./scanCodes";
import { useItemScan } from "./useItemScan";
import { NotImplemented } from "../pending/NotImplemented";
// The barcode mark stays in the order pick page's pending list: that page's summary strip counts it too.
import { PICK_ORDER_PENDING } from "./pending";

// THE ITEM SCANS LIVE ON THE PAGE (the-item-scans-live-on-the-page) — a card of the lines to scan, each counted up to
// its quantity, and Set Picked once every line is exact. The count is `useItemScan`'s — the rules every pick page scans
// by:
//
//   a scan     counts its line up to the ordered quantity — an item not on the order, or one too many, is refused
//              with the wrong sound
//   saved      nothing, per scan: the count is this page's, and a reload starts it again (the goods are in the basket)
//   Set Picked on only once every line is exact — ONE write
//
// ⚠ PRODUCTS HAVE NO BARCODE (`barcode`, parked by the owner): an item is matched by its product code, now or former.
//
// THE CUSTOM SHIPMENT'S PICK PAGE (pages/custom-shipment-pick) draws this card as it is. The order's pick page lists
// its products with their racks and counts them in the same rows (the-pick-page-takes-any-number-of-orders), on the
// same hook — so the two scan by one rule.
export function ItemScan({
  items,
  codes,
  setting,
  onSetPicked,
}: {
  /** The lines — the detail read carries them. */
  items: OrderItem[];
  /** Each line product's code now and former codes, by product id (readScanCodes) — absent: the line's own code alone. */
  codes?: ScanCodes;
  /** Set Picked is on its way. */
  setting: boolean;
  onSetPicked: () => void;
}) {
  const { t } = useTranslation();
  const { have, complete, accepted, problem, scan } = useItemScan(items, codes);

  return (
    <Card.Root data-testid="pick-scan">
      <Card.Body>
        <Stack gap="card">
          <Flex align="center" gap="2">
            <Icon as={ScanLine} boxSize="4" color="fg.muted" />
            <Text fontSize="sm" color="fg.muted" textTransform="uppercase">
              {t("picking.scan.title")}
            </Text>
          </Flex>

          <Flex align="center" gap="1">
            <Text fontSize="sm" color="fg.muted">
              {t("picking.scan.help")}
            </Text>
            <NotImplemented list={PICK_ORDER_PENDING} id="barcode" />
          </Flex>

          <ScanInput onScan={scan} testId="pick-scan-input" label={t("picking.scan.title")} />

          {problem && (
            <Text color="error.fg" fontSize="sm" fontWeight="bold" data-testid="pick-scan-problem">
              {problem}
            </Text>
          )}

          <Stack gap="1" data-testid="pick-scan-lines">
            {items.map((item) => {
              const count = have(item);
              const exact = count === item.quantity;

              return (
                <Flex
                  key={String(item.id)}
                  align="center"
                  gap="3"
                  px="3"
                  py="2"
                  borderRadius="l2"
                  bg={exact ? "success.subtle" : "bg.subtle"}
                  data-testid={`pick-scan-line-${item.id}`}
                  data-code={item.productCode}
                  data-scan-codes={accepted.get(String(item.id))?.join(" ")}
                  data-quantity={item.quantity}
                  data-exact={exact ? "true" : undefined}
                >
                  <Stack gap="0" flex="1" minW="0">
                    <Text fontSize="sm" lineClamp={1}>
                      {item.name}
                    </Text>
                    <Text fontSize="xs" color="fg.muted" fontFamily="mono">
                      {item.productCode}
                    </Text>
                  </Stack>
                  <Badge colorPalette={exact ? "success" : "gray"} variant="subtle" size="lg">
                    {count} / {item.quantity}
                  </Badge>
                </Flex>
              );
            })}
          </Stack>

          <Flex align="center" gap="card" wrap="wrap">
            {complete && (
              <Text color="success.fg" fontWeight="bold" data-testid="pick-scan-complete">
                {t("picking.scan.complete")}
              </Text>
            )}
            <Button
              ms="auto"
              colorPalette="brand"
              disabled={!complete}
              loading={setting}
              data-testid="pick-order-set-picked"
              onClick={onSetPicked}
            >
              <Icon as={PackageCheck} boxSize="4" />
              {t("picking.scan.setPicked")}
            </Button>
          </Flex>
        </Stack>
      </Card.Body>
    </Card.Root>
  );
}
