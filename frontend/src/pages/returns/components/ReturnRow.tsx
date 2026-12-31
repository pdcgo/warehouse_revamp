import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Flex, Icon, Skeleton, Span, Stack, Text } from "@chakra-ui/react";
import { Clock, PackageCheck, Phone, ReceiptText, UserRound, Users } from "lucide-react";

import { CopyText } from "../../../components/chrome/CopyText";
import { RowMenuSheet } from "../../../components/chrome/RowMenu";
import { RowStepButton } from "../../../components/chrome/RowStepButton";
import { SearchMark } from "../../../components/chrome/SearchMark";
import { toaster } from "../../../components/feedback/Toaster";
import { ProductLinesDialog } from "../../../components/products/ProductLinesDialog";
import { Nothing } from "../../../features/orders/OrderRowCells";
import { type ReturnElsewhere, ReturnGoesTo, ReturnStateBadge } from "../../../features/orders/ReturnBadges";
import { CourierPicture } from "../../../features/picking/CourierPicture";
import { useShippingCatalogue } from "../../../features/shipping/catalogue";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover, formatUnixRelative } from "../../../lib/datetime";
import { PRESSABLE } from "../../../lib/motion";
import { isFoundIn, isRecordNumber } from "../../../lib/searchHit";
import { useHold } from "../../../lib/useHold";
import type { ReturnProducts } from "../returnProducts";

// THE PARTS OF ONE RETURN on Inventaris › Retur (the-retur-list-prototype-is-accepted) — its goods, its dates, the row's
// Terima and the phone's block. Used by `pages/returns` alone; the two badges are features/orders/ReturnBadges.

/**
 * WHAT IS COMING BACK, as the restock list draws its products: how many and how many pieces, then the first SKU — more
 * than one opens the whole list. The pieces are the list's own, so they stand while the products are read.
 */
export function ReturnItemsCell({ order, products, picturesFor }: { order: Order; products: ReturnProducts; picturesFor: bigint }) {
  const { t } = useTranslation();
  const id = order.id.toString();
  const pieces = order.itemQuantity.toString();
  const [first, ...rest] = products.lines ?? [];

  if (!first) {
    return (
      <Stack gap="1" minW="0" align="start" data-testid={`return-list-items-${id}`}>
        <Span fontWeight="medium" whiteSpace="nowrap">
          {t("restock.inbound.unitsBadge", { units: pieces })}
        </Span>
        {products.reading && <Skeleton h="3" w="24" />}
      </Stack>
    );
  }

  return (
    <Stack gap="0" minW="0" data-testid={`return-list-items-${id}`}>
      <Span fontWeight="medium">{t("restock.table.itemsSummary", { count: rest.length + 1, pieces })}</Span>
      {rest.length === 0 ? (
        <Span fontSize="xs" color="fg.muted" lineClamp={1}>
          {first.productCode}
        </Span>
      ) : (
        <ProductLinesDialog
          lines={[first, ...rest].map((line, i) => ({ ...line, id: `${line.productId}-${i}` }))}
          showPrices={false}
          picturesFor={picturesFor}
          title={t("returnList.itemsTitle", { id })}
          label={t("restock.table.firstAndMore", { productCode: first.productCode, count: rest.length })}
          testId={`return-list-items-${id}-lines`}
        />
      )}
    </Stack>
  );
}

/** TERIMA — opens the accept page for a return this warehouse may accept; in the main tone, the one thing to do here. */
export function ReturnAcceptButton({ order, onAccept }: { order: Order; onAccept: () => void }) {
  const { t } = useTranslation();

  return (
    <RowStepButton
      prominent
      icon={PackageCheck}
      label={t("returnList.accept")}
      fullLabel={t("picking.action.acceptReturn")}
      testId={`return-list-accept-${order.id}`}
      onClick={onAccept}
    />
  );
}

/** Its number — marked only when the search is that number, whole. */
export function ReturnNumber({ id, term }: { id: bigint; term?: string }) {
  return <SearchMark text={`#${id}`} term={isRecordNumber(id, term) ? `#${id}` : undefined} />;
}

