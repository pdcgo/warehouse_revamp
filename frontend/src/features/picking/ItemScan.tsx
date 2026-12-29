import { useTranslation } from "react-i18next";
import { Badge, Button, Card, Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { PackageCheck, ScanLine } from "lucide-react";

import type { OrderItem } from "../../gen/warehouse/selling/v1/order_pb";
import { ScanInput } from "./ScanInput";
import type { ScanCodes } from "./scanCodes";
import { useItemScan } from "./useItemScan";

// THE ITEM SCANS LIVE ON THE PAGE (the-item-scans-live-on-the-page) — a card of the lines to scan, each counted up to
// its quantity, and Set Picked once every line is exact. The count is `useItemScan`'s — the rules every pick page scans
// by:
//
//   a scan     counts its line up to the ordered quantity — an item not on the order is refused with the wrong
//              sound, one too many with the fulfilled one
//   saved      nothing, per scan: the count is this page's, and a reload starts it again (the goods are in the basket)
//   the button on only once every line is exact — ONE write: an order processed → packed (*Mark Packed*), a custom
//              shipment requested → its own picked (*Set Picked*) — `step` says which (the-picked-status-is-renamed-
//              packed-inside-too renamed the ORDER's status only)
//
// ⚠ PRODUCTS HAVE NO BARCODE (`barcode`, parked by the owner): an item is matched by its product code, now or former.
//
// THE CUSTOM SHIPMENT'S PICK PAGE (pages/custom-shipment-pick) draws this card as it is. The order's pick page lists
// its products with their racks and counts them in the same rows (the-pick-page-takes-any-number-of-orders), on the
// same hook — so the two scan by one rule.
//
// The pick station drew its one order through here until it took a table of orders
// (the-pick-station-packs-a-table-of-orders) — it counts with usePickCounts now, as the order's pick page does.
export function ItemScan({
  items,
  codes,
  setting,
  step = "picked",
  onSetPicked,
}: {
  /** The lines — the detail read carries them. */
  items: OrderItem[];
  /** Each line product's code now and former codes, by product id (readScanCodes) — absent: the line's own code alone. */
  codes?: ScanCodes;
  /** The one write is on its way. */
  setting: boolean;
  /**
   * What the one write moves the thing INTO, which names the button: an ORDER's pick page (and the pick station) moves
   * the order to `packed` — *Tandai Dikemas* / *Mark Packed*, `pick-order-set-packed`; the custom shipment's page keeps
   * its own `picked` — *Tandai Sudah Diambil* / *Set Picked*, `pick-order-set-picked` (the default, as it was).
   */
  step?: "picked" | "packed";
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

          {/* A scan is matched against the SKU — what the QR on a restock's sticker carries — so nothing here is marked
              unbuilt (the-scan-matches-the-sku). */}
          <Text fontSize="sm" color="fg.muted">
            {step === "packed" ? t("picking.scan.helpPacked") : t("picking.scan.help")}
          </Text>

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
              data-testid={step === "packed" ? "pick-order-set-packed" : "pick-order-set-picked"}
              onClick={onSetPicked}
            >
              <Icon as={PackageCheck} boxSize="4" />
              {step === "packed" ? t("picking.scan.setPacked") : t("picking.scan.setPicked")}
            </Button>
          </Flex>
        </Stack>
      </Card.Body>
    </Card.Root>
  );
}