/** HOW LONG IT HAS WAITED — quiet, and past a week a red badge with a clock, as an order's missed deadline. */
function ReturnAge({ unix, late = false, testId }: { unix: bigint; late?: boolean; testId: string }) {
  if (!late) {
    return (
      <Span fontSize="xs" color="fg.muted" whiteSpace="nowrap" data-testid={testId}>
        {formatUnixRelative(unix)}
      </Span>
    );
  }

  return (
    <Badge colorPalette="error" variant="solid" size="sm" gap="1" whiteSpace="nowrap" data-late data-testid={testId}>
      <Icon as={Clock} boxSize="3" />
      {formatUnixRelative(unix)}
    </Badge>
  );
}

/** WHEN IT STARTED WAITING, or was accepted — the date over how long ago; past a week of waiting that is a red badge. */
export function ReturnDateCell({ unix, late = false, testId }: { unix: bigint; late?: boolean; testId: string }) {
  if (unix <= 0n) return <Nothing testId={`${testId}-none`} />;

  return (
    <Stack gap={late ? "1" : "0"} align="start" fontSize="xs" whiteSpace="nowrap" title={formatUnixDateTimeShortHover(unix)}>
      <Span data-testid={testId}>{formatUnixDateTimeShort(unix)}</Span>
      <ReturnAge unix={unix} late={late} testId={`${testId}-ago`} />
    </Stack>
  );
}

// ONE RETURN ON A PHONE — the warehouse order list's card (OrderPhoneBlock), for a parcel coming back:
//
//   ╭──────────────────────────────────────────╮
//   │ #108 [Menunggu]        [⏱ 4 bulan yang lalu] │   which, where it has got to, and how long it has waited
//   │ ⚇ Toko Melati                 ☺ Pak Hasan  │   whose it is, and who bought it
//   │ ▤ TK-88120411 ⧉          [🚚 Gudang Cabang] │   what the label calls it, and where it goes when not here
//   │ [JNE] JNE                      [1 produk]  │   how it travels, and how much is in it
//   │       JNE0123… ⧉                   [4 pcs]  │
//   │ Menunggu sejak 3 Sep      Diterima 28 Des  │
//   ╰──────────────────────────────────────────╯
//
// A TAP OPENS THE RETURN'S PAGE, where Terima Retur is the big button at the foot; HOLDING it opens its acts
// (a-phone-card-with-acts-is-held-for-them) — Terima Retur, only where this warehouse may accept it; any other says in a
// toast why it has none. One past a week has a red edge, as an overdue order's.
export function ReturnBlock({
  order,
  team,
  products,
  goesTo,
  onAccept,
  noAct,
  late,
  term,
  onOpen,
}: {
  order: Order;
  team: string;
  products: ReturnProducts;
  goesTo?: ReturnElsewhere;
  /** Opens Terima Retur — absent where this warehouse may not accept it. */
  onAccept?: () => void;
  /** Why it cannot be accepted here — what a hold answers then; absent for a reader, whose list offers no hold at all. */
  noAct?: string;
  /** It has waited more than a week. */
  late: boolean;
  /** The list's search term — what it matched is marked yellow. */
  term?: string;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const [acts, setActs] = useState(false);
  const id = order.id.toString();
  const sayNoAct = () => toaster.create({ type: "warning", title: t("returnList.noAct.title", { id }), description: noAct });
  const hold = useHold(onAccept ? () => setActs(true) : noAct ? sayNoAct : undefined);
  const { couriers } = useShippingCatalogue();
  const courier = couriers.find((c) => c.id === order.shipmentChannelId);
  const ref = order.orderExternalRefId.trim();
  const resi = order.receiptCode.trim();
  const accepted = order.status === OrderStatus.RETURN_COMPLETED;

  return (
    <>
      <Stack
        gap="2.5"
        p="4"
        minW="0"
        borderWidth="1px"
        borderRadius="md"
        {...PRESSABLE}
        borderColor={late ? "error.solid" : undefined}
        data-late={late || undefined}
        {...hold}
        onClick={onOpen}
        data-testid={`return-list-block-${id}`}
      >
        <Flex align="center" gap="2" minW="0" wrap="wrap">
          <Text fontWeight="bold" flexShrink={0} data-testid={`return-list-order-${id}`}>
            <ReturnNumber id={order.id} term={term} />
          </Text>
          <ReturnStateBadge order={order} />
          {!accepted && order.dateEnteredAtUnix > 0n && (
            <Box ms="auto">
              <ReturnAge unix={order.dateEnteredAtUnix} late={late} testId={`return-list-asked-${id}-ago`} />
            </Box>
          )}
        </Flex>

        <Stack gap="1.5" fontSize="xs">
          <Flex align="center" justify="space-between" gap="3">
            <Flex align="center" gap="1.5" minW="0" data-testid={`return-list-seller-${id}`}>
              <Icon as={Users} boxSize="3.5" color="fg.muted" flexShrink={0} />
              <Span truncate>{team}</Span>
            </Flex>
            {order.customerName && (
              <Flex align="center" gap="1.5" minW="0" maxW="50%" color="fg.muted" data-testid={`return-list-customer-${id}`}>
                <Icon as={UserRound} boxSize="3.5" flexShrink={0} />
                <Span truncate>
                  <SearchMark text={order.customerName} term={term} />
                </Span>
              </Flex>
            )}
          </Flex>

          <Flex align="center" justify="space-between" gap="3">
            <Flex align="center" gap="1.5" minW="0">
              <Icon as={ReceiptText} boxSize="3.5" color="fg.muted" flexShrink={0} />
              {ref === "" ? <Nothing /> : <CopyText value={ref} fontSize="xs" maxW="full" highlight={term} testId={`return-list-ref-${id}`} />}
            </Flex>
            {goesTo && (
              <Flex justify="flex-end" minW="0" maxW="55%">
                <ReturnGoesTo order={order} goesTo={goesTo} />
              </Flex>
            )}
          </Flex>
        </Stack>

        <Flex align="center" gap="3">
          <CourierPicture courier={courier} />
          <Box flex="1" minW="0">
            <Text fontWeight="bold" truncate textDecoration={courier?.isDeleted ? "line-through" : undefined}>
              {courier?.name ?? (order.shipmentChannelId > 0n ? `#${order.shipmentChannelId}` : "—")}
            </Text>
            {resi !== "" && <CopyText value={resi} mono maxW="full" highlight={term} testId={`return-list-receipt-${id}`} />}
          </Box>
          <Stack gap="1" align="flex-end" flexShrink={0}>
            {products.lines && (
              <Badge colorPalette="gray" data-testid={`return-list-products-${id}`}>
                {t("restock.inbound.productsBadge", { count: products.lines.length })}
              </Badge>
            )}
            <Badge colorPalette="gray" data-testid={`return-list-qty-${id}`}>
              {t("restock.inbound.unitsBadge", { units: order.itemQuantity.toString() })}
            </Badge>
          </Stack>
        </Flex>

        {/* The card draws no phone number, but the search reads it — so a card found by one says so. */}
        {isFoundIn(order.customerPhone, term) && (
          <Flex align="center" gap="1.5" minW="0" fontSize="xs" data-testid={`return-list-found-phone-${id}`}>
            <Icon as={Phone} boxSize="3.5" color="fg.muted" flexShrink={0} />
            <Span>
              <SearchMark text={order.customerPhone} term={term} />
            </Span>
          </Flex>
        )}

        <Flex align="center" justify="space-between" columnGap="3" wrap="wrap" fontSize="xs" color="fg.muted">
          <Span data-testid={`return-list-asked-${id}`} title={formatUnixDateTimeShortHover(order.dateEnteredAtUnix)}>
            {t("returnList.block.asked", { when: order.dateEnteredAtUnix > 0n ? formatUnixDateTimeShort(order.dateEnteredAtUnix) : "—" })}
          </Span>
          {accepted && (
            <Span data-testid={`return-list-accepted-${id}`} title={formatUnixDateTimeShortHover(order.statusAtUnix)}>
              {t("returnList.block.accepted", { when: formatUnixDateTimeShort(order.statusAtUnix) })}
            </Span>
          )}
        </Flex>
      </Stack>

      {/* Beside the block, never in it: a click in the sheet must not open the return. */}
      {onAccept && (
        <RowMenuSheet
          title={t("returnDetail.title", { id })}
          items={[
            {
              id: "accept",
              label: t("picking.action.acceptReturn"),
              icon: PackageCheck,
              testId: `return-list-accept-${id}`,
              onSelect: onAccept,
            },
          ]}
          open={acts}
          onOpenChange={setActs}
          menuTestId={`return-list-row-menu-${id}`}
        />
      )}
    </>
  );
}
